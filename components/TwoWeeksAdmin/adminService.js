import experiencePolicy from "../../functions/shared/twoWeeksExperience";
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  runTransaction,
  where,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db, sendLms } from "firebaseConfig";
import { getFunctions, httpsCallable } from "firebase/functions";
import { makeDummyApplication } from "./dummyData";
import qaReplayPolicy from "../../lib/twoWeeksQaReplayPolicy";
import {
  getApplicationName,
  getApplicationSortValue,
  getBasic,
  getAdvisoryMatchingConflicts,
  getHardMatchingBlockers,
  getPairScore,
  getUnacknowledgedMatchingConflicts,
  getRoundId,
  getScheduleReminderTargetIds,
  getTimestampMs,
  getApplicationCompletionBlockReason,
  getMatchingAvailabilityBlockReason,
  hasMatchingEligibleProfilePhotos,
  getNoResponseReviewState,
  getSameCompanyConflict,
  isActiveApplication,
  isApplicationCompleted,
  isDepositConfirmed,
  isFullyApprovedApplication,
  isIdentityVerifiedApplication,
  isMatchAvailableApplication,
  normalizePhone,
  normalizeTimeSlotLabels,
} from "./utils";
import { TWOWEEKS_MIN_PROFILE_PHOTOS } from "../TwoWeeksShared/profilePhotoPolicy";
import { DEFAULT_ROUND_ID, DEFAULT_ROUND_LABEL } from "./constants";
import { isMatchingDepositEligible } from "../TwoWeeksShared/matchingDepositPolicy";
import {
  TWOWEEKS_DEPOSIT_BANK,
  getDepositBalance,
  getDepositDeductionPolicy,
  getDepositPolicySnapshot,
  getDepositRequiredBalance,
  getDepositTopUpRequiredAmount,
  isDepositWaived,
  isDepositParticipationEligible,
  normalizeDepositAmount,
} from "../TwoWeeksShared/depositPolicy";
import { isMatchingRestricted } from "../TwoWeeksShared/sanctionPolicy";
import {
  TWOWEEKS_PROPOSAL_RESPONSE_DUE_HOURS,
  TWOWEEKS_SCHEDULE_STAGE_DUE_HOURS,
  TWOWEEKS_SCHEDULE_TOTAL_DUE_HOURS,
  addScheduleHoursClient,
  buildTwoWeeksSchedulePolicy,
  getScheduleStageDueAtClient,
} from "../TwoWeeksShared/schedulePolicy";

const { getQaReplayParticipantId, isMarkedQaApplication } = qaReplayPolicy;
const RESPONSE_DUE_DAYS = 2;
const DEFAULT_ADMIN_MATCHING_RATING = 3;
const INITIAL_MATCHING_STATUSES = new Set(["", "not_ready", "not_started"]);
const INITIAL_NEXT_ROUND_STATUSES = new Set(["", "not_ready", "pending", "ready", "queued"]);
const MATCHING_READINESS_PATCH_KEYS = new Set([
  "status",
  "reviewStatus",
  "matchingStatus",
  "nextRoundStatus",
  "deposit.status",
  "deposit.balance",
  "deposit.requiredBalance",
  "deposit.topUpRequiredAmount",
  "deposit.participationEligible",
]);

export async function manageMemberSanction({ applicationId, action, matchId = "", memo = "", eventKey = "" }) {
  const functions = getFunctions(undefined, "asia-northeast3");
  const callable = httpsCallable(functions, "manageTwoWeeksMemberSanction");
  const result = await callable({ applicationId, action, matchId, memo, eventKey });
  return result?.data || {};
}

export async function getMemberSanctionHistory(applicationId) {
  if (!applicationId) return [];
  const functions = getFunctions(undefined, "asia-northeast3");
  const callable = httpsCallable(functions, "getTwoWeeksSanctionHistory");
  const result = await callable({ applicationId });
  return Array.isArray(result?.data?.history) ? result.data.history : [];
}

