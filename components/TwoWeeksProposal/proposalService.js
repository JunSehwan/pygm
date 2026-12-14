import { isVerifiedPreview, recoverCurrentProfile } from "./currentProfileRecovery.mjs";
import { prepareRegistrationImage } from "../TwoWeeksRegister/registrationUploadPolicy.mjs";
import { signInAnonymously, signInWithCustomToken } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { getFunctions, httpsCallable } from "firebase/functions";
import { auth, db, storage, sendLms } from "firebaseConfig";
import { TWOWEEKS_ROUND_ID } from "./constants";
import { getTwoWeeksQaServices, signInTwoWeeksQa } from "lib/twoWeeksQaSession";
import { isReservedTwoWeeksTestPhone } from "../TwoWeeksShared/testAuth";
import { TWOWEEKS_MAX_PROFILE_PHOTOS } from "../TwoWeeksShared/profilePhotoPolicy";
import {
  getApplicationTimeValue,
  isApplicationProfileEditable,
  normalizePhone,
  normalizeTimeSlotLabels,
} from "./helpers";
import { normalizeTwoWeeksDeclineReason } from "../TwoWeeksShared/declineReasons";
import { summaryPastMatch } from "./introJourneyState";

async function ensureAuth() {
  try {
    if (typeof auth.authStateReady === "function") {
      await auth.authStateReady();
    }
  } catch {
    // Firebase Auth 초기 상태 확인 실패 시 아래 fallback을 사용한다.
  }

  if (auth.currentUser) return auth.currentUser;

  try {
    const credential = await signInAnonymously(auth);
    return credential.user;
  } catch (error) {
    console.warn("[TwoWeeksProposal] anonymous auth unavailable:", error?.code || error?.message || error);
    return null;
  }
}

function isPermissionLikeError(error) {
  return (
    error?.code === "auth/admin-restricted-operation" ||
    error?.code === "permission-denied" ||
    error?.code === "firestore/permission-denied" ||
    String(error?.message || "").includes("Missing or insufficient permissions")
  );
}

function toConsumerError(error, fallback = "잠시 후 다시 시도해주세요.") {
  if (isPermissionLikeError(error)) return new Error(fallback);
  return error instanceof Error ? error : new Error(fallback);
}

function mapDoc(snap) {
  return {
    ...snap.data(),
    id: snap.id,
  };
}

export async function loadActiveCafeCandidates() {
  try {
    const qa = getTwoWeeksQaServices();
    if (typeof qa.auth.authStateReady === "function") await qa.auth.authStateReady();
    const cafeDb = qa.auth.currentUser?.uid?.startsWith("twqa_") ? qa.db : db;
    const snap = await getDocs(
      query(collection(cafeDb, "twoweeksCafeCandidates"), where("status", "==", "active"))
    );

    return snap.docs
      .map(mapDoc)
      .filter((item) => item?.name && item?.area)
      .sort((a, b) => {
        const areaCompare = String(a.area || "").localeCompare(String(b.area || ""), "ko");
        if (areaCompare) return areaCompare;

        const sortCompare = Number(a.sortOrder || 999) - Number(b.sortOrder || 999);
        if (sortCompare) return sortCompare;

        return String(a.name || "").localeCompare(String(b.name || ""), "ko");
      });
  } catch (error) {
    console.warn("[TwoWeeksProposal] cafe candidates load skipped:", error?.code || error?.message || error);
    return [];
  }
}

function getTimeMs(value) {
  if (!value) return 0;
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.toDate === "function") return value.toDate().getTime();
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function getSeoulDateKey(value) {
  const ms = getTimeMs(value);
  if (!ms) return "";

  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "";
  }
}

function getConfirmedMeetingStart(matchData = {}) {
  return (
    matchData?.finalMeeting?.startAtClient ||
    matchData?.finalMeeting?.finalTimeChoice?.startAtClient ||
    matchData?.finalMeeting?.timeChoice?.startAtClient ||
    matchData?.schedule?.finalMeeting?.startAtClient ||
    matchData?.schedule?.finalTimeChoice?.startAtClient ||
    matchData?.schedule?.finalChoice?.timeChoice?.startAtClient ||
    ""
  );
}

function assertMeetingDay(matchData = {}) {
  const meetingStart = getConfirmedMeetingStart(matchData);
  const meetingDayKey = getSeoulDateKey(meetingStart);
  const todayKey = getSeoulDateKey(Date.now());

  if (!meetingDayKey) {
    throw new Error("확정된 만남 일시를 확인할 수 없습니다.");
  }

  if (!todayKey || meetingDayKey !== todayKey) {
    throw new Error("현장사진과 도착 확인은 약속 당일에만 사용할 수 있습니다.");
  }
}

function getSiteOrigin() {
  // 브라우저에서 실행될 때는 현재 origin을 최우선으로 사용한다.
  // localhost/preview에서 운영 도메인으로 튀는 문제를 방지한다.
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }

  const configuredOrigin =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_SERVICE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "";

  if (configuredOrigin) return configuredOrigin.replace(/\/$/, "");

  return "https://charmingsoup.com";
}

function getDashboardUrl(application = {}) {
  if (application?.dashboardAccess?.url) return application.dashboardAccess.url;

  if (application?.dashboardAccess?.path) {
    return `${getSiteOrigin()}${application.dashboardAccess.path}`;
  }

  return `${getSiteOrigin()}/2weeks/proposal/dashboard`;
}

function getApplicationPhone(application = {}) {
  return normalizePhone(
    application?.basic?.phoneNormalized ||
    application?.basic?.phone ||
    application?.phoneIdentityVerification?.phone ||
    application?.phone
  );
}

function buildEventMessage(application = {}, title = "", lines = []) {
  const basic = application?.basic || {};
  const name = basic.name || basic.nickname || "신청자";
  const dashboardUrl = getDashboardUrl(application);

  return [
    `[투윅스] ${title}`,
    "",
    ...lines,
    "",
    "신청현황 확인:",
    dashboardUrl,
  ]
    .filter((line) => line !== null && line !== undefined && line !== "")
    .join(String.fromCharCode(10));
}

async function sendEventSms(application = {}, title = "", lines = []) {
  const phone = getApplicationPhone(application);

  if (!phone) {
    return { status: "skipped", reason: "NO_PHONE" };
  }
  if (application.testMode === true || isReservedTwoWeeksTestPhone(phone)) {
    return { status: "skipped", reason: "TEST_ACCOUNT" };
  }

  try {
    await sendLms(phone, buildEventMessage(application, title, lines), title, {
      forceLms: true,
    });

    return {
      status: "sent",
      phone,
      sentAtClient: new Date().toISOString(),
    };
  } catch (error) {
    console.error("[TwoWeeksProposal] event sms failed:", error);

    return {
      status: "failed",
      phone,
      errorMessage: error?.message || String(error),
      failedAtClient: new Date().toISOString(),
    };
  }
}

async function notifyMutualAcceptedSchedule({ matchId = "", viewerApplicationId = "", viewerApplication = {} } = {}) {
  if (!matchId || !viewerApplicationId) {
    return { status: "skipped", reason: "MISSING_MATCH" };
  }

  try {
    const functions = await getFeedbackViewerFunctions(viewerApplication);
    const callable = httpsCallable(functions, "notifyTwoWeeksMutualAccepted");
    const result = await callable({ matchId, viewerApplicationId });

    return result?.data || { status: "sent" };
  } catch (error) {
    console.error("[TwoWeeksProposal] mutual accepted notification failed:", error);
    return {
      status: "failed",
      errorMessage: error?.message || String(error),
    };
  }
}

async function notifyProposalDeclined({ matchId = "", declinedByApplicationId = "", declineReason = null, viewerApplication = {} } = {}) {
  if (!matchId || !declinedByApplicationId || !declineReason?.code) {
    return { status: "skipped", reason: "MISSING_MATCH" };
  }

  try {
    const functions = await getFeedbackViewerFunctions(viewerApplication);
    const callable = httpsCallable(functions, "notifyTwoWeeksProposalDeclined");
    const result = await callable({ matchId, declinedByApplicationId, declineReason });

    return result?.data || { status: "sent" };
  } catch (error) {
    console.error("[TwoWeeksProposal] decline notification failed:", error);
    return {
      status: "failed",
      errorMessage: error?.message || String(error),
    };
  }
}


// A signed QA member has a separate Firebase app so that its Firestore reads
// never depend on the CharmingSoup administrator's shared/default auth state.
function getDashboardViewerDb(viewerApplication = {}) {
  const expectedUid = String(viewerApplication?.uid || "");
  // Never fall back to the operator's shared Firestore for an isolated QA
  // application, even if its member session expired meanwhile.
  if (expectedUid.startsWith("twqa_")) return getTwoWeeksQaServices().db;
  return db;
}

async function getResponseDoc(viewerApplicationId, candidateApplicationId, matchId = "", viewerDb = db) {
  if (!viewerApplicationId || !candidateApplicationId) return null;

  try {
    const responseSnap = await getDoc(doc(viewerDb, "twoweeksProposalResponses", `${viewerApplicationId}_${candidateApplicationId}`));
    if (!responseSnap.exists()) return null;
    const data = responseSnap.data() || {};
    // 동일한 신청자 조합의 오래된 응답은 새 매칭에 재사용하지 않습니다.
    if (!matchId || data.matchId !== matchId) return null;
    return { ...data, id: responseSnap.id };
  } catch (error) {
    console.warn("[TwoWeeksProposal] response read failed:", error?.code || error?.message || error);
    return null;
  }
}

async function getMatchDoc(matchId, viewerDb = db) {
  if (!matchId) return null;

  try {
    const matchSnap = await getDoc(doc(viewerDb, "twoweeksMatches", matchId));
    if (!matchSnap.exists()) return null;
    return mapDoc(matchSnap);
  } catch (error) {
    console.warn("[TwoWeeksProposal] match read failed:", error?.code || error?.message || error);
    return null;
  }
}

function getMatchActivityTime(match = {}) {
  return Math.max(
    getTimeValue(match.updatedAt),
    getTimeValue(match.updatedAtClient),
    getTimeValue(match.finalSelectedAt),
    getTimeValue(match.finalSelectedAtClient),
    getTimeValue(match.mutualAcceptedAt),
    getTimeValue(match.mutualAcceptedAtClient),
    getTimeValue(match.createdAt),
    getTimeValue(match.createdAtClient)
  );
}

