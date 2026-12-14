const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { assertApplicationOwner } = require("./twoWeeksCallerAuth");
const { isParticipationEligible } = require("./twoWeeksDepositPolicy");
const { isMatchingRestricted } = require("./twoWeeksSanctionPolicy");
const {
  TWOWEEKS_MIN_PROFILE_PHOTOS,
  hasMatchingEligibleTwoWeeksProfilePhotos,
} = require("./twoWeeksProfilePhotoPolicy");

if (!admin.apps.length) {
  admin.initializeApp();
}

const REGION = "asia-northeast3";

function safeString(value = "") {
  return String(value || "").trim();
}

function isDepositEligible(application = {}) {
  const deposit = application?.deposit || {};
  if (application.billingBenefits?.lastPaidPolicyVersion === 'twoweeks_billing_2026_11_v1' &&
      !['refund_requested','refunded'].includes(deposit.status) &&
      !['requested','pending','processing','approved'].includes(deposit.refundRequest?.status) &&
      !Number(deposit.reviewHoldAmount || 0)) return true;
  if (isParticipationEligible(deposit)) return true;
  if (deposit.status === "topup_required" && Number(deposit.topUpRequiredAmount || 0) > 0) return true;
  return deposit.status === "pending" &&
    Number(deposit.totalDeducted || 0) === 0 &&
    ["later", "not_requested", ""].includes(String(deposit.requestStage || ""));
}

const ACTIVE_MATCHING = new Set(["proposed", "accepted", "mutualAccepted", "confirmed"]);
const CLOSED_MATCHING = new Set(["completed", "declined", "cancelled", "canceled", "expired", "proposal_expired", "schedule_expired", "counterpart_expired", "failed"]);
const CLOSED_MATCH_RECORD = new Set(["completed", "cancelled", "canceled", "declined", "expired"]);

async function assertNoActiveMatch(db, application = {}) {
  const matchingStatus = safeString(application?.matchingStatus);
  if (ACTIVE_MATCHING.has(matchingStatus)) {
    throw new HttpsError("failed-precondition", "진행 중인 매칭이 있어 상태를 변경할 수 없습니다.");
  }
  const proposal = application?.currentProposal || {};
  const existingMatchId = safeString(proposal?.matchId);
  if (!existingMatchId && !proposal?.candidateApplicationId) return;
  // 완료 후 남은 구형 currentProposal을 무조건 진행 중이라고 판정하던 문제.
  // 매칭 원본이 실제로 종료됐고 본인이 참여했을 때에만 정리합니다.
  if (!CLOSED_MATCHING.has(matchingStatus) || !existingMatchId) {
    throw new HttpsError("failed-precondition", "이전 소개의 종료 여부를 확인할 수 없습니다. 관리자에게 문의해주세요.");
  }
  const snapshot = await db.collection("twoweeksMatches").doc(existingMatchId).get();
  const record = snapshot.exists ? snapshot.data() || {} : null;
  const isParticipant = record && [record.maleApplicationId, record.femaleApplicationId]
    .some((id) => String(id || "") === String(application.id || ""));
  if (!isParticipant || !CLOSED_MATCH_RECORD.has(safeString(record.status).toLowerCase())) {
    throw new HttpsError("failed-precondition", "이전 소개가 종료된 것으로 확인되지 않습니다. 관리자에게 문의해주세요.");
  }
}

function assertCanResume(application = {}) {

  const nextRoundStatus = safeString(application?.nextRoundStatus);
  const blockedStatuses = new Set([
    "refund_requested",
    "refunded",
    "feedback_overdue",
    "admin_review",
    "sanction_restricted",
  ]);
  if (blockedStatuses.has(nextRoundStatus)) {
    throw new HttpsError("failed-precondition", "현재는 운영 확인 또는 예치금 처리가 먼저 필요합니다.");
  }

  if (!isDepositEligible(application)) {
    throw new HttpsError("failed-precondition", "상호 수락 후 일정 조율 전에 보증금을 확인해주세요.");
  }

  if (isMatchingRestricted(application)) {
    throw new HttpsError("failed-precondition", "현재 당일취소·노쇼 제재가 적용되어 매칭을 재개할 수 없습니다. 운영자에게 문의해주세요.");
  }

  if (!hasMatchingEligibleTwoWeeksProfilePhotos(application)) {
    throw new HttpsError(
      "failed-precondition",
      `다음 매칭을 시작하려면 프로필 사진을 최소 ${TWOWEEKS_MIN_PROFILE_PHOTOS}장 등록해주세요. 단, 정책 적용 전에 이미 승인된 1~2장 프로필은 기존 승인 상태로 이용할 수 있습니다.`
    );
  }

  if (safeString(application?.reviewStatus) !== "approved" || safeString(application?.status) !== "approved") {
    throw new HttpsError("failed-precondition", "승인된 회원만 매칭을 다시 시작할 수 있습니다.");
  }
}