function hasOwn(object = {}, key = "") {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function buildApplicationPatchPreview(current = {}, patch = {}) {
  const next = { ...current };

  ["status", "reviewStatus", "matchingStatus", "nextRoundStatus"].forEach((key) => {
    if (hasOwn(patch, key)) next[key] = patch[key];
  });

  const deposit = { ...(current?.deposit || {}) };
  Object.entries(patch).forEach(([key, value]) => {
    if (!key.startsWith("deposit.")) return;
    deposit[key.slice("deposit.".length)] = value;
  });
  next.deposit = deposit;

  return next;
}

function shouldReconcileMatchingReadiness(patch = {}) {
  return Object.keys(patch).some((key) => MATCHING_READINESS_PATCH_KEYS.has(key));
}

function getMatchingPoolActivationPatch(current = {}, patch = {}) {
  const next = buildApplicationPatchPreview(current, patch);
  const currentMatchingStatus = String(current?.matchingStatus || "");
  const nextMatchingStatus = String(next?.matchingStatus || "");
  const currentNextRoundStatus = String(current?.nextRoundStatus || "");
  const nextRoundStatus = String(next?.nextRoundStatus || "");

  // 최초 승인 단계만 자동 전환한다. 진행 중·완료·거절·일시정지·탈퇴 상태는
  // 승인/입금 버튼을 다시 눌러도 임의로 매칭 대기로 되돌리지 않는다.
  if (!INITIAL_MATCHING_STATUSES.has(currentMatchingStatus)) return {};
  if (!INITIAL_MATCHING_STATUSES.has(nextMatchingStatus)) return {};
  if (!INITIAL_NEXT_ROUND_STATUSES.has(currentNextRoundStatus)) return {};
  if (!INITIAL_NEXT_ROUND_STATUSES.has(nextRoundStatus)) return {};
  if (current?.currentProposal?.candidateApplicationId) return {};

  if (!isActiveApplication(next)) return {};
  if (!isFullyApprovedApplication(next)) return {};
  if (!isIdentityVerifiedApplication(next)) return {};
  if (!hasMatchingEligibleProfilePhotos(next)) return {};
  if (!isMatchingDepositEligible(next.deposit || {},next)) return {};
  if (isMatchingRestricted(next)) return {};

  return {
    matchingStatus: "not_started",
    nextRoundStatus: "ready",
  };
}

function assertTwoWeeksIdentityVerified(application = {}) {
  if (!isIdentityVerifiedApplication(application)) {
    throw new Error("본인인증이 완료된 회원만 승인·예치금 확인·매칭 참여 처리가 가능합니다.");
  }
}

function assertTwoWeeksProfilePhotos(application = {}) {
  if (!hasMatchingEligibleProfilePhotos(application)) {
    throw new Error(`프로필 사진을 대표사진 포함 최소 ${TWOWEEKS_MIN_PROFILE_PHOTOS}장 등록한 회원만 승인·신청완료·매칭 처리할 수 있습니다. 정책 적용 전에 이미 승인된 1~2장 회원은 예외입니다.`);
  }
}

function normalizeAdminRating(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_ADMIN_MATCHING_RATING;
  return Math.min(5, Math.max(1, Math.round(numeric)));
}

function buildAdminMatchingMeta(meta = {}, identity = {}) {
  return {
    profileAppeal: normalizeAdminRating(meta.profileAppeal),
    conditionCompetitiveness: normalizeAdminRating(meta.conditionCompetitiveness),
    matchingReliability: normalizeAdminRating(meta.matchingReliability),
    companyScaleVerified: meta.companyScaleVerified || (identity.jobCategory === "회사원" ? identity.companyScale || "" : ""),
    companyScaleStatus: meta.companyScaleStatus || (identity.jobCategory === "회사원" && identity.companyScale ? "declared_default" : "not_applicable"),
    source: meta.source || "default_runtime",
    updatedAtClient: meta.updatedAtClient || "",
  };
}

function getProposalPhotoUrl(photo = {}) {
  return photo?.url || photo?.downloadURL || photo?.originalUrl || "";
}

function buildProposalVisiblePhoto(photo = {}) {
  const url = getProposalPhotoUrl(photo);

  if (!url) {
    return {
      url: "",
      proposalVisible: true,
      originalMissing: true,
      originalRedacted: false,
    };
  }

  return {
    url,
    name: photo.name || "",
    type: photo.type || "image/jpeg",
    size: photo.size || 0,
    proposalVisible: true,
    originalRedacted: false,
  };
}

function buildCandidatePreviewForViewer(candidate = {}) {
  const basic = candidate.basic || {};
  const identity = candidate.identity || {};
  const matchingPreferences = candidate.matchingPreferences || basic.matchingPreferences || {};

  return {
    id: candidate.id,
    roundId: getRoundId(candidate),
    roundLabel: candidate.roundLabel || "",
    status: candidate.status || "",
    reviewStatus: candidate.reviewStatus || "",
    matchingStatus: candidate.matchingStatus || "",
    photoRevealStatus: "hidden",
    basic: {
      gender: basic.gender || "",
      nickname: basic.nickname || "",
      birthYear: basic.birthYear || null,
      age: basic.age || null,
      ageType: basic.ageType || "full_age",
      activityAreas: Array.isArray(basic.activityAreas) ? basic.activityAreas : [],
      preferredArea: basic.preferredArea || "",
      availableTimeSlots: normalizeTimeSlotLabels(basic.availableTimeSlots || []),
      height: basic.height || null,
      introduction: basic.introduction || "",
      maritalStatus: basic.maritalStatus || "",
    },
    identity: {
      jobCategory: identity.jobCategory || "",
      companyScale: identity.companyScale || "",
      educationLevel: identity.educationLevel || "",
      schoolName: "", // 학교/회사명은 양쪽 수락 전 비공개
      organizationName: "",
      representativePhoto: buildProposalVisiblePhoto(identity.representativePhoto),
      additionalPhotos: Array.isArray(identity.additionalPhotos)
        ? identity.additionalPhotos.map(buildProposalVisiblePhoto).filter(Boolean)
        : [],
      verificationDocument: null,
    },
    profileTraits: {
      mbti: candidate.profileTraits?.mbti || "",
      interests: Array.isArray(candidate.profileTraits?.interests) ? candidate.profileTraits.interests.slice(0, 10) : [],
    },
    matchingPreferences: {
      marriagePlan: matchingPreferences.marriagePlan || "",
      childrenPlan: matchingPreferences.childrenPlan || "",
      religion: candidate?.consents?.religionSensitive === true ? matchingPreferences.religion || "" : "",
      religionPreference: candidate?.consents?.religionSensitive === true ? matchingPreferences.religionPreference || "" : "",
      smoking: matchingPreferences.smoking || "",
      smokingPreference: matchingPreferences.smokingPreference || "",
      drinkingFrequency: matchingPreferences.drinkingFrequency || "",
    },
    disclosure: {
      proposalPhotosVisible: true,
      originalPhotoRedacted: false,
      sanitizedForDashboard: true,
      source: "match_candidate_preview_clear_v1",
      religionConsentVerified: candidate?.consents?.religionSensitive === true,
      profileDetailsVersion: "v2",
    },
  };
}

const DEFAULT_CAFE_CANDIDATES = [
  ["강남구", "알베르 강남역", "신논현/강남", "강남역권 대형 카페 · 접근성 좋음", "알베르 강남역"],
  ["강남구", "어퍼앤언더 강남역", "강남/신논현", "디저트 카페 · 데이트/대화 무드", "어퍼앤언더 강남역"],
  ["강남구", "셀렉티드 닉스 강남역", "강남역", "강남 시내뷰 · 분위기형 카페", "셀렉티드 닉스 강남역"],
  ["서초구", "아펜즈커피 서초교대점", "교대", "1,2층 넓은 공간 · 교대역 접근성", "아펜즈커피 서초교대점"],
  ["서초구", "빈브라더스 파미에스테이션", "고속터미널", "파미에스테이션 내 접근성 · 좌석 안정", "빈브라더스 파미에스테이션"],
  ["서초구", "스타벅스 파미에파크R점", "고속터미널", "상징성 있는 대형 매장 · 위치 찾기 쉬움", "스타벅스 파미에파크R점"],
  ["동작구", "낙타날다", "사당", "사당역권 카페 · 모임/대화 후보", "낙타날다 사당"],
  ["동작구", "카페 라르고", "사당", "1,2층 카페 · 조용한 대화 후보", "카페 라르고 사당"],
  ["동작구", "스타벅스 이수역13번출구점", "이수", "이수역 접근성 · 위치 설명 쉬움", "스타벅스 이수역13번출구점"],
  ["관악구", "팀홀튼 서울대입구역점", "서울대입구", "공간 넓은 편 · 서울대입구역 접근성", "팀홀튼 서울대입구역점"],
  ["관악구", "스타벅스 서울대입구역8번출구점", "서울대입구", "넓은 매장 후보 · 위치 찾기 쉬움", "스타벅스 서울대입구역8번출구점"],
  ["관악구", "카페 버터럼 서울대입구역", "서울대입구", "데이트 무드 · 디저트/카이막 후보", "카페 버터럼 서울대입구역"],
  ["영등포구", "테디뵈르하우스 더현대서울점", "여의도", "더현대서울 내 위치 · 찾기 쉬움", "테디뵈르하우스 더현대서울점"],
  ["영등포구", "킵댓 여의도점", "여의도", "여의도 로스터리 카페 · 데이트 후보", "킵댓 여의도점"],
  ["영등포구", "커피빈 현대자동차여의도점", "여의도", "체인형 안정성 · 여의도 접근성", "커피빈 현대자동차여의도점"],
  ["강남구", "제이콥스라운지커피", "논현로 660", "넓은 좌석·조용하다는 후기 · 실제 영업 및 대화 가능 여부 확인 필요", "제이콥스라운지커피 강남"],
  ["강남구", "이디야커피랩", "논현로", "2층 대형 매장 후보 · 주말 혼잡 확인 필요", "이디야커피랩 강남"],
  ["강남구", "카페 더 나인", "강남역", "복층 좌석·접근성 · 좌석 소음 확인 필요", "카페 더 나인 강남역"],
  ["서초구", "헬무트커피로스터스", "방배천로6길", "넓은 매장이라는 후기 · 시간대별 좌석 확인 필요", "헬무트커피로스터스 방배"],
  ["서초구", "비엔나커피하우스 방배점", "방배로 126", "대화 가능한 조용한 분위기 후보 · 영업 확인 필요", "비엔나커피하우스 방배점"],
  ["관악구", "카페보니또 사당점", "남부순환로 2032", "매장이 넓고 조용하다는 후기 · 역 접근 확인 필요", "카페보니또 사당점"],
  ["관악구", "할리스 신림점", "신림로 353-1", "복수 층 좌석 · 대화 가능 여부 확인 필요", "할리스 신림점"],
  ["영등포구", "스타벅스 여의도역R점", "여의도역", "복층 공간 후보 · 혼잡 및 좌석 간격 확인 필요", "스타벅스 여의도역R점"],
  ["동작구", "카페 레인보우", "상도역 · 상도로38길", "70석 규모 소개 · 자리 간격과 영업시간 확인 필요", "카페 레인보우 동작구 상도"],
  ["동작구", "페니힐스 커피스테이션", "사당역 · 동작대로1길 10-14", "복층 좌석 · 오후 혼잡도 확인 필요", "페니힐스 커피스테이션 사당"],
  ["영등포구", "카페드람브르 영등포점", "영등포역 · 경인로 867", "넓은 테이블·여유 있는 배치 후기 · 운영 확인 필요", "카페드람브르 영등포점"],
  ["영등포구", "할리스 당산역점", "당산역 · 당산로 219", "복층 대형 좌석 · 피크타임 혼잡 확인 필요", "할리스 당산역점"],
].map(([area, name, station, reason, mapQuery], index) => ({
  area,
  name,
  station,
  reason,
  mapQuery,
  mapUrl: `https://map.naver.com/p/search/${encodeURIComponent(mapQuery)}`,
  status: index < 15 ? "active" : "paused", // 신규 현장 미확인 카페는 운영자 승인 전 비노출
  verificationStatus: "needs_check",
  sortOrder: index + 1,
}));

export function subscribeTwoWeeksAdminData({ onApplications, onResponses, onMatches, onDeclineReasons, onError }) {
  let latestApplications = [];
  let privateApplicationsByApplicationId = new Map();
  let adminMetaByApplicationId = new Map();
  let privateRefundsByApplicationId = new Map();
  let latestMatches = [];
  let privateFeedbackByMatchId = new Map();

  const emitApplications = () => {
    const rows = latestApplications.map((application) => {
      const privateApplication = privateApplicationsByApplicationId.get(application.id);
      const adminMetaDocument = adminMetaByApplicationId.get(application.id);
      const privateRefund = privateRefundsByApplicationId.get(application.id);
      const deposit = application.deposit || {};
      const refundRequest = deposit.refundRequest || {};
      const identity = application.identity || {};

      return {
        ...application,
        identity: privateApplication?.verificationDocument
          ? {
              ...identity,
              verificationDocument: privateApplication.verificationDocument,
            }
          : identity,
        // 내부등급은 완전한 관리자 전용 컬렉션에서만 합친다.
        // 기존 데이터가 아직 private 문서에 남아 있으면 migration 호환용 fallback으로만 읽는다.
        adminMatchingMeta: buildAdminMatchingMeta(
          adminMetaDocument?.adminMatchingMeta ||
            (privateApplication?.adminMatchingMeta?.reviewedByUid ? privateApplication.adminMatchingMeta : {}),
          identity
        ),
        deposit: privateRefund
          ? {
              ...deposit,
              refundRequest: {
                ...refundRequest,
                ...privateRefund,
                // 신청서의 진행상태가 화면 기준이며, 계좌 원문만 private 문서에서 합친다.
                status: refundRequest.status || privateRefund.status || "",
              },
            }
          : deposit,
      };
    });

    onApplications(rows);
  };

  const emitMatches = () => {
    onMatches(
      latestMatches.map((match) => {
        const privateFeedback = privateFeedbackByMatchId.get(match.id) || {};
        return {
          ...match,
          feedbacks: privateFeedback.feedbacks || match.feedbacks || {},
        };
      })
    );
  };

  const unsubApplications = onSnapshot(
    collection(db, "twoweeksApplications"),
    (snapshot) => {
      latestApplications = snapshot.docs
        .map((item) => ({ ...item.data(), id: item.id }))
        .sort((a, b) => getApplicationSortValue(b) - getApplicationSortValue(a));

      emitApplications();
    },
    (error) => {
      console.error("[TwoWeeksAdmin] applications snapshot error:", error);
      onError?.({ source: "applications", code: error?.code || "unknown", message: error?.message || "조회 실패" });
    }
  );

  // 신원 인증자료도 일반 신청서에서 분리해 관리자 화면에서만 합쳐서 본다.
  const unsubPrivateApplications = onSnapshot(
    collection(db, "twoweeksApplicationPrivate"),
    (snapshot) => {
      privateApplicationsByApplicationId = new Map(
        snapshot.docs.map((item) => [item.id, { ...item.data(), id: item.id }])
      );
      emitApplications();
    },
    (error) => {
      console.error("[TwoWeeksAdmin] private application snapshot error:", error);
      onError?.({ source: "private application", code: error?.code || "unknown", message: error?.message || "조회 실패" });
      privateApplicationsByApplicationId = new Map();
      emitApplications();
    }
  );

  // 내부 매칭 평가는 인증자료와도 분리한 완전한 관리자 전용 컬렉션에서 읽는다.
  const unsubAdminMeta = onSnapshot(
    collection(db, "twoweeksApplicationAdminMeta"),
    (snapshot) => {
      adminMetaByApplicationId = new Map(
        snapshot.docs.map((item) => [item.id, { ...item.data(), id: item.id }])
      );
      emitApplications();
    },
    (error) => {
      console.error("[TwoWeeksAdmin] admin matching meta snapshot error:", error);
      onError?.({ source: "admin matching meta", code: error?.code || "unknown", message: error?.message || "조회 실패" });
      adminMetaByApplicationId = new Map();
      emitApplications();
    }
  );

  // 계좌번호/예금주는 일반 신청서에서 분리해 관리자 전용 컬렉션에서만 읽는다.
  const unsubPrivateRefunds = onSnapshot(
    collection(db, "twoweeksDepositRefundPrivate"),
    (snapshot) => {
      privateRefundsByApplicationId = new Map(
        snapshot.docs.map((item) => [item.id, { ...item.data(), id: item.id }])
      );
      emitApplications();
    },
    (error) => {
      console.error("[TwoWeeksAdmin] private refund snapshot error:", error);
      onError?.({ source: "private refund", code: error?.code || "unknown", message: error?.message || "조회 실패" });
      privateRefundsByApplicationId = new Map();
      emitApplications();
    }
  );

  const unsubResponses = onSnapshot(
    collection(db, "twoweeksProposalResponses"),
    (snapshot) => {
      const rows = snapshot.docs
        .map((item) => ({ ...item.data(), id: item.id }))
        .sort((a, b) => getTimestampMs(b.respondedAt || b.createdAt) - getTimestampMs(a.respondedAt || a.createdAt));

      onResponses(rows);
    },
    (error) => {
      console.error("[TwoWeeksAdmin] responses snapshot error:", error);
      onError?.({ source: "responses", code: error?.code || "unknown", message: error?.message || "조회 실패" });
    }
  );

  const unsubMatches = onSnapshot(
    collection(db, "twoweeksMatches"),
    (snapshot) => {
      latestMatches = snapshot.docs
        .map((item) => ({ ...item.data(), id: item.id }))
        .sort((a, b) => getTimestampMs(b.updatedAt || b.createdAt) - getTimestampMs(a.updatedAt || a.createdAt));
      emitMatches();
    },
    (error) => {
      console.error("[TwoWeeksAdmin] matches snapshot error:", error);
      onError?.({ source: "matches", code: error?.code || "unknown", message: error?.message || "조회 실패" });
    }
  );

  const unsubPrivateFeedback = onSnapshot(
    collection(db, "twoweeksFeedbackPrivate"),
    (snapshot) => {
      privateFeedbackByMatchId = new Map(snapshot.docs.map((item) => [item.id, item.data() || {}]));
      emitMatches();
    },
    (error) => {
      console.error("[TwoWeeksAdmin] private feedback snapshot error:", error);
      onError?.({ source: "private feedback", code: error?.code || "unknown", message: error?.message || "조회 실패" });
      privateFeedbackByMatchId = new Map();
      emitMatches();
    }
  );

  const unsubDeclineReasons = onSnapshot(
    collection(db, "twoweeksProposalDeclineReasons"),
    (snapshot) => {
      const rows = snapshot.docs
        .map((item) => ({ ...item.data(), id: item.id }))
        .sort((a, b) => getTimestampMs(b.updatedAt || b.createdAt) - getTimestampMs(a.updatedAt || a.createdAt));

      if (typeof onDeclineReasons === "function") onDeclineReasons(rows);
    },
    (error) => {
      console.error("[TwoWeeksAdmin] decline reasons snapshot error:", error);
      onError?.({ source: "decline reasons", code: error?.code || "unknown", message: error?.message || "조회 실패" });
      if (typeof onDeclineReasons === "function") onDeclineReasons([]);
    }
  );

  return () => {
    unsubApplications();
    unsubPrivateApplications();
    unsubAdminMeta();
    unsubPrivateRefunds();
    unsubResponses();
    unsubMatches();
    unsubPrivateFeedback();
    unsubDeclineReasons();
  };
}

export async function updateTwoWeeksAdminMatchingMeta(applicationId = "", payload = {}, adminUid = "") {
  if (!applicationId) throw new Error("신청자 정보가 없습니다.");

  const applicationSnap = await getDoc(doc(db, "twoweeksApplications", applicationId));
  if (!applicationSnap.exists()) throw new Error("신청자 정보를 찾을 수 없습니다.");

  const application = applicationSnap.data() || {};
  const identity = application.identity || {};
  const [adminMetaSnap, legacyPrivateSnap] = await Promise.all([
    getDoc(doc(db, "twoweeksApplicationAdminMeta", applicationId)),
    getDoc(doc(db, "twoweeksApplicationPrivate", applicationId)),
  ]);
  const adminMetaDoc = adminMetaSnap.exists() ? adminMetaSnap.data() || {} : {};
  const legacyPrivate = legacyPrivateSnap.exists() ? legacyPrivateSnap.data() || {} : {};
  const trustedLegacyMeta = legacyPrivate?.adminMatchingMeta?.reviewedByUid
    ? legacyPrivate.adminMatchingMeta
    : {};
  const currentMeta = buildAdminMatchingMeta(
    adminMetaDoc.adminMatchingMeta || trustedLegacyMeta,
    identity
  );

  const nextMeta = buildAdminMatchingMeta(
    {
      ...currentMeta,
      ...payload,
      source: "admin_review",
      companyScaleStatus:
        identity.jobCategory === "회사원"
          ? (payload.companyScaleVerified || currentMeta.companyScaleVerified)
            ? "verified_by_admin"
            : "needs_review"
          : "not_applicable",
      updatedAtClient: new Date().toISOString(),
    },
    identity
  );

  await setDoc(
    doc(db, "twoweeksApplicationAdminMeta", applicationId),
    {
      applicationId,
      ownerUid: application.ownerUid || application.uid || legacyPrivate.ownerUid || "",
      adminMatchingMeta: {
        ...nextMeta,
        reviewedByUid: adminUid || "",
        reviewedAt: serverTimestamp(),
      },
      updatedAt: serverTimestamp(),
      createdAt: adminMetaSnap.exists()
        ? adminMetaDoc.createdAt || serverTimestamp()
        : serverTimestamp(),
    },
    { merge: true }
  );

  return nextMeta;
}

export function subscribeTwoWeeksRounds(onRounds) {
  return onSnapshot(
    collection(db, "twoweeksRounds"),
    (snapshot) => {
      const rows = snapshot.docs
        .map((item) => ({ id: item.id, ...item.data() }))
        .sort((a, b) => {
          const aValue = getTimestampMs(a.meetingStartAtClient || a.applyOpenAtClient || a.createdAt);
          const bValue = getTimestampMs(b.meetingStartAtClient || b.applyOpenAtClient || b.createdAt);
          return bValue - aValue;
        });

      onRounds(rows);
    },
    (error) => {
      console.error("[TwoWeeksAdmin] rounds snapshot error:", error);
    }
  );
}

export async function seedDefaultTwoWeeksRound(adminUid = "") {
  const nowClient = new Date().toISOString();
  const roundRef = doc(db, "twoweeksRounds", DEFAULT_ROUND_ID);

  await setDoc(
    roundRef,
    {
      label: DEFAULT_ROUND_LABEL,
      status: "open",
      memo: "기본 MVP 운영 회차",
      createdByUid: adminUid,
      createdAt: serverTimestamp(),
      createdAtClient: nowClient,
      updatedAt: serverTimestamp(),
      updatedAtClient: nowClient,
    },
    { merge: true }
  );

  return DEFAULT_ROUND_ID;
}

export async function createTwoWeeksRound({ payload = {}, adminUid = "" }) {
  const label = String(payload.label || "").trim();
  if (!label) throw new Error("회차명을 입력해주세요.");

  const nowClient = new Date().toISOString();
  const docRef = await addDoc(collection(db, "twoweeksRounds"), {
    label,
    status: payload.status || "draft",
    applyOpenAtClient: payload.applyOpenAtClient || "",
    applyCloseAtClient: payload.applyCloseAtClient || "",
    proposalStartAtClient: payload.proposalStartAtClient || "",
    scheduleDueAtClient: payload.scheduleDueAtClient || "",
    meetingStartAtClient: payload.meetingStartAtClient || "",
    meetingEndAtClient: payload.meetingEndAtClient || "",
    memo: String(payload.memo || "").trim(),
    createdByUid: adminUid,
    createdAt: serverTimestamp(),
    createdAtClient: nowClient,
    updatedAt: serverTimestamp(),
    updatedAtClient: nowClient,
  });

  return docRef.id;
}

export async function updateTwoWeeksRound(roundId = "", patch = {}, adminUid = "") {
  if (!roundId) throw new Error("수정할 회차 정보가 없습니다.");

  const cleanPatch = { ...patch };
  delete cleanPatch.id;

  await updateDoc(doc(db, "twoweeksRounds", roundId), {
    ...cleanPatch,
    updatedByUid: adminUid,
    updatedAt: serverTimestamp(),
    updatedAtClient: new Date().toISOString(),
  });
}

export async function updateTwoWeeksApplication(applicationId, patch) {
  if (!applicationId || !patch) return;

  const syncPrivateReview = async () => {
    const status = patch["verificationReview.status"];
    if (!status) return;
    await setDoc(doc(db, "twoweeksApplicationPrivate", applicationId), {
      verificationReview: {
        status,
        reviewedByUid: patch["verificationReview.reviewedByUid"] || "",
        reviewedAt: serverTimestamp(),
        reviewedAtClient: patch["verificationReview.reviewedAtClient"] || new Date().toISOString(),
      },
      updatedAt: serverTimestamp(),
    }, { merge: true });
  };

  if (patch["penaltyStats.lastAdminDecision"] === "returned_to_pool") {
    const applicationRef = doc(db, "twoweeksApplications", applicationId);

    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(applicationRef);
      if (!snapshot.exists()) throw new Error("신청 정보를 찾을 수 없습니다.");

      const current = { id: snapshot.id, ...snapshot.data() };
      if (!getNoResponseReviewState(current).isCurrentAdminReview) {
        throw new Error("최신 상태가 무응답 운영자 검토 정지가 아닙니다. 화면을 새로 확인해주세요.");
      }
      if (!isFullyApprovedApplication(current)) throw new Error("프로필 승인 상태를 먼저 확인해주세요.");
      if (!isIdentityVerifiedApplication(current)) throw new Error("본인인증을 먼저 완료해주세요.");
      if (!isMatchingDepositEligible(current.deposit || {},current)) throw new Error("기존 차감으로 인한 보증금 보충 상태를 확인해주세요.");

      const proposalStatus = String(current.currentProposal?.status || current.currentProposal?.response || "");
      const hasActiveProposal = Boolean(current.currentProposal?.candidateApplicationId) &&
        !["expired", "declined", "cancelled", "completed"].includes(proposalStatus);
      if (hasActiveProposal) throw new Error("진행 중인 매칭 제안이 있어 복귀할 수 없습니다.");

      transaction.update(applicationRef, patch);
    });
    return;
  }

  if (!shouldReconcileMatchingReadiness(patch)) {
    await updateDoc(doc(db, "twoweeksApplications", applicationId), patch);
    await syncPrivateReview();
    return;
  }

  const applicationRef = doc(db, "twoweeksApplications", applicationId);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(applicationRef);
    if (!snapshot.exists()) throw new Error("신청 정보를 찾을 수 없습니다.");

    const current = { id: snapshot.id, ...snapshot.data() };
    const activationPatch = getMatchingPoolActivationPatch(current, patch);

    transaction.update(applicationRef, {
      ...patch,
      ...activationPatch,
    });
  });
  await syncPrivateReview();
}

