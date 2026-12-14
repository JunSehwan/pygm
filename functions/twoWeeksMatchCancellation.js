const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const axios = require("axios");
const CryptoJS = require("crypto-js");
const { sendTwoWeeksAdminSms } = require("./twoWeeksAdminSms");
const { assertApplicationOwner } = require("./twoWeeksCallerAuth");
const { isReservedTwoWeeksTestPhone } = require("./twoWeeksTestAuth");
const {
  DEFAULT_DEPOSIT_AMOUNT,
  getBalance,
  getRequiredBalance,
  isDepositWaived,
  isParticipationEligible,
} = require("./twoWeeksDepositPolicy");
const { recommendSanction } = require("./twoWeeksSanctionPolicy");
const {releaseReservationFields} = require("./twoWeeksBillingLifecycle");
const {POLICY_VERSION, cancellationAssessment} = require("./twoWeeksBillingPolicy");


if (!admin.apps.length) {
  admin.initializeApp();
}

const REGION = "asia-northeast3";

// Maximum deductions are amounts, not a percentage of the member's deposit.
// No-show deductions are only made after separate administrator review.
const CANCELLATION_POLICY = {
  beforeScheduleConfirmed: { amount: 0, code: "before_schedule_confirmed", label: "최종 일정·장소 확정 전 취소" },
  earlyCancellation: { amount: 0, code: "early_cancellation", label: "만남 시작 24시간 전까지 취소" },
  sameDay: { amount: 10000, code: "same_day", label: "만남 시작 24시간 미만 취소" },
};

function safeString(value = "") {
  return String(value || "").trim();
}

function onlyDigits(value = "") {
  return String(value || "").replace(/[^0-9]/g, "");
}

function getPhone(application = {}) {
  return onlyDigits(
    application?.basic?.phoneNormalized ||
      application?.basic?.phone ||
      application?.phoneIdentityVerification?.phone ||
      application?.phone ||
      ""
  );
}

function getName(application = {}) {
  return safeString(application?.basic?.name || application?.basic?.nickname || "신청자");
}

function isQaApplication(application = {}) {
  return application?.testMode === true ||
    application?.phoneIdentityVerification?.provider === "TEST_OTP" ||
    isReservedTwoWeeksTestPhone(getPhone(application));
}

function isDepositEligible(application = {}) {
  return isParticipationEligible(application?.deposit || {});
}

function getFinalMeeting(match = {}) {
  return match?.finalMeeting || match?.schedule?.finalMeeting || {};
}

function getMeetingStartMs(match = {}) {
  const finalMeeting = getFinalMeeting(match);
  const value =
    finalMeeting?.startAtClient ||
    finalMeeting?.finalTimeChoice?.startAtClient ||
    finalMeeting?.timeChoice?.startAtClient ||
    finalMeeting?.selectedChoice?.startAtClient ||
    match?.schedule?.finalTimeChoice?.startAtClient ||
    "";
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.toDate === "function") return value.toDate().getTime();
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  if (typeof value === "number") return value;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

// The two application documents are authoritative. A stale match must not
// erase a newer proposal or its deposit/meeting state on either account.
function assertCurrentCancellationPair(match, viewer, counterpart, matchId) {
  const participants = [match?.maleApplicationId, match?.femaleApplicationId].filter(Boolean);
  if (participants.length !== 2 || participants[0] === participants[1] ||
      !participants.includes(viewer?.id) || !participants.includes(counterpart?.id)) {
    throw new HttpsError("failed-precondition", "매칭 참여자 정보가 변경되었습니다. 운영자에게 문의해주세요.");
  }
  if (viewer?.currentProposal?.matchId !== matchId || counterpart?.currentProposal?.matchId !== matchId) {
    throw new HttpsError("failed-precondition", "현재 진행 중인 만남이 변경되었습니다. 신청현황을 새로고침해주세요.");
  }
  if ([viewer, counterpart].some((app) => app?.status === "withdrawn" || app?.withdrawal?.status === "completed")) {
    throw new HttpsError("failed-precondition", "탈퇴 처리된 신청자가 포함되어 운영자 확인이 필요합니다.");
  }
}