function getMatchStatusRank(match = {}) {
  const status = String(match?.status || "");
  const scheduleStatus = String(match?.scheduleStatus || match?.schedule?.status || "");
  const photoRevealStatus = String(match?.photoRevealStatus || "");

  // 종료된 만남에는 finalMeeting과 공개 상태가 그대로 남는다.
  // 종료 상태를 먼저 판정하지 않으면 과거 완료 건이 현재 확정 건과 같은
  // 최우선 순위(7000)로 다시 선택될 수 있다.
  if (status === "completed") {
    return 1000;
  }

  if (["declined", "failed", "expired", "cancelled", "canceled"].includes(status)) {
    return 0;
  }

  if (status === "confirmed" || scheduleStatus === "confirmed" || match?.finalMeeting || photoRevealStatus === "revealed") {
    return 7000;
  }

  if (status === "mutualAccepted" || ["waiting_counterpart", "needs_final_choice", "place_pending", "ready"].includes(scheduleStatus)) {
    return 6000;
  }

  if (status === "proposed" || match?.proposalStatus === "proposed") {
    return 5000;
  }

  return 1000;
}

function pickBestDashboardMatch(matches = []) {
  const rows = Array.isArray(matches) ? matches : [];

  return rows
    .filter((match) => match?.id && getMatchStatusRank(match) > 0)
    .sort((a, b) => {
      const rankDiff = getMatchStatusRank(b) - getMatchStatusRank(a);
      if (rankDiff) return rankDiff;
      return getMatchActivityTime(b) - getMatchActivityTime(a);
    })[0] || null;
}

function getCounterpartApplicationIdFromMatch(match = {}, viewerApplicationId = "") {
  if (!match || !viewerApplicationId) return "";

  if (match.maleApplicationId === viewerApplicationId) return match.femaleApplicationId || "";
  if (match.femaleApplicationId === viewerApplicationId) return match.maleApplicationId || "";

  return "";
}

function isSamePairMatch(match = {}, viewerApplicationId = "", candidateApplicationId = "") {
  if (!match?.id || !viewerApplicationId || !candidateApplicationId) return false;

  return (
    (match.maleApplicationId === viewerApplicationId && match.femaleApplicationId === candidateApplicationId) ||
    (match.femaleApplicationId === viewerApplicationId && match.maleApplicationId === candidateApplicationId)
  );
}

function isPhotoRevealedForMatch(match = {}) {
  const status = String(match?.status || "");
  const scheduleStatus = String(match?.scheduleStatus || match?.schedule?.status || "");
  const photoRevealStatus = String(match?.photoRevealStatus || "");

  return (
    status === "confirmed" ||
    scheduleStatus === "confirmed" ||
    photoRevealStatus === "revealed" ||
    Boolean(match?.finalMeeting || match?.schedule?.finalMeeting)
  );
}

function getProposalPhotoUrl(photo = {}) {
  return typeof photo === "string" ? photo : photo?.url || photo?.downloadURL || photo?.originalUrl || "";
}