function marketingCallable(name) {
  return httpsCallable(getFunctions(undefined, "asia-northeast3"), name);
}

export async function getTwoWeeksMarketingDashboard(period = "all") {
  const result = await marketingCallable("getTwoWeeksMarketingDashboard")({ period });
  return result?.data || { summary: {}, campaigns: [], channels: [], referrals: [], referralPerformance: [] };
}

export async function createTwoWeeksMarketingCampaign(payload = {}) {
  const result = await marketingCallable("createTwoWeeksMarketingCampaign")(payload);
  return result?.data || { ok: true };
}

export async function setTwoWeeksMarketingCampaignStatus(code, active) {
  const result = await marketingCallable("setTwoWeeksMarketingCampaignStatus")({ code, active });
  return result?.data || { ok: true };
}

export async function setTwoWeeksReferralResolution({ applicationId, referrerApplicationId = "", clear = false }) {
  const result = await marketingCallable("setTwoWeeksReferralResolution")({
    applicationId,
    referrerApplicationId,
    clear,
  });
  return result?.data || { ok: true };
}

export function subscribeCafeCandidates(onCafes) {
  return onSnapshot(
    collection(db, "twoweeksCafeCandidates"),
    (snapshot) => {
      const rows = snapshot.docs
        .map((item) => ({ id: item.id, ...item.data() }))
        .sort((a, b) => {
          const areaCompare = String(a.area || "").localeCompare(String(b.area || ""), "ko");
          if (areaCompare) return areaCompare;

          const sortCompare = Number(a.sortOrder || 999) - Number(b.sortOrder || 999);
          if (sortCompare) return sortCompare;

          return String(a.name || "").localeCompare(String(b.name || ""), "ko");
        });

      onCafes(rows);
    },
    (error) => {
      console.error("[TwoWeeksAdmin] cafes snapshot error:", error);
    }
  );
}

export async function seedDefaultCafeCandidates(adminUid = "") {
  const snap = await getDocs(collection(db, "twoweeksCafeCandidates"));
  const existingKeys = new Set(
    snap.docs.map((item) => {
      const data = item.data() || {};
      return `${data.area || ""}__${data.name || ""}`;
    })
  );

  let created = 0;
  const nowClient = new Date().toISOString();

  for (const cafe of DEFAULT_CAFE_CANDIDATES) {
    const key = `${cafe.area}__${cafe.name}`;
    if (existingKeys.has(key)) continue;

    await addDoc(collection(db, "twoweeksCafeCandidates"), {
      ...cafe,
      createdAt: serverTimestamp(),
      createdAtClient: nowClient,
      createdByUid: adminUid,
      updatedAt: serverTimestamp(),
    });
    created += 1;
  }

  return { created };
}

export async function createCafeCandidate(payload = {}, adminUid = "") {
  const name = String(payload.name || "").trim();
  const area = String(payload.area || "").trim();

  if (!name || !area) throw new Error("지역과 카페명을 입력해주세요.");

  const mapQuery = String(payload.mapQuery || `${name}`).trim();
  const nowClient = new Date().toISOString();

  const docRef = await addDoc(collection(db, "twoweeksCafeCandidates"), {
    area,
    name,
    station: String(payload.station || "").trim(),
    reason: String(payload.reason || "").trim(),
    mapQuery,
    mapUrl: String(payload.mapUrl || `https://map.naver.com/p/search/${encodeURIComponent(mapQuery)}`).trim(),
    status: payload.status || "active",
    verificationStatus: payload.verificationStatus || "needs_check",
    sortOrder: Number(payload.sortOrder || 999),
    createdAt: serverTimestamp(),
    createdAtClient: nowClient,
    createdByUid: adminUid,
    updatedAt: serverTimestamp(),
  });

  return docRef.id;
}

export async function updateCafeCandidate(cafeId = "", patch = {}, adminUid = "") {
  if (!cafeId) throw new Error("수정할 카페 정보가 없습니다.");

  const { id, ...restPatch } = patch || {};
  const cleanPatch = {
    ...restPatch,
    updatedAt: serverTimestamp(),
    updatedAtClient: new Date().toISOString(),
    updatedByUid: adminUid,
  };

  if (typeof cleanPatch.name === "string") cleanPatch.name = cleanPatch.name.trim();
  if (typeof cleanPatch.area === "string") cleanPatch.area = cleanPatch.area.trim();
  if (typeof cleanPatch.station === "string") cleanPatch.station = cleanPatch.station.trim();
  if (typeof cleanPatch.reason === "string") cleanPatch.reason = cleanPatch.reason.trim();
  if (typeof cleanPatch.mapQuery === "string") cleanPatch.mapQuery = cleanPatch.mapQuery.trim();

  if (cleanPatch.lastVerifiedAt instanceof Date) {
    cleanPatch.lastVerifiedAtClient = cleanPatch.lastVerifiedAt.toISOString();
    delete cleanPatch.lastVerifiedAt;
  }

  if (typeof cleanPatch.mapQuery === "string" && cleanPatch.mapQuery && !cleanPatch.mapUrl) {
    cleanPatch.mapUrl = `https://map.naver.com/p/search/${encodeURIComponent(cleanPatch.mapQuery)}`;
  }

  await updateDoc(doc(db, "twoweeksCafeCandidates", cafeId), cleanPatch);
}