function withRequiredBalance(policy = {}, requiredBalance = DEFAULT_DEPOSIT_AMOUNT) {
  const safeRequired = Math.max(0, Number(requiredBalance) || 0);
  return { ...policy, amount: Math.min(safeRequired, Number(policy.amount || 0)) };
}

function getCancellationPolicy(match = {}, nowMs = Date.now(), requiredBalance = DEFAULT_DEPOSIT_AMOUNT) {
  const status = safeString(match?.status || "");
  const scheduleStatus = safeString(match?.scheduleStatus || match?.schedule?.status || "");
  const meetingStartMs = getMeetingStartMs(match);
  const confirmed = status === "confirmed" || scheduleStatus === "confirmed" ||
    Boolean(match?.finalMeeting || match?.schedule?.finalMeeting);
  if (!confirmed) return withRequiredBalance(CANCELLATION_POLICY.beforeScheduleConfirmed, requiredBalance);
  if (!meetingStartMs) return withRequiredBalance(CANCELLATION_POLICY.earlyCancellation, requiredBalance);
  if (nowMs >= meetingStartMs) {
    return { amount: 0, code: "meeting_started", label: "만남 시작 후 취소는 운영자 확인 필요" };
  }
  if (meetingStartMs - nowMs >= 24 * 60 * 60 * 1000) {
    return withRequiredBalance(CANCELLATION_POLICY.earlyCancellation, requiredBalance);
  }
  return withRequiredBalance(CANCELLATION_POLICY.sameDay, requiredBalance);
}

function isCancellable(match = {}) {
  const matchStatus = safeString(match?.status || "");
  const scheduleStatus = safeString(match?.scheduleStatus || match?.schedule?.status || "");

  if (["cancelled", "canceled", "completed", "failed", "declined", "proposal_expired", "schedule_expired", "counterpart_expired"].includes(matchStatus)) {
    return false;
  }

  return (
    ["mutualAccepted", "confirmed"].includes(matchStatus) ||
    ["ready", "waiting_counterpart", "needs_final_choice", "place_pending", "confirmed"].includes(scheduleStatus)
  );
}

async function sendLmsDirect({ to, message, subject = "투윅스 만남 취소 안내" }) {
  const phone = onlyDigits(to);
  if (!phone) return { status: "skipped", reason: "NO_PHONE" };

  const serviceId = process.env.NEXT_PUBLIC_NCP_SERVICE_ID;
  const accessKey = process.env.NEXT_PUBLIC_NCP_KEY;
  const secretKey = process.env.NEXT_PUBLIC_NCP_SECRET_KEY;
  const from = onlyDigits(process.env.NEXT_PUBLIC_MY_NUM || "");
  if (!serviceId || !accessKey || !secretKey || !from) return { status: "failed", reason: "MISSING_NCP_ENV" };

  const method = "POST";
  const urlPath = `/sms/v2/services/${serviceId}/messages`;
  const url = `https://sens.apigw.ntruss.com${urlPath}`;
  const timestamp = Date.now().toString();
  const hmac = CryptoJS.algo.HMAC.create(CryptoJS.algo.SHA256, secretKey);
  hmac.update(method);
  hmac.update(" ");
  hmac.update(urlPath);
  hmac.update("\n");
  hmac.update(timestamp);
  hmac.update("\n");
  hmac.update(accessKey);
  const signature = hmac.finalize().toString(CryptoJS.enc.Base64);

  try {
    const response = await axios.post(
      url,
      {
        type: "LMS",
        contentType: "COMM",
        countryCode: "82",
        from,
        subject: String(subject).slice(0, 40),
        content: message,
        messages: [{ to: phone }],
      },
      {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "x-ncp-iam-access-key": accessKey,
          "x-ncp-apigw-timestamp": timestamp,
          "x-ncp-apigw-signature-v2": signature,
        },
      }
    );
    return {
      status: "sent",
      providerRequestId: String(response?.data?.requestId || ""),
      sentAtClient: new Date().toISOString(),
    };
  } catch (error) {
    return { status: "failed", errorMessage: error.response?.data || error.message, failedAtClient: new Date().toISOString() };
  }
}

