const admin = require("firebase-admin");
const { onDocumentUpdated } = require("firebase-functions/v2/firestore");
const logger = require("firebase-functions/logger");
const {
  isParticipationEligible: isDepositEligible,
} = require("./twoWeeksDepositPolicy");
const { isMatchingRestricted } = require("./twoWeeksSanctionPolicy");
const { getTwoWeeksFeedbacks } = require("./twoWeeksFeedbackPrivateStore");


if (!admin.apps.length) {
  admin.initializeApp();
}

const REGION = "asia-northeast3";

function getParticipantIds(match = {}) {
  return [match.maleApplicationId, match.femaleApplicationId].filter(Boolean);
}

function getContinueMeetingIntent(feedback = {}) {
  return String(feedback?.continueMeetingIntent || feedback?.meetAgainIntent || "");
}

function hasContactShareConsent(feedback = {}) {
  if (feedback?.meetingResult !== "met") return false;
  const intent = getContinueMeetingIntent(feedback);

  if (typeof feedback?.contactShareConsent === "boolean") {
    return intent === "yes" && feedback.contactShareConsent;
  }

  // 기존 피드백은 '재만남 희망 시 연락처 공개' 안내 아래 수집되어 호환 처리합니다.
  return intent === "yes";
}

function makeFeedbackSummary(feedbacks = {}) {
  const list = Object.values(feedbacks || {}).filter(Boolean);
  const issueList = list.filter((item) => item.meetingResult && item.meetingResult !== "met");
  const metList = list.filter((item) => item.meetingResult === "met");
  const continueList = list.filter((item) => getContinueMeetingIntent(item) === "yes");
  const mutualContactConsent = list.length >= 2 && list.every((item) => hasContactShareConsent(item));

  return {
    submittedCount: list.length,
    metCount: metList.length,
    issueCount: issueList.length,
    continueMeetingCount: continueList.length,
    needsAdminReview: issueList.length > 0,
    mutualInterest: mutualContactConsent,
    mutualContactConsent,
    discomfortCount: list.filter((item) => item.meetingMood === "uncomfortable").length,
    lastSubmittedAtClient:
      list
        .map((item) => String(item.submittedAtClient || ""))
        .filter(Boolean)
        .sort()
        .pop() || "",
  };
}

function getFeedbackStatus(feedbacks = {}) {
  const summary = makeFeedbackSummary(feedbacks);
  if (summary.needsAdminReview) return "issue_reported";
  if (summary.submittedCount >= 2) return "completed";
  if (summary.submittedCount >= 1) return "partial";
  return "waiting";
}

// 이전 회차의 늦은 피드백 이벤트가 새 회차의 currentProposal과 상태를 지우지 않도록 보호합니다.
function canProcessFeedbackForMatch(application = {}, matchId = "") {
  if (!matchId) return false;
  const activeId = String(application?.currentProposal?.matchId || "").trim();
  if (activeId) return activeId === matchId;
  const lastCompleted = String(application?.lastCompletedMatchId || "").trim();
  return !lastCompleted || lastCompleted === matchId;
}