const setTwoWeeksMatchingAvailability = onCall(
  { region: REGION, timeoutSeconds: 60, memory: "256MiB" },
  async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "로그인이 필요합니다.");

    const data = request.data || {};
    const applicationId = safeString(data.applicationId);
    const action = safeString(data.action);

    if (!applicationId || !["pause", "resume"].includes(action)) {
      throw new HttpsError("invalid-argument", "매칭 상태 변경 정보가 올바르지 않습니다.");
    }

    await assertApplicationOwner(request, applicationId, { allowAdmin: false });

    const db = admin.firestore();
    const ref = db.collection("twoweeksApplications").doc(applicationId);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError("not-found", "신청 정보를 찾을 수 없습니다.");

    const application = { id: snap.id, ...snap.data() };

    await assertNoActiveMatch(db, application);

    const nowClient = new Date().toISOString();

    if (action === "resume") {
      assertCanResume(application);
      const batch = db.batch();
      const lastCompletedMatchId = safeString(application?.lastCompletedMatchId);
      const lastMutualContactMatchId = safeString(application?.lastMutualContactMatchId);
      const lastClosedContactMatchId = safeString(application?.lastClosedContactMatchId);
      const contactWasOpen =
        safeString(application?.contactOpenStatus) === "mutual_open" ||
        safeString(application?.nextRoundStatus) === "contact_connected";
      // 매칭 재개는 현재 연락처 노출만 닫습니다. 과거에 서로 연결됐다는 결과 이력은 지우지 않습니다.
      // 구버전에서 이미 재개되어 lastMutualContactMatchId가 삭제된 경우에는
      // lastClosedContactMatchId를 이용해 결과 스냅샷을 복원합니다.
      const contactMatchId =
        lastMutualContactMatchId ||
        lastClosedContactMatchId ||
        (contactWasOpen ? lastCompletedMatchId : "");
      const hadMutualConnection = Boolean(contactMatchId);

      batch.set(
        ref,
        {
          matchingStatus: "not_started",
          nextRoundStatus: "ready",
          matchingAvailability: "active",
          // Keep completed meeting history in twoweeksMatches and only clear
          // the finished application's transient proposal/schedule fields.
          currentProposal: admin.firestore.FieldValue.delete(),
          schedule: admin.firestore.FieldValue.delete(),
          scheduleStatus: "not_started",
          meetingStatus: "not_started",
          photoRevealStatus: "hidden",
          matchingPauseReason: admin.firestore.FieldValue.delete(),
          ...(hadMutualConnection ? { lastMutualContactMatchId: contactMatchId } : {}),
          ...(contactWasOpen
            ? {
                contactOpenStatus: "hidden",
                lastClosedContactMatchId: contactMatchId || lastCompletedMatchId || "",
                contactClosedAt: admin.firestore.FieldValue.serverTimestamp(),
                contactClosedAtClient: nowClient,
              }
            : {}),
          resumedAt: admin.firestore.FieldValue.serverTimestamp(),
          resumedAtClient: nowClient,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      if (lastCompletedMatchId) {
        batch.set(
          db.collection("twoweeksMatches").doc(lastCompletedMatchId),
          {
            nextRoundRequests: {
              [applicationId]: {
                applicationId,
                matchId: lastCompletedMatchId,
                preference: "resume_matching",
                status: "queued",
                availabilityUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
                availabilityUpdatedAtClient: nowClient,
                processedBy: "user_matching_availability",
              },
            },
            ...(hadMutualConnection && contactMatchId === lastCompletedMatchId
              ? {
                  connectionOutcome: {
                    status: "mutual_connected",
                    mutualContactConsent: true,
                    determinedAt: admin.firestore.FieldValue.serverTimestamp(),
                    determinedAtClient: nowClient,
                    source: "matching_resume_backfill",
                  },
                }
              : {}),
            ...(contactWasOpen && contactMatchId === lastCompletedMatchId
              ? {
                  contactVisibilityByApplicationId: {
                    [applicationId]: {
                      status: "hidden",
                      reason: "matching_resumed",
                      closedAt: admin.firestore.FieldValue.serverTimestamp(),
                      closedAtClient: nowClient,
                    },
                  },
                }
              : {}),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      if (hadMutualConnection && contactMatchId !== lastCompletedMatchId) {
        batch.set(
          db.collection("twoweeksMatches").doc(contactMatchId),
          {
            connectionOutcome: {
              status: "mutual_connected",
              mutualContactConsent: true,
              determinedAt: admin.firestore.FieldValue.serverTimestamp(),
              determinedAtClient: nowClient,
              source: "matching_resume_backfill",
            },
            ...(contactWasOpen
              ? {
                  contactVisibilityByApplicationId: {
                    [applicationId]: {
                      status: "hidden",
                      reason: "matching_resumed",
                      closedAt: admin.firestore.FieldValue.serverTimestamp(),
                      closedAtClient: nowClient,
                    },
                  },
                }
              : {}),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      await batch.commit();
      return { ok: true, action, matchingStatus: "not_started", nextRoundStatus: "ready" };
    }

    const blockedPauseStatuses = new Set(["refund_requested", "refunded", "feedback_overdue", "admin_review", "top_up_required", "sanction_restricted"]);
    if (blockedPauseStatuses.has(safeString(application?.nextRoundStatus))) {
      throw new HttpsError("failed-precondition", "현재는 운영 확인 또는 예치금 처리가 먼저 필요합니다.");
    }

    const batch = db.batch();
    batch.set(
      ref,
      {
        matchingStatus: "paused",
        nextRoundStatus: "user_paused",
        matchingAvailability: "paused",
        matchingPauseReason: "user_choice",
        pausedAt: admin.firestore.FieldValue.serverTimestamp(),
        pausedAtClient: nowClient,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    const lastCompletedMatchId = safeString(application?.lastCompletedMatchId);
    if (lastCompletedMatchId) {
      batch.set(
        db.collection("twoweeksMatches").doc(lastCompletedMatchId),
        {
          nextRoundRequests: {
            [applicationId]: {
              applicationId,
              matchId: lastCompletedMatchId,
              preference: "pause_until_resume",
              status: "user_paused",
              availabilityUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
              availabilityUpdatedAtClient: nowClient,
              processedBy: "user_matching_availability",
            },
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    await batch.commit();
    return { ok: true, action, matchingStatus: "paused", nextRoundStatus: "user_paused" };
  }
);

module.exports = { setTwoWeeksMatchingAvailability };