function formatWon(value = 0) {
  return `${Number(value || 0).toLocaleString("ko-KR")}원`;
}

const cancelTwoWeeksMatch = onCall(
  { region: REGION, timeoutSeconds: 120, memory: "256MiB" },
  async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "로그인이 필요합니다.");

    const data = request.data || {};
    const viewerApplicationId = safeString(data.viewerApplicationId);
    const matchId = safeString(data.matchId);
    const reason = safeString(data.reason).slice(0, 300);

    if (!viewerApplicationId || !matchId) {
      throw new HttpsError("invalid-argument", "취소할 만남 정보를 확인할 수 없습니다.");
    }

    await assertApplicationOwner(request, viewerApplicationId, { allowAdmin: false });

    const db = admin.firestore();
    const viewerRef = db.collection("twoweeksApplications").doc(viewerApplicationId);
    const matchRef = db.collection("twoweeksMatches").doc(matchId);

    const [viewerSnap, matchSnap] = await Promise.all([viewerRef.get(), matchRef.get()]);
    if (!viewerSnap.exists || !matchSnap.exists) throw new HttpsError("not-found", "만남 정보를 찾을 수 없습니다.");

    const viewer = { id: viewerSnap.id, ...viewerSnap.data() };
    const initialMatch = { id: matchSnap.id, ...matchSnap.data() };

    const participantIds = [initialMatch.maleApplicationId, initialMatch.femaleApplicationId].filter(Boolean);
    if (participantIds.length !== 2 || !participantIds.includes(viewerApplicationId)) {
      throw new HttpsError("permission-denied", "해당 만남의 참여자가 아닙니다.");
    }

    const counterpartApplicationId = participantIds.find((id) => id !== viewerApplicationId);
    const counterpartRef = db.collection("twoweeksApplications").doc(counterpartApplicationId);
    const nowClient = new Date().toISOString();
    let result = null;
    let notificationViewer = viewer;
    let notificationCounterpart = null;

    await db.runTransaction(async (tx) => {
      const [freshMatchSnap, freshViewerSnap, counterpartSnap] = await Promise.all([
        tx.get(matchRef),
        tx.get(viewerRef),
        tx.get(counterpartRef),
      ]);

      if (!freshMatchSnap.exists || !freshViewerSnap.exists || !counterpartSnap.exists) {
        throw new HttpsError("not-found", "만남 또는 참여자 정보를 찾을 수 없습니다.");
      }

      const match = { id: freshMatchSnap.id, ...freshMatchSnap.data() };
      const freshViewer = { id: freshViewerSnap.id, ...freshViewerSnap.data() };
      const counterpart = { id: counterpartSnap.id, ...counterpartSnap.data() };

      if (match?.cancellation?.status === "completed") {
        if (match.cancellation.byApplicationId === viewerApplicationId) {
          result = {
            ok: true,
            alreadyCancelled: true,
            reviewPending: match.cancellation.reviewStatus === 'pending',
            deductionAmount: Number(match.cancellation.deductionAmount || 0),
            balanceAfter: Number(match.cancellation.balanceAfter || 0),
            topUpRequiredAmount: Number(match.cancellation.topUpRequiredAmount || 0),
          };
          return;
        }
        throw new HttpsError("failed-precondition", "이미 취소 처리된 만남입니다.");
      }

      if (!isCancellable(match)) {
        throw new HttpsError("failed-precondition", "현재 단계에서는 만남 취소 처리를 할 수 없습니다.");
      }
      assertCurrentCancellationPair(match, freshViewer, counterpart, matchId);
      notificationViewer = freshViewer;
      notificationCounterpart = counterpart;

      const requiredBalance = isDepositWaived(freshViewer.deposit || {}) ? 0 :
        Math.min(20000, getRequiredBalance(freshViewer.deposit || {}));
      const depositWaived = isDepositWaived(freshViewer.deposit || {});
      const policy = getCancellationPolicy(match, Date.now(), requiredBalance);
      if (policy.code === "meeting_started") {
        throw new HttpsError("failed-precondition", "약속 시작 후에는 일반 취소가 아닌 운영자 확인이 필요합니다.");
      }
      // New paid-policy matches must NOT debit a deposit on a member's cancellation
      // request. This branch is dormant until a server-created, immutable match
      // snapshot with this exact policy version exists. Legacy flow is unchanged.
      if (match.pricingPolicySnapshot?.version === POLICY_VERSION &&
          match.pricingPolicySnapshot?.members?.[viewerApplicationId]?.policyVersion !== "legacy") {
        const memberSnapshot = match.pricingPolicySnapshot?.members?.[viewerApplicationId];
        const target = Number(memberSnapshot?.depositRequired);
        if (!memberSnapshot || !Number.isInteger(target) || target < 0 || target > 20000 ||
            !['male','female'].includes(String(memberSnapshot.gender || ''))) {
          throw new HttpsError('failed-precondition', '만남 당시 보증금 정책 기록이 없어 취소 금액 검토가 필요합니다.');
        }
        const waived = memberSnapshot.depositWaived === true;
        const expectedTarget = memberSnapshot.gender === 'male' ? 20000 : 10000;
        if ((!waived && target !== expectedTarget) || (waived && target !== 0)) {
          throw new HttpsError('failed-precondition','성별 보증금 정책 기록이 일치하지 않습니다.');
        }
        if (Number(freshViewer.deposit?.reviewHoldAmount || 0) > 0 || Number(freshViewer.deposit?.pendingDeductionAmount || 0) > 0) {
          throw new HttpsError('failed-precondition','이전 보증금 검토가 끝난 후 다시 요청해주세요.');
        }
        if (waived && target !== 0) throw new HttpsError('failed-precondition','보증금 면제 기록이 서로 일치하지 않습니다.');
        const assessment = cancellationAssessment({
          meetingStartMs:getMeetingStartMs(match), cancelledAtMs:Date.now(),
          confirmed: match.status === 'confirmed' || match.scheduleStatus === 'confirmed',
          depositRequired:target, depositWaived:waived,
        });
        const beforeBalance = getBalance(freshViewer.deposit || {});
        const holdAmount = Math.min(beforeBalance, assessment.potentialDeduction);
        const manuallyPaused = freshViewer.matchingAvailability === 'paused' &&
          ['user_paused','admin_override'].includes(String(freshViewer.matchingPauseReason || ''));
        // New billed-policy members may be introduced before they pay for the
        // next meeting. An old deposit balance cannot block a new proposal.
        const counterpartRestricted = ['admin_review','sanction_restricted','user_paused','refund_requested','refunded']
          .includes(String(counterpart.nextRoundStatus || ''));
        const counterpartCanReenter = !counterpartRestricted && counterpart.matchingAvailability !== 'paused';
        const field = admin.firestore.FieldValue;
        const del = field.delete();
        const viewerRelease = releaseReservationFields(freshViewer, matchId, field);
        if (Object.keys(viewerRelease).length) tx.update(viewerRef, viewerRelease);
        const counterpartRelease = releaseReservationFields(counterpart, matchId, field);
        if (Object.keys(counterpartRelease).length) tx.update(counterpartRef, counterpartRelease);
        tx.set(viewerRef, {
          currentProposal: del, schedule: del,
          matchingStatus:'paused',matchingAvailability:'paused',matchingPauseReason:'cancellation_review',
          nextRoundStatus:'admin_review',scheduleStatus:'cancelled',meetingStatus:'cancelled',
          deposit:{...(freshViewer.deposit || {}),reviewHoldAmount:holdAmount},
          lastCancelledMatchId:matchId,lastCancelledAt:admin.firestore.FieldValue.serverTimestamp(),lastCancelledAtClient:nowClient,
          updatedAt:admin.firestore.FieldValue.serverTimestamp(),
        },{merge:true});
        tx.set(counterpartRef, {
          currentProposal:del,schedule:del,
          matchingStatus:counterpartCanReenter?'not_started':'paused',
          scheduleStatus:'not_started',meetingStatus:'not_started',
          nextRoundStatus:counterpartCanReenter?'ready':counterpartRestricted?counterpart.nextRoundStatus:'user_paused',
          lastCounterpartCancellation:{matchId,byApplicationId:viewerApplicationId,atClient:nowClient},
          updatedAt:admin.firestore.FieldValue.serverTimestamp(),
        },{merge:true});
        tx.set(matchRef,{
          status:'cancelled',scheduleStatus:'cancelled',meetingStatus:'cancelled',
          cancellation:{status:'completed',reviewStatus:'pending',byApplicationId:viewerApplicationId,
            counterpartApplicationId,policyVersion:POLICY_VERSION,policyCode:assessment.reason,
            potentialDeduction:assessment.potentialDeduction,holdAmount,
            deductionAmount:0,balanceBefore:beforeBalance,balanceAfter:beforeBalance,
            depositRequired:target,depositWaived:waived,
            wasManuallyPaused:manuallyPaused,reason,
            cancelledAt:admin.firestore.FieldValue.serverTimestamp(),cancelledAtClient:nowClient},
          updatedAt:admin.firestore.FieldValue.serverTimestamp(),
        },{merge:true});
        result={ok:true,reviewPending:true,deductionAmount:0,policyAmount:assessment.potentialDeduction,
          policyCode:assessment.reason,policyLabel:'관리자 취소 사유 검토 대기',
          balanceAfter:beforeBalance,topUpRequiredAmount:0,counterpartApplicationId};
        return;
      }
      const beforeBalance = getBalance(freshViewer.deposit || {});
      const actualDeduction = Math.min(beforeBalance, policy.amount);
      const balanceAfter = Math.max(0, beforeBalance - actualDeduction);
      const topUpRequiredAmount = Math.max(0, requiredBalance - balanceAfter);
      const firstPaymentNotRequested =
        policy.amount === 0 && Number(freshViewer.deposit?.totalDeposited || 0) === 0 &&
        freshViewer.deposit?.status === "pending" &&
        Number(freshViewer.deposit?.totalDeducted || 0) === 0;
      const depositReady = depositWaived || topUpRequiredAmount === 0 || firstPaymentNotRequested;
      // A non-sanctioned member can receive a new proposal and replenish only
      // after mutual acceptance, while the deposit debt remains outstanding.
      const canReenterBeforeTopUp = policy.code === "same_day" && !depositWaived;
      const sameDaySanction = policy.code === "same_day"
        ? recommendSanction(freshViewer.sanctionSummary || {}, "same_day_cancel", Date.now())
        : null;
      const sanctionRestricted = Boolean(
        sameDaySanction && ["next_round_restricted", "restricted_until", "manual_review", "long_term_restricted"].includes(sameDaySanction.status)
      );
      const manuallyPaused = freshViewer.matchingAvailability === "paused" &&
        ["user_paused", "admin_override"].includes(String(freshViewer.matchingPauseReason || ""));
      const canReenter = !sanctionRestricted && !manuallyPaused && (depositReady || canReenterBeforeTopUp);
      const history = Array.isArray(freshViewer?.deposit?.history) ? freshViewer.deposit.history : [];
      const historyId = `cancel_${matchId}_${viewerApplicationId}`;
      const nextHistory = actualDeduction === 0 || history.some((item) => item?.id === historyId)
        ? history
        : [
            ...history,
            {
              id: historyId,
              type: "deduction",
              amount: actualDeduction,
              policyAmount: policy.amount,
              balanceAfter,
              reason: policy.code,
              note: `${policy.label} 만남 보증금 처리`,
              matchId,
              createdAtClient: nowClient,
            },
          ];

      // A paid-policy counterpart may top up the next meeting only after the
      // next mutual acceptance. Do not strand that member in an old top-up
      // state when a legacy participant cancels a mixed-cohort pairing.
      const counterpartPaid = match.pricingPolicySnapshot?.members?.[counterpartApplicationId]?.policyVersion === POLICY_VERSION;
      const counterpartRefundOpen = ['requested', 'pending', 'reviewing', 'approved', 'processing'].includes(
        String(counterpart.deposit?.refundRequest?.status || ''));
      const counterpartReady = (counterpartPaid && !counterpartRefundOpen &&
          !Number(counterpart.deposit?.reviewHoldAmount || 0) && !Number(counterpart.deposit?.pendingDeductionAmount || 0)) ||
        isDepositEligible(counterpart) ||
        (counterpart.deposit?.status === "pending" &&
          Number(counterpart.deposit?.totalDeposited || 0) === 0 &&
          Number(counterpart.deposit?.totalDeducted || 0) === 0);
      const counterpartRestricted = ["admin_review", "sanction_restricted", "user_paused", "refund_requested", "refunded"].includes(
        String(counterpart.nextRoundStatus || ""));
      const counterpartCanReenter = counterpartReady && !counterpartRestricted &&
        counterpart.matchingAvailability !== "paused";
      const deleteField = admin.firestore.FieldValue.delete();

      tx.set(
        viewerRef,
        {
          currentProposal: deleteField,
          schedule: deleteField,
          matchingStatus: canReenter ? "not_started" : "paused",
          scheduleStatus: "cancelled",
          meetingStatus: "cancelled",
          nextRoundStatus: sanctionRestricted ? "sanction_restricted" : manuallyPaused ? "user_paused" : canReenter ? "ready" : "top_up_required",
          matchingAvailability: canReenter ? "active" : "paused",
          matchingPauseReason: sanctionRestricted ? "sanction_restricted" : manuallyPaused ? freshViewer.matchingPauseReason : canReenter ? deleteField : "top_up_required",
          deposit: {
            ...(freshViewer.deposit || {}),
            amount: requiredBalance,
            requiredBalance,
            balance: balanceAfter,
            status: depositWaived ? "waived" : firstPaymentNotRequested ? "pending" : topUpRequiredAmount===0 ? "confirmed" : "topup_required",
            topUpRequiredAmount,
            participationEligible: depositWaived || topUpRequiredAmount===0,
            totalDeducted: Number(freshViewer?.deposit?.totalDeducted || 0) + actualDeduction,
            history: nextHistory,
            ...(actualDeduction > 0 ? {
              lastDeductionAmount: actualDeduction,
              lastDeductionReason: policy.code,
              lastDeductedAt: admin.firestore.FieldValue.serverTimestamp(),
              lastDeductedAtClient: nowClient,
            } : {}),
          },
          lastCancelledMatchId: matchId,
          lastCancelledAt: admin.firestore.FieldValue.serverTimestamp(),
          lastCancelledAtClient: nowClient,
          ...(sameDaySanction
            ? {
                sanctionSummary: {
                  ...(freshViewer.sanctionSummary || {}),
                  ...sameDaySanction,
                  ...(sameDaySanction.restrictedUntilMs
                    ? { restrictedUntil: admin.firestore.Timestamp.fromMillis(sameDaySanction.restrictedUntilMs) }
                    : {}),
                  lastType: "same_day_cancel",
                  lastMatchId: matchId,
                  lastMemo: reason,
                  lastHandledByUid: "system_same_day_cancel",
                  lastHandledAt: admin.firestore.FieldValue.serverTimestamp(),
                  lastHandledAtClient: nowClient,
                },
              }
            : {}),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const counterpartRelease = releaseReservationFields(counterpart, matchId, admin.firestore.FieldValue);
      if (counterpartPaid) counterpartRelease["billingBenefits.lastPaidPolicyVersion"] = POLICY_VERSION;
      if (Object.keys(counterpartRelease).length) tx.update(counterpartRef, counterpartRelease);
      tx.set(
        counterpartRef,
        {
          currentProposal: deleteField,
          schedule: deleteField,
          matchingStatus: counterpartCanReenter ? "not_started" : "paused",
          scheduleStatus: "not_started",
          meetingStatus: "not_started",
          nextRoundStatus: !counterpartReady ? "top_up_required" : counterpartCanReenter
            ? "ready" : counterpartRestricted ? counterpart.nextRoundStatus : "user_paused",
          lastCounterpartCancellation: {
            matchId,
            byApplicationId: viewerApplicationId,
            atClient: nowClient,
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      tx.set(
        matchRef,
        {
          status: "cancelled",
          scheduleStatus: "cancelled",
          meetingStatus: "cancelled",
          cancellation: {
            status: "completed",
            byApplicationId: viewerApplicationId,
            counterpartApplicationId,
            policyCode: policy.code,
            policyLabel: policy.label,
            policyAmount: policy.amount,
            deductionAmount: actualDeduction,
            balanceBefore: beforeBalance,
            balanceAfter,
            topUpRequiredAmount,
            reason,
            cancelledAt: admin.firestore.FieldValue.serverTimestamp(),
            cancelledAtClient: nowClient,
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      if (sameDaySanction) {
        tx.set(db.collection("twoweeksSanctions").doc(`${viewerApplicationId}_same_day_${matchId}`), {
          applicationId: viewerApplicationId,
          type: "same_day_cancel",
          action: "record_same_day_cancel",
          matchId,
          occurredAt: admin.firestore.FieldValue.serverTimestamp(),
          occurredAtClient: nowClient,
          sanctionStatus: sameDaySanction.status,
          sanctionEndAt: sameDaySanction.restrictedUntilMs
            ? admin.firestore.Timestamp.fromMillis(sameDaySanction.restrictedUntilMs)
            : null,
          adminMemo: reason,
          appliedByUid: "system_same_day_cancel",
          exception: false,
        });
      }

      result = {
        ok: true,
        deductionAmount: actualDeduction,
        policyAmount: policy.amount,
        policyCode: policy.code,
        policyLabel: policy.label,
        balanceAfter,
        topUpRequiredAmount,
        counterpartApplicationId,
      };
    });

    if (!result || result.alreadyCancelled) return result || { ok: true };

    // Post-commit reads are only for SMS details. If they fail, use the
    // transaction snapshots rather than reporting a successful cancel as failed.
    let freshViewer = notificationViewer;
    let counterpart = notificationCounterpart || {};
    try {
      const [freshViewerSnap, counterpartSnap] = await Promise.all([viewerRef.get(), counterpartRef.get()]);
      if (freshViewerSnap.exists) freshViewer = { id: freshViewerSnap.id, ...freshViewerSnap.data() };
      if (counterpartSnap.exists) counterpart = { id: counterpartSnap.id, ...counterpartSnap.data() };
    } catch (error) {
      console.warn("[TwoWeeksCancellation] Post-commit application reload failed, using transaction snapshots:", error);
    }

    const viewerMessage = [
      "[투윅스] 만남 취소가 처리되었습니다.",
      `${getName(freshViewer)}님이 요청한 만남 취소가 반영되었습니다.`,
      result.reviewPending ? `보증금 차감 여부는 관리자 확인 후 결정됩니다. (예상 최대 ${formatWon(result.policyAmount)})` :
        result.deductionAmount > 0 ? `만남 보증금 차감: ${formatWon(result.deductionAmount)}` : "만남 보증금 차감 없음",
      `현재 잔액: ${formatWon(result.balanceAfter)}`,
      !result.reviewPending && result.topUpRequiredAmount > 0 ? `다음 매칭 참여 전 추가 예치: ${formatWon(result.topUpRequiredAmount)}` : "",
    ].filter(Boolean).join("\n");

    const counterpartMessage = [
      "[투윅스] 예정된 만남이 취소되었습니다.",
      `${getName(counterpart)}님, 상대방의 사정으로 이번 만남이 취소되었습니다.`,
      "회원님에게는 취소로 인한 예치금 차감이 없습니다.",
      "다음 매칭을 준비해드리겠습니다.",
    ].join("\n");

    const adminMessage = [
      "[투윅스] 만남 취소 처리",
      `취소자: ${getName(freshViewer)}`,
      `상대: ${getName(counterpart)}`,
      `구간: ${result.policyLabel}`,
      result.reviewPending ? `차감 심사 대기 (예상 최대 ${formatWon(result.policyAmount)}) / 잔액 ${formatWon(result.balanceAfter)}` :
        `차감: ${formatWon(result.deductionAmount)} / 잔액: ${formatWon(result.balanceAfter)}`,
      result.reviewPending ? "최종 차감은 관리자 승인 후 처리" :
        result.topUpRequiredAmount > 0 ? `추가예치 필요: ${formatWon(result.topUpRequiredAmount)}` : "추가예치 필요 없음",
      "상대방은 무차감으로 다음 매칭 상태로 복귀합니다.",
      `매칭ID: ${matchId}`,
    ].join("\n");

    // Cancellation is already committed. A SMS/provider or logging outage
    // must not turn a successful cancellation into a false failure or a retry.
    const sent = await Promise.allSettled([
      isQaApplication(freshViewer) ? Promise.resolve({ status: "test_skipped", reason: "QA_ACCOUNT" })
        : sendLmsDirect({ to: getPhone(freshViewer), message: viewerMessage }),
      isQaApplication(counterpart) ? Promise.resolve({ status: "test_skipped", reason: "QA_ACCOUNT" })
        : sendLmsDirect({ to: getPhone(counterpart), message: counterpartMessage }),
      sendTwoWeeksAdminSms({ subject: "투윅스 만남 취소", message: adminMessage }),
    ]);
    const smsResult = (entry) => entry.status === "fulfilled"
      ? entry.value || { status: "unknown" }
      : { status: "failed", reason: "NOTIFICATION_EXCEPTION" };
    const [viewerSms, counterpartSms, adminSms] = sent.map(smsResult);
    let notificationWarning = [viewerSms, counterpartSms, adminSms].some(
      (item) => item?.status === "failed"
    );
    try {
      await matchRef.set(
        {
          cancellationSms: {
            viewer: viewerSms,
            counterpart: counterpartSms,
            admin: adminSms,
            handledAtClient: new Date().toISOString(),
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      notificationWarning = true;
      console.error("[TwoWeeksCancellation] SMS result record failed:", error);
    }
    if (notificationWarning) {
      console.error("[TwoWeeksCancellation] One or more cancellation notices failed:", matchId);
    }
    return { ...result, notificationWarning };
  }
);

module.exports = {
  cancelTwoWeeksMatch,
  CANCELLATION_POLICY,
  formatWon,
  getBalance,
  getCancellationPolicy,
  getName,
  getPhone,
  getRequiredBalance,
  isCancellable,
  assertCurrentCancellationPair,
  getMeetingStartMs,
  isDepositEligible,
  sendLmsDirect,
};