function getCommonPostMeetingPatch({ matchId = "", nowClient = "" }) {
  const deleteField = admin.firestore.FieldValue.delete();
  return {
    currentProposal: deleteField,
    schedule: deleteField,
    scheduleStatus: "not_started",
    meetingStatus: "not_started",
    photoRevealStatus: "hidden",
    lastCompletedMatchId: matchId,
    lastCompletedAt: admin.firestore.FieldValue.serverTimestamp(),
    lastCompletedAtClient: nowClient,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
}

function buildPostMeetingPatch({ application = {}, matchId = "", nowClient = "", mutualContactConsent = false, paidMember = false }) {
  const common = getCommonPostMeetingPatch({ matchId, nowClient });

  if (!paidMember && !isDepositEligible(application.deposit || {})) {
    return {
      ...common,
      matchingStatus: "paused",
      nextRoundStatus: "top_up_required",
      matchingAvailability: "paused",
      matchingPauseReason: "top_up_required",
    };
  }

  if (isMatchingRestricted(application)) {
    return {
      ...common,
      matchingStatus: "paused",
      nextRoundStatus: "sanction_restricted",
      matchingAvailability: "paused",
      matchingPauseReason: "sanction_restricted",
    };
  }

  // 상호 연락처 공개가 성립한 경우에만 새 매칭을 잠시 멈춥니다.
  if (mutualContactConsent) {
    return {
      ...common,
      matchingStatus: "paused",
      nextRoundStatus: "contact_connected",
      matchingAvailability: "paused",
      matchingPauseReason: "mutual_contact",
      pausedAt: admin.firestore.FieldValue.serverTimestamp(),
      pausedAtClient: nowClient,
    };
  }

  // 그 외 정상 만남은 다음 매칭 후보풀로 자동 복귀합니다.
  return {
    ...common,
    matchingStatus: "not_started",
    nextRoundStatus: "ready",
    matchingAvailability: "active",
    matchingPauseReason: admin.firestore.FieldValue.delete(),
  };
}

function getPostMeetingRequestStatus(application = {}, mutualContactConsent = false, paidMember = false) {
  if (!paidMember && !isDepositEligible(application.deposit || {})) return "top_up_required";
  if (isMatchingRestricted(application)) return "sanction_restricted";
  return mutualContactConsent ? "contact_connected" : "queued";
}

async function pauseParticipantsForAdminReview({ db, participantIds = [], matchId = "", nowClient = "", paidPolicy = false }) {
  const deleteField = admin.firestore.FieldValue.delete();
  return db.runTransaction(async (tx) => {
    const refs = participantIds.map((id) => db.collection("twoweeksApplications").doc(id));
    const snaps = await Promise.all(refs.map((ref) => tx.get(ref)));
    let count = 0;
    refs.forEach((ref, index) => {
      const snap = snaps[index];
      if (!snap.exists || !canProcessFeedbackForMatch(snap.data(), matchId)) return;
      tx.set(ref, {
        currentProposal: deleteField,
        schedule: deleteField,
        matchingStatus: "paused",
        scheduleStatus: "not_started",
        meetingStatus: "not_started",
        photoRevealStatus: "hidden",
        nextRoundStatus: "admin_review",
        matchingAvailability: "paused",
        matchingPauseReason: "no_show_review",
        // An unverified meeting/no-show is not a completed NORMAL meeting.
        // Keep first-normal-meeting benefits available until an operator rules.
        ...(paidPolicy ? {lastReviewedIssueMatchId:matchId} : {
          lastCompletedMatchId:matchId,
          lastCompletedAt:admin.firestore.FieldValue.serverTimestamp(),
          lastCompletedAtClient:nowClient,
        }),
        pausedAt: admin.firestore.FieldValue.serverTimestamp(),
        pausedAtClient: nowClient,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      count += 1;
    });
    return count;
  });
}

exports.processTwoWeeksCompletedFeedback = onDocumentUpdated(
  {
    region: REGION,
    document: "twoweeksMatches/{matchId}",
    timeoutSeconds: 120,
    memory: "256MiB",
  },
  async (event) => {
    const before = event.data?.before?.data() || {};
    const after = event.data?.after?.data() || {};
    const matchId = event.params.matchId;
    const participantIds = getParticipantIds(after);
    const db = admin.firestore();
    const feedbacks = await getTwoWeeksFeedbacks(db, matchId, after);
    const summary = makeFeedbackSummary(feedbacks);
    const terminalNoShowReview = new Set([
      "no_show_confirmed",
      "self_no_show_confirmed",
      "no_show_dismissed",
      "no_penalty_rematch",
    ]).has(String(after.noShowReviewStatus || ""));
    const feedbackStatus = terminalNoShowReview ? "reviewed" : getFeedbackStatus(feedbacks);
    const nowClient = new Date().toISOString();

    if (participantIds.length !== 2) return null;

    const beforeSignature = participantIds
      .map((id) => `${id}:${String(before.feedbackSubmissions?.[id]?.submittedAtClient || before.feedbacks?.[id]?.submittedAtClient || "")}`)
      .join("|");
    const afterSignature = participantIds
      .map((id) => `${id}:${String(after.feedbackSubmissions?.[id]?.submittedAtClient || feedbacks?.[id]?.submittedAtClient || "")}`)
      .join("|");
    const feedbackChanged = beforeSignature !== afterSignature;

    const terminalFeedbackStatus = String(after.feedbackStatus || "");
    const feedbackTimeoutProcessed = terminalFeedbackStatus === "timeout_processed";
    const canonicalNeedsWrite =
      !feedbackTimeoutProcessed &&
      (String(after.feedbackStatus || "") !== feedbackStatus ||
        Number(after.feedbackSummary?.submittedCount || 0) !== summary.submittedCount ||
        Boolean(after.feedbackSummary?.needsAdminReview) !== summary.needsAdminReview ||
        Boolean(after.feedbackSummary?.mutualContactConsent) !== summary.mutualContactConsent ||
        Number(after.feedbackSummary?.discomfortCount || 0) !== summary.discomfortCount);

    const matchRef = event.data.after.ref;

    if (canonicalNeedsWrite) {
      await matchRef.set(
        {
          feedbackStatus,
          feedbackSummary: summary,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    if (!feedbackChanged) return null;

    // 이미 관리자 판정이 끝난 노쇼/불참 건은 뒤늦은 피드백으로 다시 일시정지시키지 않습니다.
    if (summary.needsAdminReview && terminalNoShowReview) return null;

    // 노쇼/불참 신고가 접수되는 즉시 양쪽 모두 자동 다음 매칭을 멈추고 관리자 판정을 기다립니다.
    if (summary.needsAdminReview) {
      await Promise.all([
        pauseParticipantsForAdminReview({ db, participantIds, matchId, nowClient,
          paidPolicy: after.pricingPolicySnapshot?.version === 'twoweeks_billing_2026_11_v1' }),
        matchRef.set(
          {
            nextRoundLifecycleStatus: "admin_review",
            nextRoundRequests: Object.fromEntries(
              participantIds.map((applicationId) => [
                applicationId,
                {
                  ...(after.nextRoundRequests?.[applicationId] || {}),
                  applicationId,
                  matchId,
                  preference: "admin_review",
                  status: "admin_review",
                  processedAt: admin.firestore.FieldValue.serverTimestamp(),
                  processedAtClient: nowClient,
                  processedBy: "feedback_lifecycle_issue",
                },
              ])
            ),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        ),
      ]);
      return null;
    }

    const bothSubmitted = participantIds.every((applicationId) => Boolean(feedbacks[applicationId]));
    const bothMet = bothSubmitted && participantIds.every((applicationId) => feedbacks[applicationId]?.meetingResult === "met");
    if (!bothMet) return null;

    const allParticipantsProcessed = participantIds.every((applicationId) => {
      const request = after.nextRoundRequests?.[applicationId] || {};
      return Boolean(request.processedAtClient || request.processedByUid || request.processedBy);
    });
    if (allParticipantsProcessed) return null;

    const appliedCount = await db.runTransaction(async (tx) => {
      const latestMatchSnap = await tx.get(matchRef);
      if (!latestMatchSnap.exists) return 0;
      const latestMatch = latestMatchSnap.data() || {};
      if (latestMatch?.nextRoundLifecycleStatus === "processed") return 0;
      const refs = participantIds.map((applicationId) => db.collection("twoweeksApplications").doc(applicationId));
      const applicationSnaps = await Promise.all(refs.map((ref) => tx.get(ref)));

      const applications = Object.fromEntries(
      applicationSnaps
        .filter((snap) => snap.exists)
        .map((snap) => [snap.id, { id: snap.id, ...snap.data() }])
    );

    // Reserve one of 20 manual gift vouchers when a verified external-platform
    // female finishes her first NORMAL meeting and submits private feedback.
    // The voucher is NEVER sent automatically; the operator marks it paid.
    const femaleId=latestMatch.femaleApplicationId;
    const female=applications[femaleId];
    const femaleSnapshot=latestMatch.pricingPolicySnapshot?.members?.[femaleId];
    const external=female?.billingBenefits?.externalFirstMeeting || {};
    const giftEligible=Boolean(female && femaleSnapshot?.policyVersion === "twoweeks_billing_2026_11_v1" &&
      femaleSnapshot.externalOnly !== true && femaleSnapshot.feeSource === "external_paid" && external.status === "reserved" &&
      external.reservedMatchId === matchId && !external.usedMatchId &&
      !female.lastCompletedMatchId && feedbacks[femaleId]?.meetingResult === "met");
    const giftRef=db.collection("twoweeksGiftVoucherClaims").doc(femaleId);
    const campaignRef=db.collection("twoweeksGiftVoucherCampaigns").doc("external_first_meeting_2026");
    const giftSnap=giftEligible ? await tx.get(giftRef) : null;
    const campaignSnap=giftEligible ? await tx.get(campaignRef) : null;
    if (giftEligible && !giftSnap.exists) {
      const count=Number(campaignSnap?.data()?.reservedCount || 0);
      if (!Number.isInteger(count) || count<0 || count>20) throw new Error("GIFT_CAMPAIGN_COUNTER_INVALID");
      if (count<20) {
        tx.set(giftRef,{applicationId:femaleId,matchId,amount:10000,sequence:count+1,
          status:"pending",campaignId:"external_first_meeting_2026",completedAtClient:nowClient,
          completedAt:admin.firestore.FieldValue.serverTimestamp()});
        tx.set(campaignRef,{reservedCount:count+1,limit:20,amountPerPerson:10000,
          updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
        tx.update(db.collection("twoweeksApplications").doc(femaleId), {
          "billingBenefits.giftVoucher":{status:"pending",matchId,amount:10000,sequence:count+1}
        });
      }
    }

    let appliedCount = 0;
    const nextRoundRequests = {};
    const existingConnectionOutcome = latestMatch?.connectionOutcome || {};
    const connectionOutcomePatch = existingConnectionOutcome?.status
      ? {}
      : {
          connectionOutcome: {
            status: summary.mutualContactConsent ? "mutual_connected" : "not_connected",
            mutualContactConsent: summary.mutualContactConsent === true,
            determinedAt: admin.firestore.FieldValue.serverTimestamp(),
            determinedAtClient: nowClient,
            source: "feedback_lifecycle",
          },
        };

    participantIds.forEach((applicationId) => {
      const application = applications[applicationId];
      const feedback = feedbacks[applicationId];
      const existingRequest = latestMatch.nextRoundRequests?.[applicationId] || {};
      const alreadyProcessed = Boolean(
        existingRequest.processedAtClient || existingRequest.processedByUid || existingRequest.processedBy
      );
      if (!application || !feedback || alreadyProcessed || !canProcessFeedbackForMatch(application, matchId)) return;
      appliedCount += 1;

      const memberSnapshot=latestMatch.pricingPolicySnapshot?.members?.[applicationId] || {};
      const paidMember=memberSnapshot.policyVersion === "twoweeks_billing_2026_11_v1";
      const feePatch=paidMember ? require('./twoWeeksBillingLifecycle').finalizeMeetingFee(application, matchId, memberSnapshot,
        admin.firestore.FieldValue, nowClient) : {};
      const patch = buildPostMeetingPatch({
        application,
        matchId,
        nowClient,
        mutualContactConsent: summary.mutualContactConsent,
        paidMember,
      });
      const requestStatus = getPostMeetingRequestStatus(application, summary.mutualContactConsent, paidMember);

      const applicationRef = db.collection("twoweeksApplications").doc(applicationId);
      if (Object.keys(feePatch).length) tx.update(applicationRef, feePatch);
      tx.set(
        applicationRef,
        {
          ...patch,
          ...(summary.mutualContactConsent
            ? {
                contactOpenStatus: "mutual_open",
                lastMutualContactMatchId: matchId,
              }
            : {}),
          lastFeedback: {
            matchId,
            status: "completed",
            meetingResult: feedback.meetingResult || "",
            continueMeetingIntent: getContinueMeetingIntent(feedback),
            contactShareConsent: hasContactShareConsent(feedback),
            meetingMood: feedback.meetingMood || "",
            discomfortReasons: Array.isArray(feedback.discomfortReasons) ? feedback.discomfortReasons : [],
            submittedAtClient: feedback.submittedAtClient || "",
          },
        },
        { merge: true }
      );

      nextRoundRequests[applicationId] = {
        ...existingRequest,
        applicationId,
        matchId,
        preference: summary.mutualContactConsent ? "mutual_contact_pause" : "auto_next_matching",
        status: requestStatus,
        processedAt: admin.firestore.FieldValue.serverTimestamp(),
        processedAtClient: nowClient,
        processedBy: "feedback_lifecycle",
      };
    });

    tx.set(
      matchRef,
      {
        feedbackStatus: "completed",
        feedbackSummary: summary,
        ...connectionOutcomePatch,
        ...(summary.mutualContactConsent
          ? {
              contactOpenStatus: "mutual_open",
              contactOpenedAt: admin.firestore.FieldValue.serverTimestamp(),
              contactOpenedAtClient: nowClient,
            }
          : {}),
        nextRoundRequests: { ...(latestMatch.nextRoundRequests || {}), ...nextRoundRequests },
        nextRoundLifecycleStatus: "processed",
        nextRoundProcessedAt: admin.firestore.FieldValue.serverTimestamp(),
        nextRoundProcessedAtClient: nowClient,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return appliedCount;
    });

    logger.info("[TwoWeeksFeedbackLifecycle] post meeting processed", {
      appliedCount,
      matchId,
      participantIds,
      mutualContactConsent: summary.mutualContactConsent,
      nextMode: summary.mutualContactConsent ? "paused_after_contact" : "auto_next_matching",
    });

    return null;
  }
);

exports.__test = { canProcessFeedbackForMatch };