export async function deleteCafeCandidate(cafeId = "") {
  if (!cafeId) throw new Error("삭제할 카페 정보가 없습니다.");
  await deleteDoc(doc(db, "twoweeksCafeCandidates", cafeId));
}

export async function markAllCafeCandidatesNeedCheck(adminUid = "") {
  const snap = await getDocs(collection(db, "twoweeksCafeCandidates"));
  const nowClient = new Date().toISOString();

  await Promise.all(
    snap.docs.map((item) =>
      updateDoc(item.ref, {
        verificationStatus: "needs_check",
        lastBulkCheckRequestedAt: serverTimestamp(),
        lastBulkCheckRequestedAtClient: nowClient,
        lastBulkCheckRequestedByUid: adminUid,
        updatedAt: serverTimestamp(),
      })
    )
  );

  return { count: snap.docs.length };
}

function makeDepositHistoryEntry({ type = "", amount = 0, balanceAfter = 0, reason = "", matchId = "", adminUid = "", note = "" } = {}) {
  const nowClient = new Date().toISOString();
  return {
    id: `${type || "deposit"}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type,
    amount: Number(amount || 0),
    balanceAfter: Number(balanceAfter || 0),
    reason,
    matchId,
    note,
    adminUid,
    createdAtClient: nowClient,
  };
}

function resolveDepositAmount(application = {}, amountOverride = null) {
  const hasOverride = amountOverride !== null && amountOverride !== undefined && amountOverride !== "";
  const fallback = getDepositRequiredBalance(application?.deposit || {});
  const amount = normalizeDepositAmount(hasOverride ? amountOverride : fallback, fallback);

  if (amount < 0 || amount > 1000000) {
    throw new Error("예치금은 0원 이상 1,000,000원 이하로 입력해주세요.");
  }

  return amount;
}

function buildDepositConfirmationPatch(application = {}, adminUid = "", amountOverride = null) {
  const deposit = application?.deposit || {};
  const requiredBalance = resolveDepositAmount(application, amountOverride);
  const previousRequiredBalance = getDepositRequiredBalance(deposit);
  const previousBalance = getDepositBalance(deposit);
  const waived = requiredBalance === 0;
  const wasConfirmed = ["confirmed", "waived"].includes(String(deposit.status || ""));
  const nowClient = new Date().toISOString();
  const patch = {
    "deposit.policy": waived ? "waived" : "required",
    "deposit.status": waived ? "waived" : "confirmed",
    "deposit.waived": waived,
    "deposit.amount": requiredBalance,
    "deposit.balance": requiredBalance,
    "deposit.requiredBalance": requiredBalance,
    "deposit.topUpRequiredAmount": 0,
    "deposit.totalDeposited": waived ? Number(deposit.totalDeposited || 0) : Math.max(Number(deposit.totalDeposited || 0), requiredBalance),
    "deposit.totalDeducted": Number(deposit.totalDeducted || 0),
    "deposit.participationEligible": true,
    "deposit.policySnapshot": getDepositPolicySnapshot(requiredBalance),
    "deposit.confirmedAt": waived ? deleteField() : serverTimestamp(),
    "deposit.confirmedAtClient": nowClient,
    "deposit.confirmedByUid": waived ? deleteField() : adminUid,
    "deposit.waivedAt": waived ? serverTimestamp() : deleteField(),
    "deposit.waivedAtClient": waived ? nowClient : deleteField(),
    "deposit.waivedByUid": waived ? adminUid : deleteField(),
    "deposit.waiverReason": waived ? "관리자 설정" : deleteField(),
    updatedAt: serverTimestamp(),
  };

  if (!wasConfirmed) {
    patch["deposit.history"] = arrayUnion(makeDepositHistoryEntry({
      type: waived ? "deposit_waiver" : "initial_deposit",
      amount: requiredBalance,
      balanceAfter: requiredBalance,
      reason: waived ? "admin_deposit_waiver" : "initial_deposit_confirmed",
      adminUid,
      note: waived ? "관리자 예치금 면제" : "최초 예치금 입금 확인",
    }));
  } else if (previousRequiredBalance !== requiredBalance || previousBalance !== requiredBalance) {
    patch["deposit.history"] = arrayUnion(makeDepositHistoryEntry({
      type: "required_balance_adjustment",
      amount: requiredBalance - previousRequiredBalance,
      balanceAfter: requiredBalance,
      reason: "admin_required_balance_adjustment",
      adminUid,
      note: `관리자 기준 예치금 변경 (${previousRequiredBalance.toLocaleString()}원 → ${requiredBalance.toLocaleString()}원)`,
    }));
  }

  return { patch, requiredBalance };
}

function buildDepositTopUpMessage(application = {}, requiredAmount = 0) {
  const basic = getBasic(application);
  const name = basic.name || basic.nickname || "신청자";
  const deposit = application?.deposit || {};
  const requiredBalance = getDepositRequiredBalance(deposit);
  const balance = getDepositBalance(deposit);
  const dashboardUrl = getDashboardUrl(application);

  return [
    "[투윅스] 예치금 추가 예치 안내",
    `${name}님, 현재 예치금 잔액은 ${balance.toLocaleString()}원입니다.`,
    `다음 매칭 참여를 위해 ${Number(requiredAmount || 0).toLocaleString()}원을 추가 예치해주세요.`,
    "",
    `기준 예치금: ${requiredBalance.toLocaleString()}원`,
    `입금계좌: ${TWOWEEKS_DEPOSIT_BANK.bankName} ${TWOWEEKS_DEPOSIT_BANK.accountNumber} ${TWOWEEKS_DEPOSIT_BANK.accountHolder}`,
    "",
    "추가 예치금 입금 확인 전에는 다음 매칭이 진행되지 않습니다.",
    "",
    "예치금 현황 확인:",
    dashboardUrl,
  ].join(String.fromCharCode(10));
}

function buildDepositTopUpConfirmedMessage(application = {}, amount = 0) {
  const basic = getBasic(application);
  const name = basic.name || basic.nickname || "신청자";
  const dashboardUrl = getDashboardUrl(application);
  const requiredBalance = getDepositRequiredBalance(application?.deposit || {});

  return [
    "[투윅스] 추가 예치금 확인 완료",
    `${name}님, 추가 예치금 ${Number(amount || 0).toLocaleString()}원 입금이 확인되었습니다.`,
    `현재 예치금 잔액은 ${requiredBalance.toLocaleString()}원이며 다음 매칭 참여가 가능합니다.`,
    "",
    "예치금 현황 확인:",
    dashboardUrl,
  ].join(String.fromCharCode(10));
}

function buildNoShowDepositDeductionMessage(application = {}, deductionAmount = null, topUpRequiredAmount = null) {
  const basic = getBasic(application);
  const name = basic.name || basic.nickname || "신청자";
  const deposit = application?.deposit || {};
  const requiredBalance = getDepositRequiredBalance(deposit);
  const safeDeductionAmount = deductionAmount !== null && Number.isFinite(Number(deductionAmount))
    ? Number(deductionAmount)
    : requiredBalance;
  const balance = Math.max(0, getDepositBalance(deposit) - safeDeductionAmount);
  const safeTopUpRequiredAmount = topUpRequiredAmount !== null && Number.isFinite(Number(topUpRequiredAmount))
    ? Number(topUpRequiredAmount)
    : Math.max(0, requiredBalance - balance);
  const dashboardUrl = getDashboardUrl(application);

  return [
    "[투윅스] 노쇼 확정 및 예치금 차감 안내",
    `${name}님, 운영자 확인 결과 해당 만남이 노쇼로 확정되었습니다.`,
    `예치금 ${safeDeductionAmount.toLocaleString()}원이 차감되어 현재 잔액은 ${balance.toLocaleString()}원입니다.`,
    `다음 매칭 참여를 위해 ${safeTopUpRequiredAmount.toLocaleString()}원의 추가 예치가 필요합니다.`,
    "",
    `입금계좌: ${TWOWEEKS_DEPOSIT_BANK.bankName} ${TWOWEEKS_DEPOSIT_BANK.accountNumber} ${TWOWEEKS_DEPOSIT_BANK.accountHolder}`,
    "추가 예치금 입금 확인 전에는 다음 매칭이 진행되지 않습니다.",
    "",
    "예치금 현황 확인:",
    dashboardUrl,
  ].join(String.fromCharCode(10));
}

async function sendDepositMessage(application = {}, message = "", subject = "투윅스 예치금 안내") {
  const phone = getApplicationPhone(application);
  if (!phone) return { status: "skipped", reason: "NO_PHONE" };

  try {
    await sendLms(phone, message, subject, { forceLms: true });
    return { status: "sent", phoneLast4: phone.slice(-4), sentAtClient: new Date().toISOString() };
  } catch (error) {
    console.error("[TwoWeeksAdmin] deposit sms failed:", error);
    return {
      status: "failed",
      phoneLast4: phone.slice(-4),
      reason: "SMS_SEND_FAILED",
      failedAtClient: new Date().toISOString(),
    };
  }
}

export async function sendDepositTopUpReminderSms(application = {}, adminUid = "") {
  if (!application?.id) throw new Error("신청자 정보를 확인할 수 없습니다.");

  const snap = await getDoc(doc(db, "twoweeksApplications", application.id));
  const freshApplication = snap.exists() ? { id: snap.id, ...snap.data() } : application;
  const requiredAmount = getDepositTopUpRequiredAmount(freshApplication.deposit || {});

  if (requiredAmount <= 0) {
    throw new Error("현재 추가 예치가 필요한 회원이 아닙니다.");
  }

  const sms = await sendDepositMessage(
    freshApplication,
    buildDepositTopUpMessage(freshApplication, requiredAmount),
    "투윅스 추가 예치 안내"
  );

  await updateDoc(doc(db, "twoweeksApplications", application.id), {
    "deposit.topUpReminderSms": sms,
    "deposit.topUpReminderSentAt": serverTimestamp(),
    "deposit.topUpReminderSentAtClient": new Date().toISOString(),
    "deposit.topUpReminderSentByUid": adminUid,
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  return { requiredAmount, sms };
}

export async function sendInitialDepositReminderSms(application = {}, adminUid = "") {
  if (!application?.id) throw new Error("신청자 정보를 확인할 수 없습니다.");

  const ref = doc(db, "twoweeksApplications", application.id);
  const snap = await getDoc(ref);
  const freshApplication = snap.exists() ? { id: snap.id, ...snap.data() } : application;
  const deposit = freshApplication.deposit || {};
  const matchId = String(freshApplication.currentProposal?.matchId || "");
  const linkedMatch = matchId ? await getDoc(doc(db, "twoweeksMatches", matchId)) : null;
  const match = linkedMatch?.data();
  const entry = match?.paymentGate?.members?.[freshApplication.id];
  if (match?.scheduleStatus !== "deposit_pending" || match.paymentGate?.phase !== "before_schedule" ||
      !["pending", "reported"].includes(entry?.status) || !(Number(entry.amountDue) > 0)) {
    throw new Error("현재 매칭에서 추가 입금이 필요한 회원에게 재안내할 수 있습니다.");
  }
  const resend = httpsCallable(getFunctions(undefined, "asia-northeast3"), "manageTwoWeeksMeetingDeposit");
  const result = await resend({ action: "resend_notice", matchId, applicationId: freshApplication.id });
  const sms = result.data?.notices?.find((notice) => notice.applicationId === freshApplication.id) ||
    { status: "skipped", reason: "NO_DELIVERY_RESULT" };
  const requiredAmount = Number(entry.amountDue);
  const requiredBalance = Number(entry.requiredBalance || 0);
  const nowClient = new Date().toISOString();
  const sent = sms.status === "sent";
  const patch = {
    "deposit.initialReminderAttemptCount": increment(1),
    "deposit.initialReminderLastSms": sms,
    "deposit.initialReminderLastAttemptAt": serverTimestamp(),
    "deposit.initialReminderLastAttemptAtClient": nowClient,
    "deposit.initialReminderLastAttemptByUid": adminUid,
    updatedAt: serverTimestamp(),
  };

  if (sent) {
    patch["deposit.initialReminderSentCount"] = increment(1);
    patch["deposit.initialReminderLastSentAt"] = serverTimestamp();
    patch["deposit.initialReminderLastSentAtClient"] = nowClient;
    patch["deposit.initialReminderLastSentByUid"] = adminUid;
  }

  await updateDoc(ref, patch);

  return {
    requiredAmount,
    requiredBalance,
    reminderCount: Number(deposit.initialReminderSentCount || 0) + (sent ? 1 : 0),
    sms,
  };
}

export async function confirmDepositTopUp(application = {}, adminUid = "") {
  if (!application?.id) throw new Error("신청자 정보를 확인할 수 없습니다.");

  const ref = doc(db, "twoweeksApplications", application.id);
  const snap = await getDoc(ref);
  const freshApplication = snap.exists() ? { id: snap.id, ...snap.data() } : application;
  if (freshApplication.currentProposal?.matchId) {
    const activeSnap = await getDoc(doc(db,"twoweeksMatches",freshApplication.currentProposal.matchId));
    if (activeSnap.exists() && !["completed","declined","cancelled","canceled","failed","expired"].includes(activeSnap.data()?.status)) {
      throw new Error("진행 중인 소개가 있습니다. 보증금 승인은 관리자 일정관리에서 처리해주세요.");
    }
  }
  const profilePhotosReady = hasMatchingEligibleProfilePhotos(freshApplication);
  const deposit = freshApplication.deposit || {};
  const requiredBalance = getDepositRequiredBalance(deposit);
  const balance = getDepositBalance(deposit);
  const requiredAmount = Math.max(0, requiredBalance - balance);

  if (requiredAmount <= 0) {
    throw new Error("추가 예치가 필요한 금액이 없습니다.");
  }

  const nowClient = new Date().toISOString();
  const inferredPreviouslyDeposited = Math.max(
    Number(deposit.totalDeposited || 0),
    balance + Number(deposit.totalDeducted || 0),
    deposit.status === "confirmed" ? requiredBalance : 0
  );
  const totalDeposited = inferredPreviouslyDeposited + requiredAmount;
  const history = makeDepositHistoryEntry({
    type: "top_up",
    amount: requiredAmount,
    balanceAfter: requiredBalance,
    reason: "next_matching_top_up",
    adminUid,
    note: "다음 매칭 참여를 위한 추가 예치금 입금 확인",
  });

  await updateDoc(ref, {
    "deposit.status": "confirmed",
    "deposit.balance": requiredBalance,
    "deposit.requiredBalance": requiredBalance,
    "deposit.topUpRequiredAmount": 0,
    "deposit.totalDeposited": totalDeposited,
    "deposit.participationEligible": true,
    "deposit.lastTopUpAmount": requiredAmount,
    "deposit.lastTopUpConfirmedAt": serverTimestamp(),
    "deposit.lastTopUpConfirmedAtClient": nowClient,
    "deposit.lastTopUpConfirmedByUid": adminUid,
    "deposit.noShowResolution": "top_up_completed",
    "deposit.history": arrayUnion(history),
    matchingStatus: profilePhotosReady ? "not_started" : "not_ready",
    nextRoundStatus: profilePhotosReady ? "ready" : "not_ready",
    scheduleStatus: "not_started",
    meetingStatus: "not_started",
    photoRevealStatus: "hidden",
    currentProposal: deleteField(),
    schedule: deleteField(),
    "penaltyStats.reviewStatus": "cleared_after_top_up",
    updatedAt: serverTimestamp(),
  });

  const nextApplication = {
    ...freshApplication,
    deposit: {
      ...deposit,
      status: "confirmed",
      balance: requiredBalance,
      topUpRequiredAmount: 0,
    },
  };
  const sms = await sendDepositMessage(
    nextApplication,
    buildDepositTopUpConfirmedMessage(nextApplication, requiredAmount),
    "투윅스 추가 예치 확인"
  );

  await updateDoc(ref, {
    "deposit.topUpConfirmedSms": sms,
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  return { requiredAmount, balance: requiredBalance, sms };
}

function getApplicationPhone(application = {}) {
  const basic = getBasic(application);
  return normalizePhone(basic.phoneNormalized || basic.phone || application?.phoneIdentityVerification?.phone);
}

function getSiteOrigin() {
  const configuredOrigin =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_SERVICE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "";

  if (configuredOrigin) return configuredOrigin.replace(/\/$/, "");

  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }

  return "https://charmingsoup.com";
}

function getDashboardUrl(application = {}) {
  if (application?.dashboardAccess?.url) return application.dashboardAccess.url;

  if (application?.dashboardAccess?.path) {
    return `${getSiteOrigin()}${application.dashboardAccess.path}`;
  }

  return `${getSiteOrigin()}/2weeks/proposal/dashboard`;
}

const AFTER_MUTUAL_ACCEPTANCE_LINE = "두 분이 소개를 수락하면 일정 조율 전에 이번 만남에 적용되는 이용료와 보증금을 안내드립니다.";

function buildApprovalMessage(application = {}) {
  const basic = getBasic(application);
  const name = basic.name || basic.nickname || "신청자";
  const dashboardUrl = getDashboardUrl(application);
  return [
    "[투윅스] 프로필 검토 완료 안내",
    `${name}님, 작성하신 프로필이 승인되었습니다.`,
    AFTER_MUTUAL_ACCEPTANCE_LINE,
    "소개가 가능한 경우 연락드릴게요.",
    "",
    "신청현황 확인:",
    dashboardUrl,
  ].join(String.fromCharCode(10));
}

function buildApplicationCompletedMessage(application = {}) {
  const basic = getBasic(application);
  const name = basic.name || basic.nickname || "신청자";
  const dashboardUrl = getDashboardUrl(application);

  return [
    "[투윅스] 신청이 완료되었습니다.",
    `${name}님, 프로필 검토가 완료되었습니다. 적합한 소개가 준비되면 연락드릴게요.`,
    AFTER_MUTUAL_ACCEPTANCE_LINE,
    "",
    "신청현황 확인:",
    dashboardUrl,
  ].join(String.fromCharCode(10));
}

async function completeApplicationRecord(application = {}, adminUid = "", amountOverride = null) {
  if (!application?.id) return null;
  assertTwoWeeksIdentityVerified(application);
  assertTwoWeeksProfilePhotos(application);

  const nowClient = new Date().toISOString();
  // Completing a registration NEVER fabricates a bank transfer.
  const depositConfirmation = resolveDepositAmount(application, amountOverride) === 0
    ? buildDepositConfirmationPatch(application, adminUid, 0) : {patch:{}};
  const patch = {
    status: "approved",
    reviewStatus: "approved",
    approvedAt: serverTimestamp(),
    approvedAtClient: nowClient,
    approvedByUid: adminUid,
    ...depositConfirmation.patch,
    applicationCompletedAt: serverTimestamp(),
    applicationCompletedAtClient: nowClient,
    applicationCompletedByUid: adminUid,
    updatedAt: serverTimestamp(),
  };

  await updateTwoWeeksApplication(application.id, patch);

  return application.id;
}

async function sendApplicationCompletedSms(application = {}) {
  const phone = getApplicationPhone(application);

  if (!phone) {
    return {
      status: "skipped",
      reason: "NO_PHONE",
    };
  }

  try {
    await sendLms(phone, buildApplicationCompletedMessage(application), "투윅스 신청 완료", {
      forceLms: true,
    });

    return {
      status: "sent",
      phoneLast4: phone.slice(-4),
      sentAtClient: new Date().toISOString(),
    };
  } catch (error) {
    console.error("[TwoWeeksAdmin] application complete sms failed:", error);

    return {
      status: "failed",
      phoneLast4: phone.slice(-4),
      reason: "SMS_SEND_FAILED",
      failedAtClient: new Date().toISOString(),
    };
  }
}

export async function completeApplicationWithSms(application = {}, adminUid = "", amountOverride = null) {
  if (!application?.id) return null;

  const ref = doc(db, "twoweeksApplications", application.id);
  const snapshot = await getDoc(ref);
  if (!snapshot.exists()) throw new Error("신청 정보를 찾을 수 없습니다.");
  const current = { ...snapshot.data(), id: snapshot.id };
  const completed = isApplicationCompleted(current);
  if (completed && (current.applicationCompletedSms?.status !== "failed" ||
    current.status !== "approved" || current.reviewStatus !== "approved" || current.withdrawal?.status === "completed")) {
    return { applicationId: current.id, skipped: true, reason: "이미 신청완료", sms: { status: "skipped", reason: "ALREADY_COMPLETED" } };
  }

  if (!completed) await completeApplicationRecord(current, adminUid, amountOverride);
  const sms = await sendApplicationCompletedSms(current);
  await updateDoc(ref, {
    applicationCompletedSms: sms,
    applicationCompletedSmsUpdatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    applicationId: application.id,
    skipped: false,
    sms,
  };
}

export async function completeApplicationsWithSms(applications = [], adminUid = "") {
  const targets = applications.filter((item) => item?.id);
  const completed = [];
  const skipped = [];
  const failed = [];

  for (const application of targets) {
    const blockedReason = getApplicationCompletionBlockReason(application);

    if (blockedReason) {
      skipped.push({
        applicationId: application.id,
        name: getApplicationName(application),
        reason: blockedReason,
      });
      continue;
    }

    try {
      const result = await completeApplicationWithSms(application, adminUid);
      if (result?.skipped) {
        skipped.push({
          applicationId: application.id,
          name: getApplicationName(application),
          reason: result.reason || "처리 제외",
        });
      } else if (result) {
        completed.push(result);
      }
    } catch (error) {
      failed.push({
        applicationId: application.id,
        name: getApplicationName(application),
        reason: error?.message || "신청완료 처리 실패",
      });
    }
  }

  return {
    completed,
    skipped,
    failed,
  };
}

export async function completeApplicationsWithoutSms(applications = [], adminUid = "") {
  const targets = applications.filter((item) => item?.id);
  const completed = [];
  const skipped = [];
  const failed = [];

  for (const application of targets) {
    const blockedReason = getApplicationCompletionBlockReason(application);

    if (blockedReason) {
      skipped.push({
        applicationId: application.id,
        name: getApplicationName(application),
        reason: blockedReason,
      });
      continue;
    }

    try {
      await completeApplicationRecord(application, adminUid);
      completed.push(application.id);
    } catch (error) {
      failed.push({
        applicationId: application.id,
        name: getApplicationName(application),
        reason: error?.message || "신청완료 처리 실패",
      });
    }
  }

  return {
    completed,
    skipped,
    failed,
  };
}

function buildIncompleteMessage(application = {}, reasonText = "") {
  const basic = getBasic(application);
  const name = basic.name || basic.nickname || "신청자";
  const dashboardUrl = getDashboardUrl(application);

  const reason = String(reasonText || "").trim().replace(/\s+/g, " ").slice(0, 500);

  return [
    "[투윅스] 신청 정보 보완이 필요합니다.",
    `${name}님, 안녕하세요. 투윅스입니다.`,
    "프로필 검토 중 보완이 필요한 항목이 확인되었습니다.",
    "",
    reason || `프로필 사진 최소 ${TWOWEEKS_MIN_PROFILE_PHOTOS}장, 직업/회사 정보, 인증자료 등을 확인한 뒤 다시 제출해주세요.`,
    "",
    "신청현황 확인:",
    dashboardUrl,
  ].join(String.fromCharCode(10));
}

async function approveApplicationRecord(application = {}, adminUid = "", amountOverride = null) {
  if (!application?.id) return null;
  assertTwoWeeksIdentityVerified(application);
  assertTwoWeeksProfilePhotos(application);

  const requiredBalance = resolveDepositAmount(application, amountOverride);
  const balance = getDepositBalance(application?.deposit || {});
  const waiverPatch = requiredBalance === 0
    ? buildDepositConfirmationPatch(application, adminUid, 0).patch
    : {};

  await updateTwoWeeksApplication(application.id, {
    status: "approved",
    reviewStatus: "approved",
    approvedAt: serverTimestamp(),
    approvedAtClient: new Date().toISOString(),
    approvedByUid: adminUid,
    "deposit.amount": requiredBalance,
    "deposit.requiredBalance": requiredBalance,
    "deposit.topUpRequiredAmount": Math.max(0, requiredBalance - balance),
    "deposit.policySnapshot": getDepositPolicySnapshot(requiredBalance),
    ...waiverPatch,
    updatedAt: serverTimestamp(),
  });

  return application.id;
}

async function sendApprovalSms(application = {}) {
  const phone = getApplicationPhone(application);

  if (!phone) {
    return {
      status: "skipped",
      reason: "NO_PHONE",
    };
  }

  try {
    await sendLms(phone, buildApprovalMessage(application), "투윅스 신청 승인", {
      forceLms: true,
    });

    return {
      status: "sent",
      phoneLast4: phone.slice(-4),
      sentAtClient: new Date().toISOString(),
    };
  } catch (error) {
    console.error("[TwoWeeksAdmin] approval sms failed:", error);

    return {
      status: "failed",
      phoneLast4: phone.slice(-4),
      reason: "SMS_SEND_FAILED",
      failedAtClient: new Date().toISOString(),
    };
  }
}

export async function approveApplicationWithSms(application = {}, adminUid = "", amountOverride = null) {
  if (!application?.id) return null;

  await approveApplicationRecord(application, adminUid, amountOverride);
  const sms = await sendApprovalSms(application);

  await updateDoc(doc(db, "twoweeksApplications", application.id), {
    approvalSms: sms,
    approvalSmsUpdatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    applicationId: application.id,
    sms,
  };
}

export async function approveApplicationsWithSms(applications = [], adminUid = "") {
  const targets = applications.filter((item) => item?.id);
  const results = [];

  for (const application of targets) {
    const result = await approveApplicationWithSms(application, adminUid);
    if (result) results.push(result);
  }

  return results;
}

export async function approveApplicationsWithoutSms(applications = [], adminUid = "") {
  const targets = applications.filter((item) => item?.id);
  const results = [];

  for (const application of targets) {
    await approveApplicationRecord(application, adminUid);
    results.push(application.id);
  }

  return results;
}

export async function sendIncompleteApplicationSms(application = {}, reasonText = "", adminUid = "") {
  if (!application?.id) return null;

  const phone = getApplicationPhone(application);

  if (!phone) {
    return {
      status: "skipped",
      reason: "NO_PHONE",
    };
  }

  try {
    const cleanReason = String(reasonText || "").trim().replace(/\s+/g, " ").slice(0, 500);
    await sendLms(phone, buildIncompleteMessage(application, cleanReason), "투윅스 정보 보완", {
      forceLms: true,
    });

    const result = {
      status: "sent",
      phoneLast4: phone.slice(-4),
      sentAtClient: new Date().toISOString(),
    };

    await updateDoc(doc(db, "twoweeksApplications", application.id), {
      reviewStatus: "incomplete",
      incompleteSms: result,
      incompleteReason: cleanReason,
      incompleteRequestedByUid: adminUid,
      incompleteRequestedAtClient: result.sentAtClient,
      incompleteSmsUpdatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return result;
  } catch (error) {
    console.error("[TwoWeeksAdmin] incomplete sms failed:", error);

    const result = {
      status: "failed",
      phoneLast4: phone.slice(-4),
      reason: "SMS_SEND_FAILED",
      failedAtClient: new Date().toISOString(),
    };

    await updateDoc(doc(db, "twoweeksApplications", application.id), {
      incompleteSms: result,
      incompleteSmsUpdatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    return result;
  }
}

export async function confirmDepositApplications(applications = [], adminUid = "", amountOverride = null) {
  const targets = applications.filter((item) => item?.id);
  targets.forEach(assertTwoWeeksIdentityVerified);
  if (targets.length) {
    throw new Error("회원가입 단계에서 만남 보증금을 선입금 확인할 수 없습니다. 일정관리의 보증금 대기 건에서 은행 입금을 확인해주세요.");
  }

  await Promise.all(
    targets.map((application) => {
      const { patch } = buildDepositConfirmationPatch(application, adminUid, amountOverride);
      return updateTwoWeeksApplication(application.id, patch);
    })
  );

  return targets.length;
}

function getProposalDashboardUrl(application = {}) {
  return getDashboardUrl(application);
}

function buildProposalMessage(application = {}, candidate = {}) {
  const basic = getBasic(application);
  const candidateBasic = getBasic(candidate);
  const name = basic.name || basic.nickname || "신청자";
  const dashboardUrl = getProposalDashboardUrl(application);

  return [
    "[투윅스] 새로운 인연을 소개해드려요.",
    `${name}님, 이번에 소개해드릴 분이 도착했어요.`,
    "",
    "나의 소개 페이지에서 상대 프로필을 확인하고 안내된 기한 안에 응답해주세요.",
    "양쪽 모두 만남 진행 의사가 확인되면 일정/지역 조율 단계가 열립니다.",
    "",
    candidateBasic.age ? `소개 상대: ${candidateBasic.age}세 / ${candidate?.identity?.jobCategory || "직장인"}` : null,
    "",
    "신청현황 확인:",
    dashboardUrl,
  ]
    .filter((line) => line !== null)
    .join(String.fromCharCode(10));
}

async function sendProposalSms(application = {}, candidate = {}) {
  // 테스트 신청자에게 실SMS를 발송하지 않는다. 일반 회원 발송 정책은 유지한다.
  if (experiencePolicy.isTestMember(application)) return { status: "skipped", reason: "TEST_ACCOUNT" };
  const phone = getApplicationPhone(application);

  if (!phone) {
    return {
      status: "skipped",
      reason: "NO_PHONE",
    };
  }

  try {
    await sendLms(phone, buildProposalMessage(application, candidate), "투윅스 새로운 소개", {
      forceLms: true,
    });

    return {
      status: "sent",
      phoneLast4: phone.slice(-4),
      sentAtClient: new Date().toISOString(),
    };
  } catch (error) {
    console.error("[TwoWeeksAdmin] proposal sms failed:", error);

    return {
      status: "failed",
      phoneLast4: phone.slice(-4),
      reason: "SMS_SEND_FAILED",
      failedAtClient: new Date().toISOString(),
    };
  }
}

function buildCurrentProposal(candidateApplicationId, matchId, timing = {}) {
  return {
    candidateApplicationId,
    matchId,
    status: "proposed",
    response: "pending",
    responseDueDays: RESPONSE_DUE_DAYS,
    responseDueHours: TWOWEEKS_PROPOSAL_RESPONSE_DUE_HOURS,
    responseDueAtClient: timing.responseDueAtClient,
    createdAt: serverTimestamp(),
    createdAtClient: timing.createdAtClient,
  };
}

async function getExistingPairMatches(maleId = "", femaleId = "") {
  if (!maleId || !femaleId) return [];
  const snap = await getDocs(
    query(
      collection(db, "twoweeksMatches"),
      where("maleApplicationId", "==", maleId),
      where("femaleApplicationId", "==", femaleId)
    )
  );
  return snap.docs.map((item) => ({ id: item.id, ...item.data() }));
}

export async function createTwoWeeksMatch({
  male,
  female,
  acknowledgedConflictCodes = [],
  companyConfirmationKey = "",
  mode="manual",
  recommendationNote = "",
  adminUid = "",
}) {
  if (!male?.id || !female?.id) return null;

  const create = httpsCallable(getFunctions(undefined, "asia-northeast3"), "createTwoWeeksSafeMatch");
  const result = (await create({maleApplicationId:male.id, femaleApplicationId:female.id,
    mode,dispatchProtocol:1,acknowledgedConflictCodes, companyConfirmationKey, recommendationNote, operationId:crypto.randomUUID()})).data;
  const matchId = result.matchId;
  if (result.alreadyCreated) return {matchId, smsResults:{male:{status:"skipped"},female:{status:"skipped"}}};

  const claim=httpsCallable(getFunctions(undefined,"asia-northeast3"),"controlTwoWeeksProposalDispatch");
  if(!(await claim({action:"claim",matchId})).data?.claimed)return {matchId,smsResults:{male:{status:"skipped"},female:{status:"skipped"}}};
  const smsResults = {
    male: await sendProposalSms(male, female),
    female: await sendProposalSms(female, male),
  };

  await claim({action:"finish",matchId,results:smsResults});

  return {
    matchId,
    smsResults,
  };
}

export async function createBulkTwoWeeksMatches({ pairs = [], adminUid = "" }) {
  const results = [];

  for (const pair of pairs) {
    const result = await createTwoWeeksMatch({
      male: pair.male,
      female: pair.female,
      mode:"automatic",
      adminUid,
    });

    if (result?.matchId) results.push(result);
  }

  return results;
}

export async function prepareNextRoundApplication({
  applicationId = "",
  match = null,
  mode = "ready",
  adminUid = "",
}) {
  if (!applicationId) throw new Error("매칭 상태를 처리할 신청자 정보가 없습니다.");

  const matchId = typeof match === "string" ? match : match?.id || "";
  const nowClient = new Date().toISOString();
  const isReady = mode === "ready";
  const currentApplication = await getApplicationById(applicationId);
  if (!currentApplication) throw new Error("회원 신청서가 존재하지 않습니다.");
  let verifiedMeetingCompleted = false;
  if (isReady) {
    if (!isActiveApplication(currentApplication) || !isFullyApprovedApplication(currentApplication) || !isIdentityVerifiedApplication(currentApplication)) {
      throw new Error("이용 상태·승인·본인인증이 완료된 회원만 매칭풀에 복귀할 수 있습니다.");
    }
    if (!isMatchingDepositEligible(currentApplication.deposit || {},currentApplication) || isMatchingRestricted(currentApplication)) {
      throw new Error("예치금 잔액 또는 회원 제재 상태를 확인해주세요. 제한 상태는 임의로 해제할 수 없습니다.");
    }
    if (currentApplication.matchingAvailability && currentApplication.matchingAvailability !== "active") {
      throw new Error("매칭 일시정지·참여중단 상태는 먼저 별도 절차로 해제해야 합니다.");
    }
    if (["admin_review", "top_up_required", "sanction_restricted", "user_paused"].includes(String(currentApplication.nextRoundStatus || ""))) {
      throw new Error("검토·추가예치·제재·회원 일시정지 사유를 먼저 해결해야 합니다.");
    }
    const proposal = currentApplication.currentProposal || {};
    // 수락/거절 결과는 proposal.status(초기 proposed)보다 proposal.response에 먼저 반영될 수 있습니다.
    // 거절한 소개를 영구히 진행 중으로 오판하지 않되, 매칭 문서도 반드시 대조합니다.
    const terminalStates = new Set(["expired", "proposal_expired", "schedule_expired", "declined", "failed", "cancelled", "canceled", "completed", "withdrawn"]);
    const proposalStates = [proposal.response, proposal.status].map((value) => String(value || ""));
    if (proposal.candidateApplicationId && !proposalStates.some((value) => terminalStates.has(value))) {
      throw new Error("진행 중인 소개가 있으므로 다음 회차로 복귀할 수 없습니다.");
    }
    const linkedMatchId = String(proposal.matchId || matchId || "");
    if (proposal.matchId && matchId && proposal.matchId !== matchId) {
      throw new Error("선택한 매칭과 회원의 현재 소개가 다릅니다. 목록을 새로고침해주세요.");
    }
    if (linkedMatchId) {
      const linkedMatchSnap = await getDoc(doc(db, "twoweeksMatches", linkedMatchId));
      if (!linkedMatchSnap.exists()) throw new Error("이전 매칭 기록을 확인할 수 없습니다. 먼저 매칭 이력을 확인해주세요.");
      const linkedMatch = linkedMatchSnap.data() || {};
      const currentMatchState = [linkedMatch.status, linkedMatch.proposalStatus, linkedMatch.scheduleStatus].map((value) => String(value || ""));
      if (!currentMatchState.some((value) => terminalStates.has(value))) {
        throw new Error("연결된 매칭이 아직 종료되지 않았습니다. 상대방 상태와 매칭 종료 처리를 확인해주세요.");
      }
      verifiedMeetingCompleted = ["completed"].includes(String(linkedMatch.status || "")) ||
        ["feedback_requested", "completed"].includes(String(linkedMatch.meetingStatus || ""));
    }
  }
  if (isReady && !hasMatchingEligibleProfilePhotos(currentApplication || {})) {
    throw new Error(`다음 매칭을 준비하려면 프로필 사진이 최소 ${TWOWEEKS_MIN_PROFILE_PHOTOS}장 필요합니다. 기존 승인 1~2장 회원은 예외입니다.`);
  }
  const lastMutualContactMatchId = String(currentApplication?.lastMutualContactMatchId || "");
  const lastClosedContactMatchId = String(currentApplication?.lastClosedContactMatchId || "");
  const contactWasOpen =
    isReady &&
    (String(currentApplication?.contactOpenStatus || "") === "mutual_open" ||
      String(currentApplication?.nextRoundStatus || "") === "contact_connected");
  const contactMatchId =
    lastMutualContactMatchId ||
    lastClosedContactMatchId ||
    (contactWasOpen ? currentApplication?.lastCompletedMatchId || matchId : "");
  const hadMutualConnection = isReady && Boolean(contactMatchId);

  const applicationPatch = isReady
    ? {
        matchingStatus: "not_started",
        currentProposal: deleteField(),
        schedule: deleteField(),
        scheduleStatus: "not_started",
        meetingStatus: "not_started",
        photoRevealStatus: "hidden",
        nextRoundStatus: "ready",
        matchingAvailability: "active",
        matchingPauseReason: deleteField(),
        ...(hadMutualConnection ? { lastMutualContactMatchId: contactMatchId } : {}),
        ...(contactWasOpen
          ? {
              contactOpenStatus: "hidden",
              lastClosedContactMatchId: contactMatchId || matchId || "",
              contactClosedAt: serverTimestamp(),
              contactClosedAtClient: nowClient,
            }
          : {}),
        ...(verifiedMeetingCompleted && matchId ? {
          lastCompletedMatchId: matchId,
          lastCompletedAt: serverTimestamp(),
          lastCompletedAtClient: nowClient,
        } : {}),
        updatedAt: serverTimestamp(),
      }
    : {
        matchingStatus: "paused",
        currentProposal: deleteField(),
        schedule: deleteField(),
        scheduleStatus: "paused",
        meetingStatus: "paused",
        photoRevealStatus: "hidden",
        nextRoundStatus: "user_paused",
        matchingAvailability: "paused",
        matchingPauseReason: "admin_override",
        pausedAt: serverTimestamp(),
        pausedAtClient: nowClient,
        updatedAt: serverTimestamp(),
      };

  await updateDoc(doc(db, "twoweeksApplications", applicationId), applicationPatch);

  if (matchId) {
    await setDoc(
      doc(db, "twoweeksMatches", matchId),
      {
        nextRoundRequests: {
          [applicationId]: {
            applicationId,
            matchId,
            status: isReady ? "queued" : "user_paused",
            processedByUid: adminUid,
            processedAt: serverTimestamp(),
            processedAtClient: nowClient,
          },
        },
        ...(hadMutualConnection && contactMatchId === matchId
          ? {
              connectionOutcome: {
                status: "mutual_connected",
                mutualContactConsent: true,
                determinedAt: serverTimestamp(),
                determinedAtClient: nowClient,
                source: "admin_next_round_backfill",
              },
            }
          : {}),
        ...(contactWasOpen && contactMatchId === matchId
          ? {
              contactVisibilityByApplicationId: {
                [applicationId]: {
                  status: "hidden",
                  reason: "admin_ready_next_matching",
                  closedAt: serverTimestamp(),
                  closedAtClient: nowClient,
                },
              },
            }
          : {}),
        nextRoundProcessedAt: serverTimestamp(),
        nextRoundProcessedAtClient: nowClient,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  if (hadMutualConnection && contactMatchId !== matchId) {
    await setDoc(
      doc(db, "twoweeksMatches", contactMatchId),
      {
        connectionOutcome: {
          status: "mutual_connected",
          mutualContactConsent: true,
          determinedAt: serverTimestamp(),
          determinedAtClient: nowClient,
          source: "admin_next_round_backfill",
        },
        ...(contactWasOpen
          ? {
              contactVisibilityByApplicationId: {
                [applicationId]: {
                  status: "hidden",
                  reason: "admin_ready_next_matching",
                  closedAt: serverTimestamp(),
                  closedAtClient: nowClient,
                },
              },
            }
          : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  return {
    applicationId,
    matchId,
    status: isReady ? "queued" : "paused",
  };
}

async function getApplicationById(applicationId) {
  if (!applicationId) return null;

  const snap = await getDoc(doc(db, "twoweeksApplications", applicationId));
  if (!snap.exists()) return null;

  return {
    id: snap.id,
    ...snap.data(),
  };
}

function formatMeetingLine(finalMeeting = {}) {
  const dateLabel = finalMeeting.dateLabel || finalMeeting.displayLabel || "";
  const timeLabel = finalMeeting.timeLabel || "";
  const area = finalMeeting.area || "";
  return [dateLabel, timeLabel, area].filter(Boolean).join(" · ") || "-";
}

function buildFinalMeetingMessage(application = {}, finalMeeting = {}) {
  const basic = getBasic(application);
  const name = basic.name || basic.nickname || "신청자";
  const dashboardUrl = getDashboardUrl(application);

  return [
    "[투윅스] 만남 확정 안내",
    "",
    `일정: ${formatMeetingLine(finalMeeting)}`,
    finalMeeting.placeName ? `장소: ${finalMeeting.placeName}` : null,
    finalMeeting.address ? `주소: ${finalMeeting.address}` : null,
    finalMeeting.mapUrl ? `지도: ${finalMeeting.mapUrl}` : null,
    "",
    "사진과 자세한 안내는 신청현황에서 확인해주세요.",
    "",
    "신청현황:",
    dashboardUrl,
  ]
    .filter((line) => line !== null)
    .join(String.fromCharCode(10));
}


function buildScheduleReminderMessage(application = {}, match = {}) {
  const dashboardUrl = getDashboardUrl(application);
  const schedule = match?.schedule || {};
  const status = match?.scheduleStatus || schedule.status || "";
  const dueAt = getScheduleStageDueAtClient(schedule, status);
  const dueMs = Date.parse(dueAt);
  const byWhen = Number.isFinite(dueMs) ? new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(dueMs) + "까지 선택해주세요." : "신청현황에 표시된 기한까지 선택해주세요.";

  const actionLine =
    status === "waiting_counterpart" || status === "needs_final_choice"
      ? "상대가 제안한 일시와 장소 중에서 각각 1개를 선택해주세요."
      : "일정 조율에서 일시와 장소를 각각 3개 선택해주세요.";

  return [
    "[투윅스] 일정 선택 안내",
    "",
    actionLine,
    byWhen,
    "",
    "신청현황:",
    dashboardUrl,
  ].join(String.fromCharCode(10));
}

async function sendScheduleReminderToApplication(application = {}, match = {}) {
  const phone = getApplicationPhone(application);

  if (!phone) {
    return {
      applicationId: application?.id || "",
      status: "skipped",
      reason: "NO_PHONE",
    };
  }

  try {
    await sendLms(phone, buildScheduleReminderMessage(application, match), "투윅스 일정 선택 안내", {
      forceLms: true,
    });

    return {
      applicationId: application.id,
      status: "sent",
      phoneLast4: phone.slice(-4),
      sentAtClient: new Date().toISOString(),
    };
  } catch (error) {
    console.error("[TwoWeeksAdmin] schedule reminder sms failed:", error);

    return {
      applicationId: application.id,
      status: "failed",
      phoneLast4: phone.slice(-4),
      reason: "SMS_SEND_FAILED",
      failedAtClient: new Date().toISOString(),
    };
  }
}

export async function sendScheduleReminderSms({ match, adminUid = "" }) {
  if (!match?.id) throw new Error("리마인드할 매칭 정보가 없습니다.");

  const matchRef = doc(db, "twoweeksMatches", match.id);
  const snapshot = await getDoc(matchRef);
  if (!snapshot.exists()) throw new Error("리마인드할 매칭 정보를 찾을 수 없습니다.");

  const current = { ...snapshot.data(), id: snapshot.id };
  const targetIds = getScheduleReminderTargetIds(current);
  if (!targetIds.length) {
    throw new Error("입금 확인이 끝나고 일정 선택이 진행 중인 회원에게만 안내할 수 있습니다.");
  }

  const applications = await Promise.all(targetIds.map(getApplicationById));
  const recipients = applications.filter((application) =>
    application?.currentProposal?.matchId === current.id && isActiveApplication(application));
  if (!recipients.length) throw new Error("현재 일정에 참여 중인 회원을 찾을 수 없습니다.");
  const results = await Promise.all(recipients.map((application) => sendScheduleReminderToApplication(application, current)));

  await updateDoc(matchRef, {
    "schedule.lastReminderAt": serverTimestamp(),
    "schedule.lastReminderAtClient": new Date().toISOString(),
    "schedule.lastReminderByUid": adminUid,
    "schedule.reminderCount": increment(1),
    "schedule.lastReminderResults": results,
    updatedAt: serverTimestamp(),
  });

  return results;
}

async function sendFinalMeetingSms(application = {}, finalMeeting = {}) {
  const phone = getApplicationPhone(application);

  if (!phone) {
    return {
      status: "skipped",
      reason: "NO_PHONE",
    };
  }

  try {
    await sendLms(phone, buildFinalMeetingMessage(application, finalMeeting), "투윅스 만남 확정", {
      forceLms: true,
    });

    return {
      status: "sent",
      phoneLast4: phone.slice(-4),
      sentAtClient: new Date().toISOString(),
    };
  } catch (error) {
    console.error("[TwoWeeksAdmin] final meeting sms failed:", error);

    return {
      status: "failed",
      phoneLast4: phone.slice(-4),
      reason: "SMS_SEND_FAILED",
      failedAtClient: new Date().toISOString(),
    };
  }
}

export async function confirmMeetingSchedule({ match, place = {}, adminUid = "" }) {
  if (!match?.id) throw new Error("확정할 매칭 정보가 없습니다.");

  const confirm = httpsCallable(getFunctions(undefined, "asia-northeast3"), "submitTwoWeeksSchedule");
  const result = await confirm({ mode: "admin_confirm", matchId: match.id, place });
  if (!result?.data?.ok) throw new Error("일정 확정 결과를 확인하지 못했습니다.");
  if (result.data.awaitingDeposit) {
    return { matchId:match.id, awaitingDeposit:true, paymentGate:result.data.paymentGate, smsResults:{} };
  }
  const { finalMeeting } = result.data;
  const male = await getApplicationById(match.maleApplicationId);
  const female = await getApplicationById(match.femaleApplicationId);
  const matchRef = doc(db, "twoweeksMatches", match.id);

  const smsResults = {
    male: male ? await sendFinalMeetingSms(male, finalMeeting) : { status: "skipped", reason: "NO_MALE_APPLICATION" },
    female: female ? await sendFinalMeetingSms(female, finalMeeting) : { status: "skipped", reason: "NO_FEMALE_APPLICATION" },
  };

  await setDoc(
    matchRef,
    {
      finalMeetingSms: smsResults,
      finalMeetingSmsUpdatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  return {
    matchId: match.id,
    finalMeeting,
    smsResults,
  };
}

function getCounterpartIdFromMatch(match = {}, applicationId = "") {
  if (!applicationId) return "";
  if (applicationId === match.maleApplicationId) return match.femaleApplicationId || "";
  if (applicationId === match.femaleApplicationId) return match.maleApplicationId || "";
  return "";
}

export async function resolveNoShowReview({
  match = {},
  reporterApplicationId = "",
  accusedApplicationId = "",
  status = "evidence_requested",
  memo = "",
  adminUid = "",
  requireDepositAfterNoShow = false,
}) {
  if (!match?.id) throw new Error("검토할 만남 정보가 없습니다.");
  if (!reporterApplicationId) throw new Error("신고자 정보를 확인할 수 없습니다.");
  // This legacy client workflow immediately deducts a fixed male-only deposit.
  // Never apply it to a new billed match with female deposits or manual review.
  // Check BEFORE writing noShowReview; otherwise a rejected attempt changes DB.
  if (match.pricingPolicySnapshot?.version === "twoweeks_billing_2026_11_v1") {
    throw new Error("신규 요금정책 매칭의 노쇼 금전 심사는 별도 관리자 검토가 필요합니다. 기존 노쇼 확정 기능으로 처리할 수 없습니다.");
  }

  const cleanStatus = String(status || "evidence_requested");
  const finalAccusedId =
    accusedApplicationId ||
    (cleanStatus === "self_no_show_confirmed" ? reporterApplicationId : getCounterpartIdFromMatch(match, reporterApplicationId));
  const nowClient = new Date().toISOString();
  const reviewPayload = {
    reporterApplicationId,
    accusedApplicationId: finalAccusedId || "",
    status: cleanStatus,
    memo: String(memo || "").trim().slice(0, 500),
    reviewedByUid: adminUid,
    reviewedAt: serverTimestamp(),
    reviewedAtClient: nowClient,
  };

  await setDoc(
    doc(db, "twoweeksMatches", match.id),
    {
      noShowReview: {
        [reporterApplicationId]: reviewPayload,
      },
      noShowReviewStatus: cleanStatus,
      feedbackStatus: cleanStatus === "evidence_requested" ? "issue_reported" : "reviewed",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  const clearToReadyPatch = {
    matchingStatus: "not_started",
    currentProposal: deleteField(),
    schedule: deleteField(),
    scheduleStatus: "not_started",
    meetingStatus: "not_started",
    photoRevealStatus: "hidden",
    nextRoundStatus: "ready",
    matchingAvailability: "active",
    matchingPauseReason: deleteField(),
    lastCompletedMatchId: match.id,
    updatedAt: serverTimestamp(),
  };

  const moveToNextMatchingOrTopUp = async (applicationId, extraReadyPatch = {}) => {
    if (!applicationId) return;
    const applicationRef = doc(db, "twoweeksApplications", applicationId);
    const applicationSnap = await getDoc(applicationRef).catch(() => null);
    if (!applicationSnap?.exists()) return;
    const application = { id: applicationSnap.id, ...applicationSnap.data() };
    const deposit = application.deposit || {};
    // 최초 선입금은 불필요합니다. 재소개는 허용하고 상호 수락 후 일정조율 전 보증금을 확인합니다.
    const eligible = isMatchingDepositEligible(deposit);

    if (eligible && hasMatchingEligibleProfilePhotos(application)) {
      await updateDoc(applicationRef, { ...clearToReadyPatch, ...extraReadyPatch }).catch(() => {});
      return;
    }

    if (eligible) {
      await updateDoc(applicationRef, {
        ...clearToReadyPatch,
        ...extraReadyPatch,
        matchingStatus: "not_ready",
        nextRoundStatus: "not_ready",
        matchingAvailability: "paused",
        matchingPauseReason: "profile_photos_required",
      }).catch(() => {});
      return;
    }

    await updateDoc(applicationRef, {
      matchingStatus: "paused",
      currentProposal: deleteField(),
      schedule: deleteField(),
      scheduleStatus: "not_started",
      meetingStatus: "not_started",
      photoRevealStatus: "hidden",
      nextRoundStatus: "top_up_required",
      matchingAvailability: "paused",
      matchingPauseReason: "top_up_required",
      lastCompletedMatchId: match.id,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  };

  if (cleanStatus === "no_show_confirmed" || cleanStatus === "self_no_show_confirmed") {
    if (finalAccusedId) {
      const accusedRef = doc(db, "twoweeksApplications", finalAccusedId);
      const accusedSnap = await getDoc(accusedRef).catch(() => null);
      const accusedApplication = accusedSnap?.exists()
        ? { id: accusedSnap.id, ...accusedSnap.data() }
        : { id: finalAccusedId };
      const currentDeposit = accusedApplication.deposit || {};
      const depositWaived = accusedApplication.basic?.gender === "female" || isDepositWaived(currentDeposit);
      const alreadyDeductedForMatch =
        currentDeposit.noShowMatchId === match.id &&
        ["deducted_top_up_required", "top_up_completed"].includes(currentDeposit.noShowResolution);
      const requiredBalance = depositWaived ? 0 : Math.min(20000, getDepositRequiredBalance(currentDeposit));
      const currentBalance = getDepositBalance(currentDeposit);
      const deductionAmount = Math.min(
        currentBalance,
        getDepositDeductionPolicy(currentDeposit).noShow.amount
      );
      const nextBalance = Math.max(0, currentBalance - deductionAmount);
      const topUpRequiredAmount = Math.max(0, requiredBalance - nextBalance);
      const totalDeducted = Number(currentDeposit.totalDeducted || 0) + deductionAmount;
      const history = makeDepositHistoryEntry({
        type: "deduction",
        amount: deductionAmount,
        balanceAfter: nextBalance,
        reason: "no_show_confirmed",
        matchId: match.id,
        adminUid,
        note: "관리자 노쇼 확정에 따른 만남 보증금 차감(최대 20,000원)",
      });

      if (!alreadyDeductedForMatch && !depositWaived) {
        const noShowCountAfter = Number(accusedApplication.sanctionSummary?.noShowCount || 0) + 1;
        const restricted = noShowCountAfter >= 2;
        await updateDoc(accusedRef, {
        matchingStatus: restricted ? "paused" : "not_started",
        nextRoundStatus: restricted ? "sanction_restricted" : "ready",
        matchingAvailability: restricted ? "paused" : "active",
        matchingPauseReason: restricted ? "sanction_restricted" : deleteField(),
        currentProposal: deleteField(),
        schedule: deleteField(),
        scheduleStatus: "not_started",
        meetingStatus: "not_started",
        photoRevealStatus: "hidden",
        "deposit.status": "topup_required",
        "deposit.balance": nextBalance,
        "deposit.requiredBalance": requiredBalance,
        "deposit.topUpRequiredAmount": topUpRequiredAmount,
        "deposit.totalDeducted": totalDeducted,
        "deposit.participationEligible": false,
        "deposit.noShowResolution": "deducted_top_up_required",
        "deposit.noShowMatchId": match.id,
        "deposit.lastDeductionAmount": deductionAmount,
        "deposit.lastDeductionReason": "no_show_confirmed",
        "deposit.lastDeductedAt": serverTimestamp(),
        "deposit.lastDeductedAtClient": nowClient,
        "deposit.lastDeductedByUid": adminUid,
        "deposit.history": arrayUnion(history),
        "penaltyStats.noShowCount": increment(1),
        "penaltyStats.totalIssueCount": increment(1),
        "penaltyStats.lastPenaltyReason": cleanStatus,
        "penaltyStats.lastPenaltyAt": serverTimestamp(),
        "penaltyStats.lastPenaltyAtClient": nowClient,
        "penaltyStats.reviewStatus": "top_up_required",
        updatedAt: serverTimestamp(),
        });

        const sms = await sendDepositMessage(
          accusedApplication,
          buildNoShowDepositDeductionMessage(accusedApplication, deductionAmount, topUpRequiredAmount),
          "투윅스 노쇼 만남 보증금 차감"
        );

        await updateDoc(accusedRef, {
          "deposit.noShowDeductionSms": sms,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      if (depositWaived) {
        const noShowCountAfter = Number(accusedApplication.sanctionSummary?.noShowCount || 0) + 1;
        const restrictAfterNoShow = noShowCountAfter >= 2;
        await updateDoc(accusedRef, {
          matchingStatus: restrictAfterNoShow ? "paused" : "not_started",
          nextRoundStatus: restrictAfterNoShow ? "sanction_restricted" : "ready",
          matchingAvailability: restrictAfterNoShow ? "paused" : "active",
          matchingPauseReason: restrictAfterNoShow ? "sanction_restricted" : deleteField(),
          currentProposal: deleteField(),
          schedule: deleteField(),
          scheduleStatus: "not_started",
          meetingStatus: "not_started",
          photoRevealStatus: "hidden",
          "deposit.policy": "waived",
          "deposit.status": "waived",
          "deposit.waived": true,
          "deposit.participationEligible": true,
          "penaltyStats.lastPenaltyReason": cleanStatus,
          "penaltyStats.lastPenaltyAt": serverTimestamp(),
          "penaltyStats.lastPenaltyAtClient": nowClient,
          updatedAt: serverTimestamp(),
        });
      }

      await manageMemberSanction({
        applicationId: finalAccusedId,
        action: "record_no_show",
        matchId: match.id,
        memo,
        eventKey: `no_show_${match.id}`,
      });

      if (depositWaived && accusedApplication.basic?.gender !== "female" && requireDepositAfterNoShow) {
        await manageMemberSanction({
          applicationId: finalAccusedId,
          action: "require_deposit",
          matchId: match.id,
          memo: memo || "노쇼 확정 후 예치금 필수 전환",
          eventKey: `require_deposit_${match.id}`,
        });
      }
    }

    const innocentApplicationId = getCounterpartIdFromMatch(match, finalAccusedId);
    if (innocentApplicationId) {
      await moveToNextMatchingOrTopUp(innocentApplicationId, {
        nextRoundStatus: "priority_review",
        "penaltyStats.lastNoPenaltyReason": "counterpart_no_show_confirmed",
        "penaltyStats.lastNoPenaltyAtClient": nowClient,
      });
    }
  }

  if (cleanStatus === "no_show_dismissed" || cleanStatus === "no_penalty_rematch") {
    const participantIds = [match.maleApplicationId, match.femaleApplicationId].filter(Boolean);
    await Promise.all(participantIds.map((applicationId) => moveToNextMatchingOrTopUp(applicationId)));
  }

  return reviewPayload;
}

export async function createDummyApplications({ count = 5, existingCount = 0, adminUid = "" }) {
  const writes = [];

  for (let i = 0; i < count; i += 1) {
    writes.push(addDoc(collection(db, "twoweeksApplications"), makeDummyApplication(existingCount + i + 1, adminUid)));
  }

  await Promise.all(writes);
}

export async function deleteDummyApplications(applications = []) {
  const dummyApplications = applications.filter((item) => item?.isDummy === true || item?.source === "twoweeks_admin_dummy");

  await Promise.all(
    dummyApplications.map((item) => deleteDoc(doc(db, "twoweeksApplications", item.id)))
  );

  return dummyApplications.length;
}


export async function completeDepositRefund(application) {
  if (!application?.id) throw new Error("신청 정보를 확인할 수 없습니다.");

  try {
    const functions = getFunctions(undefined, "asia-northeast3");
    const callable = httpsCallable(functions, "completeTwoWeeksDepositRefund");
    const result = await callable({ applicationId: application.id });
    return result?.data || { ok: true };
  } catch (error) {
    console.error("[TwoWeeksAdmin] deposit refund complete callable failed:", error);
    throw new Error(error?.message?.replace(/^FirebaseError:\s*/i, "") || "예치금 반환 완료 처리 중 오류가 발생했습니다.");
  }
}


export function subscribeTwoWeeksMarketingStories({ onReviews, onStories }) {
  const unsubReviews = onSnapshot(
    collection(db, "twoweeksReviews"),
    (snapshot) => onReviews?.(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
    (error) => { console.error("[TwoWeeksAdmin] review subscription error:", error); onReviews?.([]); }
  );
  const unsubStories = onSnapshot(
    collection(db, "twoweeksSuccessStories"),
    (snapshot) => onStories?.(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
    (error) => { console.error("[TwoWeeksAdmin] success story subscription error:", error); onStories?.([]); }
  );
  return () => { unsubReviews(); unsubStories(); };
}

export async function moderateTwoWeeksMarketingContent({ type, contentId, action, publicContent = "" }) {
  const functions = getFunctions(undefined, "asia-northeast3");
  const callable = httpsCallable(functions, "moderateTwoWeeksMarketingContent");
  const result = await callable({ type, contentId, action, publicContent });
  return result?.data || { ok: true };
}

// 서버가 테스트 번호 4개 및 testMode/TEST_OTP를 검증한다. 대상 UID를 브라우저에서 지정하지 않는다.
export async function resetDedicatedTwoWeeksTestData({ mode = "matching", execute = false, phone = "all" } = {}) {
  const callable = httpsCallable(getFunctions(undefined, "asia-northeast3"), "resetTwoWeeksTestData");
  const result = await callable({ mode, execute, phone });
  return result?.data || {};
}