function sanitizePhotoForProposalStage(photo = {}) {
  if (!photo) return null;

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

function sanitizeCandidateApplicationForViewer(candidate = {}, options = {}) {
  if (!candidate?.id) return null;

  const basic = candidate.basic || {};
  const identity = candidate.identity || {};
  const matchingPreferences = candidate.matchingPreferences || basic.matchingPreferences || {};
  const photoRevealed = options.photoRevealed === true;
  const organizationVisible = false;

  const mapPhoto = sanitizePhotoForProposalStage;

  return {
    id: candidate.id,
    publicExperience:candidate.publicExperience || null,
    roundId: candidate.roundId || "",
    roundLabel: candidate.roundLabel || "",
    status: candidate.status || "",
    reviewStatus: candidate.reviewStatus || "",
    matchingStatus: candidate.matchingStatus || "",
    photoRevealStatus: photoRevealed ? "revealed" : "hidden",
    basic: {
      gender: basic.gender || "",
      nickname: basic.nickname || "",
      birthYear: basic.birthYear || null,
      birthDate: basic.birthDate || "",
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
      schoolName: "",
      organizationName: "",
      representativePhoto: mapPhoto(identity.representativePhoto),
      additionalPhotos: Array.isArray(identity.additionalPhotos)
        ? identity.additionalPhotos.map(mapPhoto).filter(Boolean)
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
      organizationRedacted: !organizationVisible,
      sanitizedForDashboard: true,
      source: "matched_candidate_clear_v1",
      religionConsentVerified: candidate?.consents?.religionSensitive === true,
      profileDetailsVersion: "v2",
    },
  };
}

function buildCandidatePreviewForViewerFromMatch(match = {}, viewerApplicationId = "") {
  const preview = match?.candidatePreviews?.[viewerApplicationId] || match?.candidatePreviewByApplicationId?.[viewerApplicationId];

  if (!preview?.id) return null;
  if (preview.disclosure?.profilePrivacyVersion !== "private_org_v1") return null;
  // Archived snapshots lack verifiable separate-consent evidence.
  // Keep the match history intact but suppress unverified sensitive details.
  const clean = sanitizeCandidateApplicationForViewer({
    ...preview,
    consents: {religionSensitive: preview.disclosure?.religionConsentVerified === true},
  }, {photoRevealed: isPhotoRevealedForMatch(match)});
  clean.disclosure.proposalPhotosVisible = preview.disclosure?.proposalPhotosVisible === true;
  clean.disclosure.source = preview.disclosure?.source || "";
  if (clean.identity.representativePhoto) {
    clean.identity.representativePhoto.proposalVisible = preview.identity?.representativePhoto?.proposalVisible === true;
  }
  clean.disclosure.profilePrivacyVersion = "private_org_v1";
  return clean;
}

function hasClearProposalPhotos(candidate = {}) {
  const representativePhoto = candidate?.identity?.representativePhoto || null;
  if (!representativePhoto?.url) return false;

  return (
    representativePhoto?.proposalVisible === true ||
    candidate?.disclosure?.proposalPhotosVisible === true ||
    candidate?.disclosure?.source === "matched_candidate_clear_v1"
  );
}

// All member-scoped actions must use the same verified applicant session.
// QA users live in their own Firebase app; the default app can be an operator.
export async function getMemberServices(viewerApplication = {}) {
  const expectedUid = String(viewerApplication?.uid || "").trim();
  if (expectedUid.startsWith("twqa_")) {
    const qa = getTwoWeeksQaServices();
    if (typeof qa.auth.authStateReady === "function") await qa.auth.authStateReady();
    const phone = expectedUid.slice("twqa_".length);
    if (qa.auth.currentUser?.uid === expectedUid && isReservedTwoWeeksTestPhone(phone)) {
      const result = await qa.auth.currentUser.getIdTokenResult();
      if (result?.claims?.twoweeksQa === true && result?.claims?.twoweeksQaPhone === phone) {
        return { ...qa, user: qa.auth.currentUser };
      }
    }
    // Never fall back to the shared administrator Auth for a QA applicant.
    throw new Error("테스트 계정 인증이 만료되었습니다. 해당 번호로 신청현황을 다시 인증해주세요.");
  }
  const user = await ensureAuth();
  if (!user) throw new Error("신청현황 인증이 필요합니다. 다시 로그인해주세요.");
  return { auth, db, storage, functions: getFunctions(undefined, "asia-northeast3"), user };
}

// Keep the applicant's verified Firebase session for deposit reports (including isolated QA).
// Never use the default admin/Auth app on behalf of a test applicant.
export async function reportTwoWeeksMeetingDeposit({viewerApplication = {}, matchId = ""} = {}) {
  if (!viewerApplication?.id || !matchId) throw new Error("보증금 요청 정보를 확인해주세요.");
  const member = await getMemberServices(viewerApplication);
  const callable = httpsCallable(member.functions, "manageTwoWeeksMeetingDeposit");
  const result = await callable({action: "report_paid", matchId, applicationId: viewerApplication.id});
  return result.data || {};
}

async function getFeedbackViewerFunctions(viewerApplication = {}) {
  return (await getMemberServices(viewerApplication)).functions;
}

export async function loadFeedbackPartnerProfile({ viewerApplicationId = "", matchId = "", viewerApplication = {} } = {}) {
  if (!viewerApplicationId || !matchId) throw new Error("조회할 만남을 확인할 수 없습니다.");
  const functions = await getFeedbackViewerFunctions(viewerApplication);
  const callable = httpsCallable(functions, "getTwoWeeksMatchedCandidateProfile");
  const result = await callable({ viewerApplicationId, matchId });
  if (!result?.data?.candidate?.id) throw new Error("상대 프로필을 불러오지 못했습니다.");
  return result.data.candidate;
}

async function loadCurrentProfileFromServer(viewerApplication, matchId) {
  if (!viewerApplication?.id || !matchId) return null;
  try {
    const functions = await getFeedbackViewerFunctions(viewerApplication);
    const callable = httpsCallable(functions, "getTwoWeeksMatchedCandidateProfile");
    const result = await callable({ viewerApplicationId: viewerApplication.id, matchId });
    return result.data;
  } catch (error) {
    console.warn("[TwoWeeksProposal] matched profile unavailable:", error?.code || "unknown");
    return null;
  }
}

async function getMatchesForApplication(applicationId = "", viewerDb = db) {
  if (!applicationId) return [];

  const results = new Map();

  const run = async (fieldPath) => {
    try {
      const snap = await getDocs(
        query(collection(viewerDb, "twoweeksMatches"), where(fieldPath, "==", applicationId), where("privacyPolicyVersion", "==", "private_org_v1"))
      );

      snap.docs.forEach((item) => results.set(item.id, mapDoc(item)));
    } catch (error) {
      console.warn(`[TwoWeeksProposal] match lookup skipped: ${fieldPath}`, error?.code || error?.message || error);
    }
  };

  await run("maleApplicationId");
  await run("femaleApplicationId");

  return Array.from(results.values());
}

async function findBestMatchByPair(viewerApplicationId = "", candidateApplicationId = "", viewerDb = db) {
  const matches = await getMatchesForApplication(viewerApplicationId, viewerDb);
  return pickBestDashboardMatch(
    matches.filter((match) => isSamePairMatch(match, viewerApplicationId, candidateApplicationId))
  );
}

async function loadMatchCandidateFromMatch(viewerApplication = {}, match = {}, fetchedProfile = null, refreshProfile = false) {
  if (!viewerApplication?.id || !match?.id) return null;

  const candidateApplicationId = getCounterpartApplicationIdFromMatch(match, viewerApplication.id);
  if (!candidateApplicationId) return null;

  const viewerResponse = await getResponseDoc(viewerApplication.id, candidateApplicationId, match.id, getDashboardViewerDb(viewerApplication));
  // For independent decisions, nobody receives the other person's answer
  // until both respondents have finished (or the deadline ends the match).
  const decisionStillPrivate = match.proposalDecisionPolicy === "independent_until_both_or_deadline_v1" && match.status === "proposed";
  const counterpartResponse = decisionStillPrivate ? null :
    await getResponseDoc(candidateApplicationId, viewerApplication.id, match.id, getDashboardViewerDb(viewerApplication));
  const scheduleStatus = String(match?.scheduleStatus || match?.schedule?.status || "");
  const bothAccepted =
    (viewerResponse?.response === "accepted" && counterpartResponse?.response === "accepted") ||
    match?.status === "mutualAccepted" ||
    match?.status === "confirmed" ||
    scheduleStatus === "confirmed" ||
    Boolean(match?.finalMeeting);

  const photoRevealed = isPhotoRevealedForMatch(match);
  const cached = buildCandidatePreviewForViewerFromMatch(match, viewerApplication.id);
  let candidate = isVerifiedPreview(cached, candidateApplicationId) ? cached : null;
  let currentPairUnavailable = false;
  if (refreshProfile || !hasClearProposalPhotos(candidate)) {
    const result = fetchedProfile || await loadCurrentProfileFromServer(viewerApplication, match.id);
    if (isVerifiedPreview(result?.candidate, candidateApplicationId)) candidate = result.candidate;
    else if (refreshProfile) candidate = null;
    currentPairUnavailable = match.status === "proposed" && result?.profileMatchId === match.id && !result.proposalView;
  }

  return {
    candidate,
    score: {
      ...(match?.matchingCompatibility || { total: match?.scoreTotal || 0, complete: false, reasons: [] }),
      operatorNote: match?.operatorRecommendationNote || "",
    },
    source: currentPairUnavailable ? "current_profile_unavailable" : hasClearProposalPhotos(candidate) ? "match_clear_preview" : "match_preview_missing",
    matchId: match.id,
    match,
    schedule: match?.schedule || {},
    finalMeeting: match?.finalMeeting || match?.schedule?.finalMeeting || null,
    photoRevealStatus: photoRevealed ? "revealed" : match?.photoRevealStatus || "hidden",
    viewerResponse,
    counterpartResponse,
    bothAccepted,
  };
}

async function loadHistoricalMatchForDashboard(viewerApplication = {}, match = {}) {
  if (!viewerApplication?.id || !match?.id) return null;

  const candidateApplicationId = getCounterpartApplicationIdFromMatch(match, viewerApplication.id);
  if (!candidateApplicationId) return null;

  const [viewerResponse, counterpartResponse] = await Promise.all([
    getResponseDoc(viewerApplication.id, candidateApplicationId, match.id, getDashboardViewerDb(viewerApplication)),
    getResponseDoc(candidateApplicationId, viewerApplication.id, match.id, getDashboardViewerDb(viewerApplication)),
  ]);

  // 종료 이력은 결과 탭에 필요한 매칭/일정/응답만 반환한다.
  // 과거 후보 프로필을 현재 대상후보처럼 다시 브라우저에 적재하지 않는다.
  return {
    candidate: null,
    score: match?.matchingCompatibility || { total: match?.scoreTotal || 0, complete: false, reasons: [] },
    source: "match_history",
    matchId: match.id,
    match,
    schedule: match?.schedule || {},
    finalMeeting: match?.finalMeeting || match?.schedule?.finalMeeting || null,
    photoRevealStatus: "hidden",
    viewerResponse,
    counterpartResponse,
    bothAccepted: false,
  };
}

async function loadLatestMatchForApplication(viewerApplication = {}, allApplications = []) {
  if (!viewerApplication?.id) return null;

  const lastCompletedMatchId = String(viewerApplication?.lastCompletedMatchId || "").trim();
  if (lastCompletedMatchId) {
    const lastCompletedMatch = await getMatchDoc(lastCompletedMatchId, getDashboardViewerDb(viewerApplication));
    const historicalMatch = await loadHistoricalMatchForDashboard(viewerApplication, lastCompletedMatch);
    if (historicalMatch) return historicalMatch;
  }

  const matches = await getMatchesForApplication(viewerApplication.id, getDashboardViewerDb(viewerApplication));
  const match = pickBestDashboardMatch(matches);

  return loadHistoricalMatchForDashboard(viewerApplication, match);
}

function isDashboardAccessRevoked(application = {}) {
  return application?.dashboardAccess?.revoked === true || application?.access?.revoked === true;
}


function getTimeValue(value) {
  if (!value) return 0;
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function hasCurrentProposal(application = {}) {
  return Boolean(
    application?.currentProposal?.candidateApplicationId &&
    application?.currentProposal?.matchId
  );
}

function getCurrentProposalTime(application = {}) {
  const proposal = application?.currentProposal || {};

  return Math.max(
    getTimeValue(proposal.createdAtClient),
    getTimeValue(proposal.createdAt),
    getTimeValue(proposal.notificationUpdatedAt),
    getTimeValue(application.updatedAt),
    getApplicationTimeValue(application)
  );
}

function getDashboardApplicationRank(application = {}) {
  const status = String(application?.matchingStatus || "");
  const response = String(application?.currentProposal?.response || "");
  const proposalStatus = String(application?.currentProposal?.status || "");
  const scheduleStatus = String(application?.scheduleStatus || application?.schedule?.status || "");
  const photoRevealStatus = String(application?.photoRevealStatus || application?.currentProposal?.photoRevealStatus || "");

  const hasProposal = hasCurrentProposal(application);

  if (
    hasProposal &&
    (
      status === "confirmed" ||
      scheduleStatus === "confirmed" ||
      photoRevealStatus === "revealed" ||
      Boolean(application?.schedule?.finalMeeting)
    )
  ) {
    return 7000;
  }

  if (hasProposal && ["accepted", "mutualAccepted"].includes(status)) {
    return 6000;
  }

  if (hasProposal && ["waiting_counterpart", "needs_final_choice", "place_pending", "ready"].includes(scheduleStatus)) {
    return 5500;
  }

  if (hasProposal && ["proposed", "pending"].includes(response)) {
    return 5000;
  }

  if (hasProposal && status === "proposed") {
    return 4500;
  }

  if (hasProposal && proposalStatus === "proposed") {
    return 3500;
  }

  if (application?.reviewStatus === "approved" && application?.deposit?.status === "confirmed") {
    return 2000;
  }

  if (application?.reviewStatus === "approved") {
    return 1000;
  }

  return 0;
}


function pickDashboardApplication(applications = [], preferredApplicationId = "") {
  const rows = Array.isArray(applications) ? applications.filter((item) => item?.id) : [];

  if (!rows.length) return null;

  const preferred = preferredApplicationId
    ? rows.find((item) => item.id === preferredApplicationId)
    : null;

  if (preferred) return preferred;

  return [...rows].sort((a, b) => {
    const rankDiff = getDashboardApplicationRank(b) - getDashboardApplicationRank(a);
    if (rankDiff) return rankDiff;

    const proposalTimeDiff = getCurrentProposalTime(b) - getCurrentProposalTime(a);
    if (proposalTimeDiff) return proposalTimeDiff;

    return getApplicationTimeValue(b) - getApplicationTimeValue(a);
  })[0] || null;
}


async function loadCurrentProposalCandidate(viewerApplication = {}, refreshProfile = false) {
  const candidateApplicationId =
    viewerApplication?.currentProposal?.candidateApplicationId ||
    viewerApplication?.currentProposal?.candidateId ||
    viewerApplication?.proposal?.candidateApplicationId ||
    "";

  const currentProposalMatchId = viewerApplication?.currentProposal?.matchId || "";
  if (!candidateApplicationId && !currentProposalMatchId) return null;
  let match = await getMatchDoc(currentProposalMatchId, getDashboardViewerDb(viewerApplication));

  // Only search history when the application has no explicit match pointer.
  if (!currentProposalMatchId) {
    const pairMatch = await findBestMatchByPair(viewerApplication.id, candidateApplicationId, getDashboardViewerDb(viewerApplication));
    if (pairMatch) match = pairMatch;
  }

  if (isSamePairMatch(match, viewerApplication.id, candidateApplicationId) && (!currentProposalMatchId || match.id === currentProposalMatchId)) {
    const feedbackEnded = match.status === "completed" && (
      ["completed", "timeout_processed", "reviewed", "issue_reported"].includes(String(match.feedbackStatus || "")) ||
      String(viewerApplication?.lastFeedback?.matchId || "") === String(match.id)
    );
    if (feedbackEnded || getMatchStatusRank(match) === 0) return loadHistoricalMatchForDashboard(viewerApplication, match);
    return loadMatchCandidateFromMatch(viewerApplication, match, null, refreshProfile);
  }

  return recoverCurrentProfile(viewerApplication, currentProposalMatchId, candidateApplicationId, {
    loadProfile: loadCurrentProfileFromServer,
    loadMatch: loadMatchCandidateFromMatch,
  });
}
async function loadRoundAndBestMatch(viewerApplication, refreshProfile = false) {
  if (!viewerApplication?.id) {
    return {
      viewerApplication: null,
      allApplications: [],
      bestMatch: null,
    };
  }

  let freshViewerApplication = viewerApplication;

  try {
    const viewerSnap = await getDoc(doc(getDashboardViewerDb(viewerApplication), "twoweeksApplications", viewerApplication.id));
    if (viewerSnap.exists()) {
      freshViewerApplication = mapDoc(viewerSnap);
    }
  } catch (error) {
    console.warn("[TwoWeeksProposal] viewer refresh failed:", error?.code || error?.message || error);
  }

  // 보안상 고객 화면에서는 같은 회차의 전체 신청자 목록을 읽지 않는다.
  // 운영자가 생성한 match 문서의 candidatePreviews 또는 확정 후 개별 후보 문서만 사용한다.
  const allApplications = [];
  const currentProposalMatch = await loadCurrentProposalCandidate(freshViewerApplication, refreshProfile);
  const latestMatch = currentProposalMatch || (await loadLatestMatchForApplication(freshViewerApplication, allApplications));

  return {
    viewerApplication: freshViewerApplication,
    allApplications: [],
    bestMatch: latestMatch,
  };
}

export async function sendDashboardLookupCode(phone) {
  const phoneNormalized = normalizePhone(phone);

  if (!phoneNormalized || phoneNormalized.length < 10) {
    return {
      ok: false,
      code: "INVALID_PHONE",
      message: "휴대폰 번호를 확인해주세요.",
    };
  }

  try {
    // request callable 자체는 비로그인도 가능하지만, 현재 앱은 Firebase Auth 세션을
    // 먼저 준비해두어 App/사용자 단위 추적이 가능하도록 한다.
    const isQaPhone = isReservedTwoWeeksTestPhone(phoneNormalized);
    if (!isQaPhone) await ensureAuth();
    else if (typeof auth.authStateReady === "function") await auth.authStateReady();

    // The QA identity is signed into a separate Firebase app so it cannot
    // accidentally replace the administrator's main login. For a reserved QA
    // number, forward a signed and server-verifiable identity proof only.
    let qaIdToken = "";
    let lookupFunctions = getFunctions(undefined, "asia-northeast3");
    let authMode = "main";
    if (isQaPhone) {
      const { auth: qaAuth } = getTwoWeeksQaServices();
      if (typeof qaAuth.authStateReady === "function") await qaAuth.authStateReady();
      const qaUser = qaAuth.currentUser;
      if (qaUser?.uid === `twqa_${phoneNormalized}`) {
        const result = await qaUser.getIdTokenResult();
        if (result?.claims?.twoweeksQa === true &&
            result?.claims?.twoweeksQaPhone === phoneNormalized) {
          qaIdToken = await qaUser.getIdToken();
          lookupFunctions = getTwoWeeksQaServices().functions;
          authMode = "qa";
        }
      }
      // Never sign in anonymously to the default auth for QA lookups. It is
      // shared with CharmingSoup's administrator across tabs on this origin.
      if (authMode === "main" && !auth.currentUser) {
        return { ok: false, code: "QA_AUTH_REQUIRED", message: "관리자 로그인 상태에서 테스트 인증을 시작하거나, 승인된 QA 세션으로 접속해주세요." };
      }
    }
    const callable = httpsCallable(lookupFunctions, "requestTwoWeeksDashboardOtp");
    const result = await callable({ phone: phoneNormalized, ...(qaIdToken ? { qaIdToken } : {}) });
    const data = result?.data || {};

    return {
      ok: data?.ok === true,
      phoneNormalized,
      challengeId: data?.challengeId || "",
      expiresAt: Number(data?.expiresAt || 0),
      testMode: data?.testMode === true,
      authMode,
      sentAtClient: new Date().toISOString(),
    };
  } catch (error) {
    console.error("[TwoWeeksProposal] lookup code failed:", error?.code || error?.message || error);

    const rawMessage = String(error?.message || "");
    const errorCode = String(error?.code || "");
    const isQaForbidden = isReservedTwoWeeksTestPhone(phoneNormalized) &&
      (errorCode.includes("permission-denied") || rawMessage.includes("QA 계정") || rawMessage.includes("테스트 번호"));
    const isThrottled = errorCode.includes("resource-exhausted") ||
      rawMessage.includes("1분") || rawMessage.includes("횟수") || rawMessage.includes("너무 많");
    const message = isQaForbidden
      ? "테스트 번호는 관리자 로그인 또는 관리자 화면에서 승인한 QA 계정 인증이 필요해요. 테스트 가입을 시작한 브라우저에서 다시 확인해주세요."
      : rawMessage.includes("신청내역")
        ? "신청내역을 확인할 수 없습니다."
        : isThrottled
          ? rawMessage.includes("1분")
            ? "인증번호는 1분 후 다시 요청할 수 있습니다."
            : "인증번호 요청 한도를 초과했어요. 잠시 후 다시 시도해주세요."
          : "인증번호를 보내지 못했습니다. 잠시 후 다시 시도해주세요.";
    return {
      ok: false,
      code: isQaForbidden ? "QA_AUTH_REQUIRED" : isThrottled ? "RATE_LIMITED" : "SMS_OR_LOOKUP_FAILED",
      message,
    };
  }
}

export async function verifyDashboardLookupCode({
  phone,
  code,
  challengeId,
  preferredApplicationId = "",
  authMode = "main",
}) {
  const phoneNormalized = normalizePhone(phone);
  const cleanCode = String(code || "").replace(/[^0-9]/g, "");
  const cleanChallengeId = String(challengeId || "").trim();

  if (!phoneNormalized || cleanCode.length !== 6 || !cleanChallengeId) {
    throw new Error("인증번호 정보를 확인해주세요.");
  }

  try {
    const qaPhone = isReservedTwoWeeksTestPhone(phoneNormalized);
    if (!qaPhone) await ensureAuth();
    // Must verify using the same signed caller that requested the challenge.
    const functions = qaPhone && authMode === "qa"
      ? getTwoWeeksQaServices().functions
      : getFunctions(undefined, "asia-northeast3");
    const callable = httpsCallable(functions, "verifyTwoWeeksDashboardOtp");
    const result = await callable({
      phone: phoneNormalized,
      code: cleanCode,
      challengeId: cleanChallengeId,
      preferredApplicationId: String(preferredApplicationId || "").trim(),
    });
    const data = result?.data || {};

    if (!data?.applicationId || (data?.sessionAuthorized !== true && !data?.customToken && !data?.qaCustomToken)) {
      return {
        ok: false,
        code: "SESSION_CREATE_FAILED",
        message: "신청현황 인증 세션을 만들지 못했습니다. 인증번호를 다시 요청해주세요.",
      };
    }

    if (data.qaIsolated === true && data.qaCustomToken && qaPhone) {
      await signInTwoWeeksQa(data.qaCustomToken, phoneNormalized);
    } else if (data?.customToken && !qaPhone) {
      // Legacy owner custom-token support for REAL members only.
      await signInWithCustomToken(auth, data.customToken);
    } else if (data?.customToken && qaPhone) {
      // Fail closed instead of replacing the administrator's default session.
      throw new Error("테스트 계정 인증 방식이 오래되었습니다. 서버 배포 상태를 확인해주세요.");
    }

    return {
      ok: true,
      applicationId: data.applicationId,
      phone: normalizePhone(data.phone || phoneNormalized),
      name: data.name || "",
      sessionExpiresAt: Number(data.sessionExpiresAt || 0),
    };
  } catch (error) {
    const code = String(error?.code || "");
    const raw = String(error?.message || "");
    console.warn("[TwoWeeksProposal] lookup verify failed:", code || raw || error);

    let message = "인증번호 확인 중 오류가 발생했습니다. 인증번호를 다시 요청해주세요.";
    let nextCode = "VERIFY_FAILED";
    if (raw.includes("만료") || code.includes("deadline-exceeded")) {
      message = "인증번호가 만료되었습니다. 다시 요청해주세요.";
      nextCode = "OTP_EXPIRED";
    } else if (raw.includes("횟수") || code.includes("resource-exhausted")) {
      message = "인증번호 입력 횟수를 초과했습니다. 다시 요청해주세요.";
      nextCode = "OTP_ATTEMPTS_EXCEEDED";
    } else if (raw.includes("일치") || code.includes("permission-denied")) {
      message = "인증번호가 일치하지 않습니다.";
      nextCode = "OTP_MISMATCH";
    } else if (raw.includes("이미 사용") || code.includes("failed-precondition")) {
      message = "이미 사용했거나 만료된 인증번호입니다. 다시 요청해주세요.";
      nextCode = "OTP_CONSUMED";
    }

    return { ok: false, code: nextCode, message };
  }
}

async function loadOwnedApplicationById(applicationId = "", expectedQaPhone = "") {
  const cleanApplicationId = String(applicationId || "").trim();
  if (!cleanApplicationId) throw new Error("신청 정보를 확인할 수 없습니다.");

  const qaAuth = getTwoWeeksQaServices().auth;
  if (typeof qaAuth.authStateReady === "function") await qaAuth.authStateReady();
  const qaPhone = normalizePhone(expectedQaPhone);
  const signedQaOwner = isReservedTwoWeeksTestPhone(qaPhone) &&
    qaAuth.currentUser?.uid === `twqa_${qaPhone}`;
  const viewerDb = signedQaOwner ? getTwoWeeksQaServices().db : db;

  if (!signedQaOwner) {
    if (typeof auth.authStateReady === "function") await auth.authStateReady();
    if (!auth.currentUser) throw new Error("신청현황 인증 세션이 만료되었습니다.");
  }
  // A QA session may access its own document, but never retry with the admin
  // credentials if a Firestore permission check fails.
  const snap = await getDoc(doc(viewerDb, "twoweeksApplications", cleanApplicationId));
  if (!snap.exists()) throw new Error("신청 정보를 찾지 못했습니다.");
  const application = mapDoc(snap);
  if (signedQaOwner && String(application.uid || "") !== qaAuth.currentUser.uid) {
    throw new Error("테스트 계정 인증과 신청서 소유자가 일치하지 않습니다.");
  }
  return application;
}

export async function loadApplicationByAccessToken({ applicationId, token, refreshProfile = false }) {
  const cleanApplicationId = String(applicationId || "").trim();
  const cleanToken = String(token || "").trim();

  if (!cleanApplicationId || !cleanToken) {
    throw new Error("신청현황 링크 정보가 올바르지 않습니다.");
  }

  try {
    await ensureAuth();

    const functions = getFunctions(undefined, "asia-northeast3");
    const callable = httpsCallable(functions, "authenticateTwoWeeksDashboardLink");
    const result = await callable({
      applicationId: cleanApplicationId,
      token: cleanToken,
    });
    const data = result?.data || {};

    if (!data?.applicationId || (data?.sessionAuthorized !== true && !data?.customToken)) {
      throw new Error("신청현황 인증 세션을 만들지 못했습니다.");
    }

    // 이전 customToken 방식도 호환하지만 최신 버전은 현재 Firebase Auth UID에
    // 서버가 7일짜리 dashboard session을 연결한다.
    if (data?.customToken) {
      await signInWithCustomToken(auth, data.customToken);
    }

    const viewerApplication = await loadOwnedApplicationById(data.applicationId);
    return loadRoundAndBestMatch(viewerApplication, refreshProfile);
  } catch (error) {
    const code = String(error?.code || "");
    const message = String(error?.message || "");
    const expectedAuthFailure =
      code.includes("permission-denied") ||
      code.includes("not-found") ||
      code.includes("invalid-argument") ||
      code.includes("failed-precondition") ||
      message.includes("만료") ||
      message.includes("올바르지");

    if (expectedAuthFailure) {
      console.warn("[TwoWeeksProposal] magic link requires re-authentication:", code || message);
      return {
        authRequired: true,
        reason: "magic_link_reauth",
        applicationId: cleanApplicationId,
      };
    }

    console.error("[TwoWeeksProposal] magic link authentication failed:", code || message || error);
    throw new Error("신청현황을 불러오는 중 오류가 발생했습니다. 휴대폰 번호 인증으로 다시 확인해주세요.");
  }
}

export async function completeDashboardIdentityUpgrade({ applicationId, identityVerificationId }) {
  const cleanApplicationId = String(applicationId || "").trim();
  const cleanVerificationId = String(identityVerificationId || "").trim();
  if (!cleanApplicationId || !cleanVerificationId) {
    throw new Error("본인인증 완료 정보를 확인할 수 없습니다.");
  }

  try {
    const functions = getFunctions(undefined, "asia-northeast3");
    const callable = httpsCallable(functions, "completeTwoWeeksDashboardIdentity");
    const result = await callable({
      applicationId: cleanApplicationId,
      identityVerificationId: cleanVerificationId,
    });
    return result?.data || {};
  } catch (error) {
    console.error("[TwoWeeksProposal] identity upgrade completion failed:", error?.code || error?.message || error);
    const raw = String(error?.message || "");
    if (raw.includes("일치")) throw new Error("기존 신청정보와 본인인증 정보가 일치하지 않습니다. 관리자에게 문의해주세요.");
    if (raw.includes("만료")) throw new Error("본인인증 확인정보가 만료되었습니다. 다시 본인인증해주세요.");
    throw new Error("본인인증 정보를 기존 신청내역에 반영하지 못했습니다. 다시 시도해주세요.");
  }
}

export async function loadApplicationByVerifiedPhone(phone, options = {}) {
  // 서버 OTP 검증 후 custom auth가 발급되므로 더 이상 고객 브라우저에서
  // 전화번호로 전체 신청서 컬렉션을 query하지 않는다.
  const applicationId = String(options?.preferredApplicationId || "").trim();
  if (!applicationId) {
    throw new Error("신청현황 인증 세션이 만료되었습니다. 휴대폰 번호로 다시 인증해주세요.");
  }

  const viewerApplication = await loadOwnedApplicationById(applicationId, phone);
  const verifiedPhone = normalizePhone(phone);
  const applicationPhone = normalizePhone(
    viewerApplication?.basic?.phoneNormalized ||
      viewerApplication?.basic?.phone ||
      viewerApplication?.phoneIdentityVerification?.phone ||
      ""
  );

  if (verifiedPhone && applicationPhone && verifiedPhone !== applicationPhone) {
    throw new Error("인증된 연락처와 신청 정보가 일치하지 않습니다.");
  }

  return loadRoundAndBestMatch(viewerApplication, options.refreshProfile === true);
}


export async function saveProposalResponse({ viewerApplication, candidateApplication, response, declineReason = null }) {
  if (!viewerApplication?.id || !candidateApplication?.id || !viewerApplication?.currentProposal?.matchId) {
    throw new Error("응답을 저장할 현재 매칭 정보가 없습니다. 새로고침 후 다시 시도해주세요.");
  }
  if (!["accepted", "declined"].includes(response)) {
    throw new Error("응답값이 올바르지 않습니다.");
  }
  const normalizedDeclineReason = response === "declined" ? normalizeTwoWeeksDeclineReason(declineReason || {}) : null;
  if (response === "declined" && !normalizedDeclineReason?.valid) {
    throw new Error(normalizedDeclineReason?.message || "거절 사유를 선택해주세요.");
  }

  // 응답 기록과 보호된 신청서 상태 변경은 서버 트랜잭션에서 함께 처리합니다.
  // 기존 클라이언트의 'setDoc 성공 → updateDoc 권한 거부' 부분 저장을 방지합니다.
  // The member-facing callable must use the signed-in applicant, not the
  // default app (which can be logged in as the CharmingSoup administrator).
  // In particular, the isolated TEST_OTP member is twqa_<phone>.
  const functions = await getFeedbackViewerFunctions(viewerApplication);
  const submit = httpsCallable(functions, "respondTwoWeeksProposal");
  const matchId = viewerApplication.currentProposal.matchId;
  const payload = {
    viewerApplicationId: viewerApplication.id,
    candidateApplicationId: candidateApplication.id,
    matchId,
    response,
    ...(normalizedDeclineReason ? {
      declineReason: { code: normalizedDeclineReason.code, text: normalizedDeclineReason.text || "" },
    } : {}),
  };
  let result;
  try {
    const call = await submit(payload);
    result = call?.data;
    if (!result?.ok) throw new Error("응답 저장 결과를 확인하지 못했습니다.");
  } catch (error) {
    // 타임아웃 후 재시도를 허용합니다. 서버에서 중복 응답을 검증합니다.
    const raw = String(error?.message || "").replace(/^FirebaseError:\s*/i, "").trim();
    throw new Error(raw && !raw.includes("internal") ? raw : "응답 처리 결과를 확인하지 못했습니다. 새로고침 후 신청현황을 확인해주세요.");
  }

  let mutualAcceptedNotification = null;
  let declineNotification = null;
  if (response === "declined" && !result.independentDecision) {
    // 구 정책 매칭은 기존 즉시 종료 알림을 유지합니다. 신규 매칭은 양측 응답 후 서버에서 안내합니다.
    declineNotification = await notifyProposalDeclined({
      matchId,
      viewerApplication,
      declinedByApplicationId: viewerApplication.id,
      declineReason: { code: normalizedDeclineReason.code, text: normalizedDeclineReason.text || "" },
    });
  }
  if (result.bothAccepted) {
    // 기존 서버의 일정 24시간 정책 초기화/문자·관리자 안내를 그대로 재사용합니다.
    // 발송 실패가 이미 저장된 수락 응답을 취소하지는 않습니다.
    mutualAcceptedNotification = await notifyMutualAcceptedSchedule({
      matchId,
      viewerApplication,
      viewerApplicationId: viewerApplication.id,
    });
  }
  return {
    responseId: `${viewerApplication.id}_${candidateApplication.id}`,
    bothAccepted: result.bothAccepted === true,
    matchId,
    responseOrder: result.responseOrder,
    alreadySubmitted: result.alreadySubmitted === true,
    mutualAcceptedNotification,
    declineNotification,
  };
}

function formatMeetingTimeText(timeChoice = {}) {
  return [timeChoice.dateLabel, timeChoice.timeLabel].filter(Boolean).join(" ") || "-";
}

function formatMeetingPlaceText(placeChoice = {}) {
  return [placeChoice.area, placeChoice.cafeName || placeChoice.placeName].filter(Boolean).join(" / ") || "-";
}

function truncateText(value = "", max = 80) {
  const clean = String(value || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return clean.length > max ? `${clean.slice(0, max)}...` : clean;
}

function getApplicationDisplayName(application = {}) {
  const basic = application.basic || {};
  return basic.nickname || basic.name || "상대";
}

async function submitScheduleSelection(viewerApplication, candidateApplication, selection) {
  if (!viewerApplication?.id || !candidateApplication?.id || !viewerApplication.currentProposal?.matchId) {
    throw new Error("일정 선택 정보를 확인할 수 없습니다. 신청현황을 새로고침해주세요.");
  }
  // Scheduling follows the same applicant-auth boundary as acceptance.
  const functions = await getFeedbackViewerFunctions(viewerApplication);
  const submit = httpsCallable(functions, "submitTwoWeeksSchedule");
  const result = await submit({
    ...selection,
    matchId: viewerApplication.currentProposal.matchId,
    viewerApplicationId: viewerApplication.id,
    candidateApplicationId: candidateApplication.id,
  });
  if (!result?.data?.ok) throw new Error("일정 저장 결과를 확인하지 못했습니다.");
  return result.data;
}

export async function saveScheduleChoices({ viewerApplication, candidateApplication, choices = [] }) {
  const source = Array.isArray(choices) ? { timeChoices: choices, placeChoices: choices } : choices || {};
  const result = await submitScheduleSelection(viewerApplication, candidateApplication, {
    mode: "first",
    consentedCourseIds:(source.placeChoices||[]).filter(p=>p.kind==="course").map(p=>p.id),
    timeIds: (source.timeChoices || source.times || []).map((item) => item.id),
    placeIds: (source.placeChoices || source.places || []).map((item) => item.cafeId || item.placeId || item.id),
  });
  return result;
}

export async function saveScheduleFinalChoice({ viewerApplication, candidateApplication, choice }) {
  const time = choice?.timeChoice || choice?.time;
  const place = choice?.placeChoice || choice?.place;
  const result = await submitScheduleSelection(viewerApplication, candidateApplication, {
    mode: "final", consentedCourseIds:place?.kind==="course"?[place.id]:[], timeId: time?.id || "", placeId: place?.cafeId || place?.placeId || place?.id || "",
  });
  return result;
}

async function recordOwnMeetingState({ matchRef, viewerDb = db, viewerApplication, candidateApplication, field, summaryField, completeStatus, payload, requireMeetingDay = false }) {
  return runTransaction(viewerDb, async (transaction) => {
    const snap = await transaction.get(matchRef);
    const matchData = snap.exists() ? { id: snap.id, ...snap.data() } : {};
    if (matchData.status !== "confirmed" || !isSamePairMatch(matchData, viewerApplication.id, candidateApplication.id)) {
      throw new Error("현재 확정된 만남에서만 참석·도착 확인을 할 수 있습니다.");
    }
    if (requireMeetingDay) assertMeetingDay(matchData);
    const existing = matchData[field] || {};
    const desired = typeof payload === "function" ? payload(matchData) : payload;
    const alreadyConfirmed = existing[viewerApplication.id]?.status === desired.status;
    const record = alreadyConfirmed ? existing[viewerApplication.id] : desired;
    const next = { ...existing, [viewerApplication.id]: record };
    const complete = next[viewerApplication.id]?.status === record.status && next[candidateApplication.id]?.status === record.status;
    if (alreadyConfirmed) return { matchData, record, complete, alreadyConfirmed: true };
    transaction.update(matchRef, {
      [`${field}.${viewerApplication.id}`]: record,
      [summaryField]: complete ? completeStatus : "waiting_counterpart",
      updatedAt: serverTimestamp(),
    });
    return { matchData, record, complete, alreadyConfirmed: false };
  });
}

export async function reportMeetingSupportIssue({viewerApplication, issueType}) {
  const matchId = viewerApplication?.currentProposal?.matchId;
  if (!matchId || !viewerApplication?.id) throw new Error("매칭 정보를 확인하지 못했습니다.");
  const callable = httpsCallable(await getFeedbackViewerFunctions(viewerApplication), "reportTwoWeeksMeetingIssue");
  try {
    const response = await callable({matchId, reporterApplicationId:viewerApplication.id, issueType});
    return response?.data || {};
  } catch(error) {
    throw new Error(String(error?.details?.message || error?.message || "요청 접수에 실패했어요.").replace(/^FirebaseError:\s*/i, ""));
  }
}

// 현장 원터치 알림: 문구·대상·발송 제한은 서버에서 확정합니다.
export async function sendMeetingQuickMessage({viewerApplication, type}) {
  const matchId = viewerApplication?.currentProposal?.matchId || "";
  if (!viewerApplication?.id || !matchId) throw new Error("현재 만남을 확인할 수 없습니다.");
  const callable = httpsCallable(await getFeedbackViewerFunctions(viewerApplication), "sendTwoWeeksMeetingQuickMessage");
  try {
    const response = await callable({matchId, reporterApplicationId: viewerApplication.id, type});
    return response?.data || {};
  } catch (error) {
    throw new Error(String(error?.details?.message || error?.message || "상대방에게 안내하지 못했어요.").replace(/^FirebaseError:\s*/i, ""));
  }
}

export async function sendMissingArrivalAlert({
  viewerApplication,
  candidateApplication,
}) {

  if (!viewerApplication?.id || !candidateApplication?.id) {
    throw new Error("도착 확인 요청에 필요한 만남 정보를 확인할 수 없습니다.");
  }

  const matchId = viewerApplication?.currentProposal?.matchId || "";
  if (!matchId) throw new Error("매칭 정보를 찾지 못했습니다.");

  try {
    const functions = await getFeedbackViewerFunctions(viewerApplication);
    const callable = httpsCallable(functions, "sendTwoWeeksMissingArrivalAlert");
    const result = await callable({
      matchId,
      reporterApplicationId: viewerApplication.id,
    });

    return result?.data || { status: "sent", sent: true };
  } catch (error) {
    console.error("[TwoWeeksProposal] missing arrival alert failed:", error);

    const message =
      error?.details?.message ||
      error?.message ||
      "상대방에게 안내하는 중 오류가 발생했습니다.";

    throw new Error(message.replace(/^FirebaseError:\s*/i, ""));
  }
}


export async function saveMeetingArrival({
  viewerApplication,
  candidateApplication,
  status = "arrived",
}) {
  const { db: viewerDb, functions: viewerFunctions } = await getMemberServices(viewerApplication);

  if (!viewerApplication?.id || !candidateApplication?.id) {
    throw new Error("도착 확인을 저장할 매칭 정보를 확인할 수 없습니다.");
  }

  const matchId = viewerApplication?.currentProposal?.matchId || "";
  if (!matchId) throw new Error("매칭 정보를 찾지 못했습니다.");

  const arrivedAtClient = new Date().toISOString();
  const matchRef = doc(viewerDb, "twoweeksMatches", matchId);
  const { record: payload, complete: bothArrived, alreadyConfirmed } = await recordOwnMeetingState({
    matchRef, viewerDb, viewerApplication, candidateApplication, field: "meetingArrival", summaryField: "arrivalStatus", completeStatus: "both_arrived", requireMeetingDay: true,
    payload: (matchData) => {
      if (!matchData.meetingProofs?.[viewerApplication.id]?.photo?.url) {
        throw new Error("현장사진 등록이 완료된 뒤 도착을 알릴 수 있습니다.");
      }
      return {
      applicationId: viewerApplication.id,
      displayName: getApplicationDisplayName(viewerApplication),
      status: "arrived",
      preMeetingNoteSnapshot: truncateText(matchData.preMeetingNotes?.[viewerApplication.id]?.note || "", 120),
      arrivedAtClient, updatedAtClient: arrivedAtClient,
      };
    },
  });
  if (alreadyConfirmed) return { matchId, arrival: payload, bothArrived, alreadyConfirmed: true };

  let counterpartResult = { status: "skipped", reason: "NOT_SENT" };

  try {
    const callable = httpsCallable(viewerFunctions, "sendTwoWeeksArrivalConfirmation");
    const result = await callable({
      matchId,
      reporterApplicationId: viewerApplication.id,
    });
    counterpartResult = result?.data || { status: "sent", sent: true };
  } catch (error) {
    console.warn(
      "[TwoWeeksProposal] arrival confirmation sms skipped:",
      error?.code || error?.message || error
    );
    counterpartResult = {
      status: "failed",
      errorMessage: error?.message || String(error),
    };
  }

  return {
    matchId,
    arrival: payload,
    bothArrived,
    smsResult: counterpartResult,
  };
}

export async function saveMeetingProofPhoto({
  viewerApplication,
  candidateApplication,
  file,
  onProgress,
}) {
  const member = await getMemberServices(viewerApplication);
  const viewerDb = member.db;

  if (!viewerApplication?.id || !candidateApplication?.id) {
    throw new Error("현장 인증을 저장할 매칭 정보를 확인할 수 없습니다.");
  }

  if (!file) {
    throw new Error("업로드할 현장 사진을 선택해주세요.");
  }

  if (!["image/jpeg", "image/png", "image/webp"].includes(String(file.type || ""))) {
    throw new Error("JPG, PNG, WEBP 사진만 등록할 수 있습니다.");
  }

  if (Number(file.size || 0) > 10 * 1024 * 1024) {
    throw new Error("현장 사진은 10MB 이하로 업로드해주세요.");
  }

  const matchId = viewerApplication?.currentProposal?.matchId || "";
  if (!matchId) throw new Error("매칭 정보를 찾지 못했습니다.");

  const matchRef = doc(viewerDb, "twoweeksMatches", matchId);
  const matchSnap = await getDoc(matchRef);
  const matchData = matchSnap.exists() ? { id: matchSnap.id, ...matchSnap.data() } : {};
  if (matchData.status !== "confirmed" || !isSamePairMatch(matchData, viewerApplication.id, candidateApplication.id)) {
    throw new Error("확정된 현재 만남의 현장사진만 등록할 수 있습니다.");
  }
  assertMeetingDay(matchData);

  const uploadedFile = await uploadMeetingProofFile({
    member,
    viewerApplication,
    matchId,
    file,
    onProgress,
  });

  const uploadedAtClient = new Date().toISOString();
  const proofPayload = {
    applicationId: viewerApplication.id,
    displayName: getApplicationDisplayName(viewerApplication),
    type: "seat_photo",
    purpose: "counterpart_location_and_no_show_evidence",
    photo: uploadedFile,
    privacyNotice: "확정된 상대방과 운영자가 확인할 수 있으며, 타인 얼굴 없이 본인 자리/음료/매장 일부만 촬영하도록 안내됨",
    uploadedAt: serverTimestamp(),
    uploadedAtClient,
  };

  // 업로드 도중 취소·만남 변경이 발생했다면 이전 매칭에 증빙을 기록하지 않습니다.
  // 파일만 고아 객체로 남는 경우는 있어도 종료 매칭의 문서가 변경되지는 않습니다.
  await runTransaction(viewerDb, async (transaction) => {
    const freshSnap = await transaction.get(matchRef);
    const freshMatch = freshSnap.exists() ? {id: freshSnap.id, ...freshSnap.data()} : {};
    if (freshMatch.status !== "confirmed" ||
        !isSamePairMatch(freshMatch, viewerApplication.id, candidateApplication.id)) {
      throw new Error("업로드 중 만남 상태가 변경됐습니다. 신청현황을 다시 확인해주세요.");
    }
    assertMeetingDay(freshMatch);
    // 변경 전 자리 사진은 분쟁 확인용으로 최대 3개까지 변경 이력을 보존합니다.
    const oldProof = freshMatch.meetingProofs?.[viewerApplication.id] || {};
    const previousPhotos = Array.isArray(oldProof.previousPhotos) ? oldProof.previousPhotos : [];
    const snapshots = oldProof.photo?.path ? [...previousPhotos, {
      photo: oldProof.photo,
      uploadedAtClient: oldProof.uploadedAtClient || "",
    }].slice(-3) : previousPhotos;
    transaction.update(matchRef, {
      [`meetingProofs.${viewerApplication.id}`]: {...proofPayload, previousPhotos: snapshots},
      noShowEvidenceStatus: "proof_uploaded",
      updatedAt: serverTimestamp(),
    });
  });

  return {
    matchId,
    proof: proofPayload,
  };
}


export async function savePreMeetingNote({
  viewerApplication,
  candidateApplication,
  note = "",
}) {
  const { db: viewerDb } = await getMemberServices(viewerApplication);

  if (!viewerApplication?.id || !candidateApplication?.id) {
    throw new Error("만남 전 한마디를 저장할 매칭 정보를 확인할 수 없습니다.");
  }

  const matchId = viewerApplication?.currentProposal?.matchId || "";
  if (!matchId) throw new Error("매칭 정보를 찾지 못했습니다.");

  const cleanNote = String(note || "").trim().slice(0, 160);

  if (!cleanNote) {
    throw new Error("만남 전 한마디를 입력해주세요.");
  }

  const notePayload = {
    applicationId: viewerApplication.id,
    displayName: getApplicationDisplayName(viewerApplication),
    note: cleanNote,
    updatedAtClient: new Date().toISOString(),
  };

  const matchRef = doc(viewerDb, "twoweeksMatches", matchId);
  const saved = await runTransaction(viewerDb, async (transaction) => {
    const snap = await transaction.get(matchRef);
    const matchData = snap.exists() ? {id: snap.id, ...snap.data()} : {};
    if (matchData.status !== "confirmed" ||
        !isSamePairMatch(matchData, viewerApplication.id, candidateApplication.id)) {
      throw new Error("확정된 현재 만남에서만 한마디를 전달할 수 있습니다.");
    }
    const previous = matchData.preMeetingNotes?.[viewerApplication.id] || {};
    if (String(previous.note || "").trim() === cleanNote) return {unchanged: true, previous};
    transaction.update(matchRef, {
      [`preMeetingNotes.${viewerApplication.id}`]: notePayload,
      updatedAt: serverTimestamp(),
    });
    return {unchanged: false, hadPreviousNote: Boolean(previous.note)};
  });
  if (saved.unchanged) {
    return {matchId, note: saved.previous, unchanged: true, smsResult: {status: "skipped", reason: "UNCHANGED"}};
  }

  await updateDoc(doc(viewerDb, "twoweeksApplications", viewerApplication.id), {
    "schedule.preMeetingNote": cleanNote,
    "schedule.preMeetingNoteUpdatedAt": serverTimestamp(),
    "schedule.preMeetingNoteUpdatedAtClient": notePayload.updatedAtClient,
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  const counterpartResult = await sendEventSms(
    candidateApplication,
    saved.hadPreviousNote ? "만남 전 한마디 수정" : "만남 전 한마디 안내",
    [
      `${notePayload.displayName}님: ${truncateText(cleanNote, 100)}`,
      "복장이나 대기 위치가 바뀐 경우일 수 있습니다.",
    ]
  );

  await setDoc(
    matchRef,
    {
      preMeetingNoteSms: {
        [viewerApplication.id]: counterpartResult,
      },
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  ).catch(() => {});

  return {
    matchId,
    note: notePayload,
    smsResult: counterpartResult,
  };
}

function safeFileName(name = "file") {
  return String(name || "file").replace(/[\\/#?%*:|"<>]/g, "_");
}

function buildFileMeta(downloadURL, storagePath, file, extra = {}) {
  if (!file) return null;
  return {
    url: downloadURL,
    path: storagePath,
    name: file.name || "",
    type: file.type || "",
    size: file.size || 0,
    uploadedAtClient: new Date().toISOString(),
    ...extra,
  };
}

async function uploadProfileImageFileWithBlurredPreview({ application, file, index, onProgress, member }) {
  // 제안 단계부터 선명한 사진을 공개하므로 별도 블러 파일을 생성하지 않는다.
  return uploadRawProfilePhotoFile({
    application,
    file,
    index,
    onProgress,
    member,
  });
}

function uploadMeetingProofFile({ member, viewerApplication, matchId, file, onProgress }) {
  return new Promise((resolve, reject) => {
    const ownerUid = member.user.uid;
    const storagePath = `twoweeksMatches/${matchId}/proofs/${viewerApplication.id}/${ownerUid}/proof_${Date.now()}_${safeFileName(file.name)}`;
    const storageRef = ref(member.storage, storagePath);
    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: file.type || "application/octet-stream",
      customMetadata: {
        twoweeksAuthMode: String(viewerApplication?.uid || "") === ownerUid ? "direct" : "session",
      },
    });

    uploadTask.on(
      "state_changed",
      (snapshot) => {
        const progress = snapshot.totalBytes ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100) : 0;
        onProgress?.(progress);
      },
      reject,
      async () => {
        try {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          onProgress?.(100);
          resolve(buildFileMeta(downloadURL, storagePath, file));
        } catch (error) {
          reject(error);
        }
      }
    );
  });
}

function uploadRawFile({ file, storagePath, onProgress, memberStorage = storage }) {
  return new Promise((resolve, reject) => {
    const storageRef = ref(memberStorage, storagePath);
    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: file.type || "application/octet-stream",
    });

    uploadTask.on(
      "state_changed",
      (snapshot) => {
        const progress = snapshot.totalBytes ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100) : 0;
        onProgress?.(progress);
      },
      reject,
      async () => {
        try {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          onProgress?.(100);
          resolve(buildFileMeta(downloadURL, storagePath, file));
        } catch (error) {
          reject(error);
        }
      }
    );
  });
}

async function uploadRawProfilePhotoFile({ application, file, index, onProgress, member }) {
  file = await prepareRegistrationImage(file);
  const ownerUid = member.user.uid;
  const storagePath = `twoweeksApplications/${application.id}/${ownerUid}/profileEdits/photos/edit_${Date.now()}_${index + 1}_${safeFileName(file.name)}`;

  return uploadRawFile({ file, storagePath, onProgress, memberStorage: member.storage });
}

async function resolveProfilePhotos({ application, photos = [], onUploadProgress, member }) {
  const compactPhotos = Array.isArray(photos) ? photos.filter(Boolean).slice(0, TWOWEEKS_MAX_PROFILE_PHOTOS) : [];
  const newFileItems = compactPhotos.filter((item) => item?.source === "file" && item?.file);
  const progressMap = newFileItems.reduce((acc, item, index) => ({ ...acc, [index]: 0 }), {});

  const updateAverageProgress = (fileIndex) => (progress) => {
    if (!newFileItems.length) {
      onUploadProgress?.(100);
      return;
    }

    progressMap[fileIndex] = progress;
    const values = Object.values(progressMap);
    const average = values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 100;
    onUploadProgress?.(average);
  };

  const resolved = [];
  let newFileIndex = 0;

  for (let index = 0; index < compactPhotos.length; index += 1) {
    const item = compactPhotos[index];

    if (item?.source === "existing" && item?.meta?.url) {
      resolved.push(item.meta);
      continue;
    }

    if (item?.source === "file" && item?.file) {
      const uploaded = await uploadProfileImageFileWithBlurredPreview({
        application,
        file: item.file,
        index,
        member,
        onProgress: updateAverageProgress(newFileIndex),
      });
      newFileIndex += 1;
      resolved.push(uploaded);
      continue;
    }

    resolved.push(null);
  }

  const finalPhotos = resolved.filter(Boolean).slice(0, TWOWEEKS_MAX_PROFILE_PHOTOS);
  onUploadProgress?.(100);

  return {
    representativePhoto: finalPhotos[0] || null,
    additionalPhotos: finalPhotos.slice(1),
  };
}

async function refreshActiveMatchCandidatePreviews() {
  // Public snapshots are refreshed by syncTwoWeeksPrivateProfilePreviews after
  // server validation and profile approval. Clients cannot overwrite them.
  return;
}

export async function updateApplicationProfile({
  application,
  form,
  onUploadProgress,
}) {
  const member = await getMemberServices(application);

  if (!application?.id) {
    throw new Error("수정할 신청 정보를 찾지 못했습니다.");
  }

  if (!isApplicationProfileEditable(application)) {
    throw new Error("매칭이 확정된 이후에는 프로필을 수정할 수 없습니다.");
  }

  const nickname = form.nickname?.trim() || "";
  const introduction = form.introduction?.trim() || "";
  const organizationName = form.organizationName?.trim() || "";
  const height = form.height ? Number(form.height) : null;

  if (!nickname || nickname.length < 2) {
    throw new Error("닉네임은 2자 이상 입력해주세요.");
  }

  if (!introduction) {
    throw new Error("1줄 자기소개를 입력해주세요.");
  }

  if (!Array.isArray(form.activityAreas) || form.activityAreas.length < 1) {
    throw new Error("활동 가능한 지역을 1개 이상 남겨주세요.");
  }

  if (!form.preferredArea) {
    throw new Error("가장 편한 지역을 선택해주세요.");
  }

  if (!Array.isArray(form.availableTimeSlots) || form.availableTimeSlots.length < 1) {
    throw new Error("가능한 시간대를 1개 이상 남겨주세요.");
  }

  if (height && (height < 130 || height > 230)) {
    throw new Error("키는 130~230cm 범위로 입력해주세요.");
  }

  if (!form.jobCategory) {
    throw new Error("직업군을 선택해주세요.");
  }

  if (form.jobCategory === "회사원" && !form.companyScale) {
    throw new Error("회사 유형을 선택해주세요.");
  }

  if (!organizationName) {
    throw new Error("회사명 또는 학교명을 입력해주세요.");
  }

  if (!form.marriagePlan) {
    throw new Error("결혼 의향을 선택해주세요.");
  }

  if (!form.childrenPlan) {
    throw new Error("자녀 계획을 선택해주세요.");
  }


  if (!form.smoking) {
    throw new Error("흡연 여부를 선택해주세요.");
  }


  if (!form.drinkingFrequency) {
    throw new Error("음주 빈도를 선택해주세요.");
  }

  const photoResult = await resolveProfilePhotos({
    application,
    photos: form.photos,
    onUploadProgress,
    member,
  });

  if (!photoResult.representativePhoto) {
    throw new Error("대표 사진 1장 이상은 유지해주세요.");
  }

  const nextBasic = {
    ...(application.basic || {}),
    nickname,
    activityAreas: Array.isArray(form.activityAreas) ? form.activityAreas : [],
    preferredArea: form.preferredArea || "",
    availableTimeSlots: normalizeTimeSlotLabels(form.availableTimeSlots),
    height,
    introduction,
  };

  const nextIdentity = {
    ...(application.identity || {}),
    jobCategory: form.jobCategory,
    companyScale: form.jobCategory === "회사원" ? form.companyScale || "" : "",
    organizationName,
    representativePhoto: photoResult.representativePhoto,
    additionalPhotos: photoResult.additionalPhotos,
  };

  const nextMatchingPreferences = {
    ...(application.matchingPreferences || {}),
    marriagePlan: form.marriagePlan,
    childrenPlan: form.childrenPlan,
    religion: application?.consents?.religionSensitive === true ? form.religion : "",
    religionPreference: application?.consents?.religionSensitive === true ? form.religionPreference : "",
    smoking: form.smoking,
    smokingPreference: form.smokingPreference,
    drinkingFrequency: form.drinkingFrequency,
    completed: true,
    updatedAtClient: new Date().toISOString(),
  };

  // Protected application fields must be updated by the owner-authorized server function.
  // A direct Firestore update silently conflicts with existing security rules.
  const callable = httpsCallable(member.functions, "updateTwoWeeksProfile");
  const requestForm = {
    ...form,
    religion: application?.consents?.religionSensitive === true ? form.religion : "",
    religionPreference: application?.consents?.religionSensitive === true ? form.religionPreference : "",
    photos: [photoResult.representativePhoto, ...(photoResult.additionalPhotos || [])],
  };
  const response = await callable({ applicationId: application.id, profile: requestForm });
  const profileUpdateResult = response?.data || {};
  if (!profileUpdateResult.ok) throw new Error("프로필 저장 결과를 확인하지 못했어요.");

  const nextTraits = {
    ...(application.profileTraits || {}),
    mbti: form.mbti || "",
    interests: form.interests || [],
  };
  const nextFullIdentity = {
    ...nextIdentity,
    educationLevel: form.educationLevel || "",
    schoolName: (form.schoolName || "").trim(),
  };
  const range = form.preferredAgeMin && form.preferredAgeMax ? { min: Number(form.preferredAgeMin), max: Number(form.preferredAgeMax) } : null;
  const nextFullPreferences = {
    ...nextMatchingPreferences,
    preferredAgeRange: range,
    drinkingPreference: form.preferredDrinking || "",
    preferredStyles: form.preferredStyles || [],
    preferredJobCategories: form.preferredJobCategories || [],
    additionalPreference: (form.additionalPreference || "").trim(),
  };
  return {
    ...application,
    basic: nextBasic,
    identity: nextFullIdentity,
    profileTraits: nextTraits,
    matchingPreferences: nextFullPreferences,
    profileUpdateResult,
    reviewStatus: profileUpdateResult.reviewRequired ? "reviewing" : application.reviewStatus,
    nextRoundStatus: profileUpdateResult.reviewRequired ? "not_ready" : application.nextRoundStatus,
    matchingStatus: profileUpdateResult.reviewRequired ? "not_ready" : application.matchingStatus,
  };
}

export async function requestDepositRefund({ application, verifiedProfile, bankName, accountNumber, accountHolder }) {

  if (!application?.id) {
    throw new Error("신청 정보를 확인할 수 없습니다.");
  }

  try {
    const functions = await getFeedbackViewerFunctions(application);
    const callable = httpsCallable(functions, "requestTwoWeeksDepositRefund");
    const result = await callable({
      applicationId: application.id,
      bankName: String(bankName || "").trim(),
      accountNumber: String(accountNumber || "").trim(),
      accountHolder: String(accountHolder || "").trim(),
    });

    return result?.data || { ok: true };
  } catch (error) {
    console.error("[TwoWeeksProposal] deposit refund request failed:", error);
    throw new Error(error?.message?.replace(/^FirebaseError:\s*/i, "") || "예치금 반환 요청 중 오류가 발생했습니다.");
  }
}

export async function submitVerificationDocumentReplacement({ application, file, onUploadProgress }) {
  if (!application?.id || !file) throw new Error("제출할 직업 인증자료를 확인할 수 없습니다.");
  file = await prepareRegistrationImage(file, { document: true });
  const member = await getMemberServices(application);
  const storagePath = `twoweeksApplications/${application.id}/${member.user.uid}/profileEdits/verification/verification_${Date.now()}_${safeFileName(file.name)}`;
  const verificationDocument = await uploadRawFile({ file, storagePath, onProgress: onUploadProgress, memberStorage: member.storage });
  try {
    const functions = member.functions;
    const callable = httpsCallable(functions, "submitTwoWeeksVerificationDocument");
    const result = await callable({ applicationId: application.id, verificationDocument });
    return result?.data || { ok: true };
  } catch (error) {
    throw new Error(error?.message?.replace(/^FirebaseError:\s*/i, "") || "직업 인증자료 제출 중 오류가 발생했습니다.");
  }
}

export async function getVerificationDocumentStatus({ application }) {
  if (!application?.id) throw new Error("신청 정보를 확인할 수 없습니다.");
  const functions = await getFeedbackViewerFunctions(application);
  const callable = httpsCallable(functions, "getTwoWeeksVerificationDocumentStatus");
  const result = await callable({ applicationId: application.id });
  return result?.data || { ok: true, document: null, review: null };
}

export async function getWithdrawalPreview({ application }) {
  if (!application?.id) throw new Error("신청 정보를 확인할 수 없습니다.");
  const functions = await getFeedbackViewerFunctions(application);
  const callable = httpsCallable(functions, "getTwoWeeksWithdrawalPreview");
  const result = await callable({ applicationId: application.id });
  return result?.data || null;
}

export async function requestWithdrawal({ application, ...payload }) {
  if (!application?.id) throw new Error("탈퇴할 신청 정보를 확인할 수 없습니다.");
  const functions = await getFeedbackViewerFunctions(application);
  const callable = httpsCallable(functions, "requestTwoWeeksWithdrawal");
  const result = await callable({ applicationId: application.id, ...payload, confirmed: true });
  return result?.data || { ok: true };
}

export async function loadMutualContact({ viewerApplication, match }) {
  if (!viewerApplication?.id || !match?.id) return null;

  try {
    // Use the member-scoped QA auth when appropriate. The default Firebase
    // session may belong to the operator and must not be replaced.
    const functions = await getFeedbackViewerFunctions(viewerApplication);
    const callable = httpsCallable(functions, "getTwoWeeksMutualContact");
    const result = await callable({
      viewerApplicationId: viewerApplication.id,
      matchId: match.id,
    });
    return result?.data?.opened ? result.data.contact || null : null;
  } catch (error) {
    console.warn("[TwoWeeksProposal] mutual contact load skipped:", error?.code || error?.message || error);
    return null;
  }
}

export async function ensureFeedbackAccess({ viewerApplication, match }) {
  if (!viewerApplication?.id || !match?.id) {
    throw new Error("피드백을 작성할 만남 정보를 확인할 수 없습니다.");
  }

  try {
    const functions = await getFeedbackViewerFunctions(viewerApplication);
    const callable = httpsCallable(functions, "ensureTwoWeeksFeedbackAccess");
    const result = await callable({
      viewerApplicationId: viewerApplication.id,
      matchId: match.id,
    });

    return result?.data || null;
  } catch (error) {
    console.error("[TwoWeeksProposal] feedback access failed:", error);
    throw new Error(
      error?.message?.replace(/^FirebaseError:\s*/i, "") ||
        "피드백 화면을 여는 중 오류가 발생했습니다."
    );
  }
}

export async function ensureReviewAccess({ viewerApplication, match }) {
  if (!viewerApplication?.id || !match?.id) {
    throw new Error("후기를 작성할 만남 정보를 확인할 수 없습니다.");
  }

  try {
    const functions = await getFeedbackViewerFunctions(viewerApplication);
    const callable = httpsCallable(functions, "ensureTwoWeeksReviewAccess");
    const result = await callable({
      viewerApplicationId: viewerApplication.id,
      matchId: match.id,
    });

    return result?.data || null;
  } catch (error) {
    console.error("[TwoWeeksProposal] review access failed:", error);
    throw new Error(
      error?.message?.replace(/^FirebaseError:\s*/i, "") ||
        "후기 화면을 여는 중 오류가 발생했습니다."
    );
  }
}

export async function cancelCurrentMatch({ viewerApplication, match, reason = "" }) {
  if (!viewerApplication?.id || !match?.id) {
    throw new Error("취소할 만남 정보를 확인할 수 없습니다.");
  }

  try {
    const functions = await getFeedbackViewerFunctions(viewerApplication);
    const callable = httpsCallable(functions, "cancelTwoWeeksMatch");
    const result = await callable({
      viewerApplicationId: viewerApplication.id,
      matchId: match.id,
      reason: String(reason || "").trim(),
    });
    return result?.data || { ok: true };
  } catch (error) {
    console.error("[TwoWeeksProposal] match cancellation failed:", error);
    throw new Error(error?.message?.replace(/^FirebaseError:\s*/i, "") || "만남 취소 처리 중 오류가 발생했습니다.");
  }
}


export async function setMatchingAvailability({ viewerApplication, action = "resume" }) {
  if (!viewerApplication?.id) {
    throw new Error("매칭 상태를 변경할 신청 정보를 확인할 수 없습니다.");
  }

  try {
    const functions = await getFeedbackViewerFunctions(viewerApplication);
    const callable = httpsCallable(functions, "setTwoWeeksMatchingAvailability");
    const result = await callable({
      applicationId: viewerApplication.id,
      action: action === "pause" ? "pause" : "resume",
    });
    return result?.data || { ok: true };
  } catch (error) {
    console.error("[TwoWeeksProposal] matching availability update failed:", error);
    throw new Error(error?.message?.replace(/^FirebaseError:\s*/i, "") || "매칭 상태 변경 중 오류가 발생했습니다.");
  }
}

// Lightweight past-introduction summaries only: no candidate identity/photos are returned.
// Existing participant-scoped Firestore rules apply to both queries.
export async function loadRecentIntroHistory(applicationId = "", excludeMatchId = "", viewerApplication = {}) {
  const id = String(applicationId || "").trim();
  if (!id) return [];
  const { db: viewerDb } = await getMemberServices(viewerApplication);
  const [male, female] = await Promise.allSettled([
    getDocs(query(collection(viewerDb, "twoweeksMatches"), where("maleApplicationId", "==", id), where("privacyPolicyVersion", "==", "private_org_v1"))),
    getDocs(query(collection(viewerDb, "twoweeksMatches"), where("femaleApplicationId", "==", id), where("privacyPolicyVersion", "==", "private_org_v1"))),
  ]);
  if (male.status === "rejected" && female.status === "rejected") {
    throw new Error("지난 소개 조회 권한을 확인하지 못했어요.");
  }
  const byId = new Map();
  [male, female].forEach((result) => {
    if (result.status !== "fulfilled") return;
    result.value.docs.forEach((row) => byId.set(row.id, { id: row.id, ...row.data() }));
  });
  return Array.from(byId.values())
    .filter((match) => match.id !== excludeMatchId)
    .map((match) => summaryPastMatch(match, id))
    .filter(Boolean)
    .sort((a, b) => b.dateMs - a.dateMs)
    .slice(0, 3);
}
