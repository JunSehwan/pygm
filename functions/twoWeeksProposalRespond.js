// 제안 응답과 신청서 상태를 하나의 서버 트랜잭션으로 반영합니다.
// 클라이언트가 보호된 matchingStatus/currentProposal 필드를 직접 변경하지 않습니다.
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { assertApplicationOwner } = require("./twoWeeksCallerAuth");
const { buildScheduleOpeningPatch } = require("./twoWeeksScheduleSubmission");
const { buildGate, fullyPaid } = require("./twoWeeksMeetingDepositGate");
const { buildDeclineReentryPatch } = require("./twoWeeksDeclineReentry");
const { getDeclineDecision, currentPairPointerMatches } = require("./twoWeeksProposalDecisionPolicy");

const { getProposalResponseDueMs, toMillis } = require("./twoWeeksSchedulePolicy");

if (!admin.apps.length) admin.initializeApp();

const TERMINAL = new Set([
  "declined", "failed", "expired", "proposal_expired", "schedule_expired",
  "counterpart_expired", "cancelled", "canceled", "completed", "withdrawn",
]);
const DECLINE_CODES = new Set([
  "photo_attraction", "basic_conditions", "values_direction",
  "lifestyle_profile", "personal_timing", "other",
]);

function validateDecline(input) {
  const code = String(input?.code || "").trim();
  const detail = String(input?.text || "").trim();
  if (!DECLINE_CODES.has(code) || (code === "other" && !detail)) {
    throw new HttpsError("invalid-argument", "거절 사유를 확인해주세요.");
  }
  return { code, text: code === "other" ? detail.slice(0, 300) : "" };
}

function pairInMatch(match, viewerId, candidateId) {
  return (match.maleApplicationId === viewerId && match.femaleApplicationId === candidateId) ||
    (match.femaleApplicationId === viewerId && match.maleApplicationId === candidateId);
}

function buildResponsePayload({ viewer, counterpart, matchId, response, order, now, due, reason }) {
  const stage = order === 2 ? "second_response" : "first_response";
  return {
    roundId: viewer.roundId || "",
    matchId,
    viewerApplicationId: viewer.id,
    candidateApplicationId: counterpart.id,
    viewerUid: viewer.uid || "",
    candidateUid: counterpart.uid || "",
    viewerGender: viewer.basic?.gender || "",
    candidateGender: counterpart.basic?.gender || "",
    response,
    status: response,
    responseOrder: order,
    responseStage: stage,
    responseDueDays: 2,
    responseDueAtClient: due ? new Date(due).toISOString() : "",
    respondedAt: admin.firestore.FieldValue.serverTimestamp(),
    respondedAtClient: now,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    policySnapshot: {
      proposalResponseDueDays: 2,
      scheduleSelectionDueDays: 2,
      contactOpenAfterMutualConnection: true,
      proposalStageContactPrivate: true,
      photoBlurredAtProposalStage: false,
      photoRevealAfterScheduleConfirmed: false,
      declineReasonPrivateToAdmin: true,
    },
    ...(reason ? { declineReasonSubmitted: true, declineStage: stage } : {}),
  };
}

async function recordTwoWeeksProposalResponse(request, db = admin.firestore()) {
  const payload = request.data || {};
  const viewerApplicationId = String(payload.viewerApplicationId || "").trim();
  const candidateApplicationId = String(payload.candidateApplicationId || "").trim();
  const matchId = String(payload.matchId || "").trim();
  const response = String(payload.response || "").trim();
  if (!viewerApplicationId || !candidateApplicationId || viewerApplicationId === candidateApplicationId ||
      !matchId || !["accepted", "declined"].includes(response)) {
    throw new HttpsError("invalid-argument", "매칭 응답 정보가 올바르지 않습니다.");
  }
  const reason = response === "declined" ? validateDecline(payload.declineReason) : null;
  await assertApplicationOwner(request, viewerApplicationId, { allowAdmin: false });

  const matchRef = db.collection("twoweeksMatches").doc(matchId);
  const viewerRef = db.collection("twoweeksApplications").doc(viewerApplicationId);
  const counterpartRef = db.collection("twoweeksApplications").doc(candidateApplicationId);
  const responseRef = db.collection("twoweeksProposalResponses").doc(`${viewerApplicationId}_${candidateApplicationId}`);
  const counterpartResponseRef = db.collection("twoweeksProposalResponses").doc(`${candidateApplicationId}_${viewerApplicationId}`);

  return db.runTransaction(async (tx) => {
    // Read the match and both responses in one batch before writing either response.
    const [matchSnap, viewerSnap, counterpartSnap, responseSnap, counterpartResponseSnap] = await tx.getAll(
      matchRef, viewerRef, counterpartRef, responseRef, counterpartResponseRef
    );
    if (!matchSnap.exists || !viewerSnap.exists || !counterpartSnap.exists) {
      throw new HttpsError("not-found", "매칭 또는 신청 정보를 찾을 수 없습니다.");
    }
    const match = matchSnap.data() || {};
    const viewer = { ...viewerSnap.data(), id: viewerSnap.id };
    const counterpart = { ...counterpartSnap.data(), id: counterpartSnap.id };
    if (!pairInMatch(match, viewerApplicationId, candidateApplicationId) ||
        !currentPairPointerMatches(viewer, matchId, candidateApplicationId) ||
        !currentPairPointerMatches(counterpart, matchId, viewerApplicationId) ||
        viewer.roundId !== counterpart.roundId ||
        (match.roundId && match.roundId !== viewer.roundId)) {
      throw new HttpsError("failed-precondition", "현재 진행 중인 소개가 아닙니다. 화면을 새로고침해주세요.");
    }
    if (viewer.status === "withdrawn" || counterpart.status === "withdrawn" ||
        viewer.reviewStatus !== "approved" || counterpart.reviewStatus !== "approved") {
      throw new HttpsError("failed-precondition", "지금은 이 소개에 응답할 수 없습니다.");
    }
    // 응답 문서 ID는 과거부터 두 신청자 ID만으로 구성됐습니다.
    // 테스트 초기화 후 동일한 두 사람을 다시 소개하면 기존 응답이 남을 수 있으므로
    // 현재 소개(matchId)에 속한 응답만 유효한 응답으로 인정합니다.
    const rawExisting = responseSnap.exists ? responseSnap.data() || {} : null;
    const rawOther = counterpartResponseSnap.exists ? counterpartResponseSnap.data() || {} : null;
    const existing = rawExisting?.matchId === matchId ? rawExisting : null;
    const other = rawOther?.matchId === matchId ? rawOther : null;
    if (existing?.response && existing.response !== response) {
      throw new HttpsError("already-exists", "이미 다른 응답이 저장된 소개입니다. 현황을 다시 확인해주세요.");
    }
    // 성공 응답을 받기 전에 연결이 끊긴 경우 같은 선택으로 다시 요청하면 안전하게 복구합니다.
    const alreadySubmitted = existing?.response === response;
    const lifecycleStatus = String(match.status || "");
    const scheduleStatus = String(match.scheduleStatus || "");
    // 이미 처리된 응답 재시도 시 확정 일정이나 종료 기록을 절대 이전 단계로 되돌리지 않습니다.
    if (alreadySubmitted && (
      TERMINAL.has(lifecycleStatus) ||
      ["confirmed", "completed", "deposit_pending", "ready", "waiting_counterpart", "needs_final_choice", "place_pending"].includes(scheduleStatus)
    )) {
      return {
        ok: true, matchId, response, responseOrder: existing.responseOrder || 1,
        bothAccepted: response === "accepted" && other?.response === "accepted",
        alreadySubmitted: true, progressed: true,
      };
    }
    if (!alreadySubmitted && (
      TERMINAL.has(String(match.status || "")) ||
      TERMINAL.has(String(match.proposalStatus || "")) ||
      TERMINAL.has(String(match.scheduleStatus || "")) ||
      TERMINAL.has(String(match.schedule?.status || "")) ||
      TERMINAL.has(String(viewer.currentProposal?.status || ""))
    )) {
      // 더 이상 유효하지 않은 매칭에 응답을 강제 저장하지 않습니다.
      // 원인 구분을 위한 상태 로그만 남기며 연락처/프로필 데이터는 기록하지 않습니다.
      console.warn("[TwoWeeksProposal] response blocked by current-match terminal state", {
        matchId, matchStatus: match.status || "", proposalStatus: match.proposalStatus || "",
        scheduleStatus: match.scheduleStatus || match.schedule?.status || "",
        applicantStatus: viewer.matchingStatus || "", currentProposalStatus: viewer.currentProposal?.status || "",
      });
      throw new HttpsError("failed-precondition", "소개 상태가 변경되어 수락할 수 없습니다. 화면을 새로고침한 뒤 최신 소개 현황을 확인해주세요.");
    }
    // 회원의 최상위 matchingStatus는 이전 회차 완료 상태가 늦게 반영될 수 있습니다.
    // 양쪽 currentProposal이 현재 matchId를 가리키고 현재 매칭 문서가 proposed인 경우
    // 지난 회차의 completed만을 근거로 수락을 거절하지 않습니다.
    // 반대로 현재 매칭이 proposed가 아닌데 신규 응답이 들어오면 처리하지 않습니다.
    if (!alreadySubmitted && (
      String(match.status || "") !== "proposed" ||
      !["", "proposed"].includes(String(match.proposalStatus || "")) ||
      !["", "proposed"].includes(String(viewer.currentProposal?.status || "")) ||
      !["", "proposed"].includes(String(counterpart.currentProposal?.status || ""))
    )) {
      throw new HttpsError("failed-precondition", "현재 소개가 응답 가능한 상태가 아닙니다. 최신 현황을 확인해주세요.");
    }
    const due = getProposalResponseDueMs(match) || toMillis(viewer.currentProposal?.responseDueAtClient);
    if (!alreadySubmitted && due && Date.now() >= due) {
      throw new HttpsError("deadline-exceeded", "제안 응답 기한이 지났습니다. 신청현황을 확인해주세요.");
    }
    if (match.proposalDecisionPolicy !== "independent_until_both_or_deadline_v1" && other?.response === "declined" && response === "accepted") {
      throw new HttpsError("failed-precondition", "상대방 응답으로 이미 종료된 소개입니다.");
    }
    const independentDecision = match.proposalDecisionPolicy === "independent_until_both_or_deadline_v1";
    const decision = getDeclineDecision({ independentDecision, response, otherResponse: other?.response || "" });
    const declinedFinalized = decision.finalized;
    const bothAccepted = response === "accepted" && other?.response === "accepted";
    const order = existing?.responseOrder || (other?.response ? 2 : 1);
    // Read legacy activation before writes; new server-created proposals carry their own standard price version.
    const configSnap = bothAccepted
      ? await tx.get(db.collection('twoweeksSettings').doc('billingPolicy')) : null;
    const billingConfig = require('./twoWeeksBillingPolicy').billingConfigForMatch(
      configSnap?.exists ? configSnap.data() || {} : {}, match);
    const now = new Date().toISOString();
    const field = admin.firestore.FieldValue;
    if (reason && independentDecision && !alreadySubmitted) {
      const reasonLabels = { photo_attraction: "사진·외적 호감", basic_conditions: "기본 조건", values_direction: "가치관·장기 방향", lifestyle_profile: "직업·생활 조건", personal_timing: "개인 사정", other: "기타" };
      tx.set(db.collection("twoweeksProposalDeclineReasons").doc(`${matchId}_${viewerApplicationId}`), {
        matchId, responseId: `${viewerApplicationId}_${candidateApplicationId}`,
        roundId: match.roundId || "", declinedByApplicationId: viewerApplicationId,
        counterpartApplicationId: candidateApplicationId, reasonCode: reason.code,
        reasonLabel: reasonLabels[reason.code], reasonText: reason.text,
        responseOrder: order, declineStage: order === 2 ? "second_response" : "first_response",
        createdAt: field.serverTimestamp(), createdAtClient: now,
        updatedAt: field.serverTimestamp(), updatedAtClient: now,
      }, {merge:true});
    }
    if (!alreadySubmitted) {
      // 다른 matchId의 오래된 pair 응답은 새 소개의 응답으로 덮어씁니다.
      // 신규 응답을 쓰기 전에는 상대방의 구형 응답을 무시합니다.
      tx.set(responseRef, buildResponsePayload({ viewer, counterpart, matchId, response, order, now, due, reason }));
    }
    tx.update(viewerRef, {
      "currentProposal.candidateApplicationId": candidateApplicationId,
      "currentProposal.matchId": matchId,
      "currentProposal.response": response,
      "currentProposal.responseOrder": order,
      "currentProposal.respondedAt": existing?.respondedAt || field.serverTimestamp(),
      "currentProposal.respondedAtClient": existing?.respondedAtClient || now,
      ...(reason ? { "currentProposal.declineReasonSubmitted": true, "currentProposal.declineStage": order === 2 ? "second_response" : "first_response" } : {}),
      matchingStatus: bothAccepted ? "mutualAccepted" : declinedFinalized ? "declined" : response === "accepted" ? "accepted" : independentDecision ? "proposed" : "declined",
      ...(declinedFinalized || (response === "declined" && !independentDecision)
        ? { ...buildDeclineReentryPatch(viewer), "currentProposal.status": "declined", "currentProposal.outcome": response === "declined" ? "self_declined" : "counterpart_declined" } : {}),
      updatedAt: field.serverTimestamp(),
    });
    if (bothAccepted) {
      tx.update(counterpartRef, {
        matchingStatus: "mutualAccepted",
        "currentProposal.counterpartResponse": "accepted",
        "currentProposal.mutualAcceptedAt": field.serverTimestamp(),
        updatedAt: field.serverTimestamp(),
      });
      const male = viewer.basic?.gender === "male" ? viewer : counterpart;
      const female = viewer.basic?.gender === "female" ? viewer : counterpart;
      let billingPair;
      try {
        billingPair = require('./twoWeeksBillingLifecycle').prepareBillingPair(male, female, billingConfig, matchId);
      } catch (error) {
        console.warn('[TwoWeeksBilling] blocked ambiguous invoice',matchId,error?.message);
        throw new HttpsError('failed-precondition','결제 혜택 또는 요금 정보의 확인이 필요합니다. 운영자에게 문의해주세요.');
      }
      const gate = buildGate(male, female, now, billingPair);
      if (billingPair) {
        [male,female].forEach((participant,i)=>{
          const patch=require('./twoWeeksBillingLifecycle').reservationFields(participant,billingPair.prepared[i].quote,matchId);
          if (Object.keys(patch).length) tx.update(db.collection('twoweeksApplications').doc(participant.id),patch);
        });
      }
      const paid = fullyPaid(gate);
      tx.set(matchRef, {
        ...(paid ? buildScheduleOpeningPatch(match, now) : {
          scheduleStatus: "deposit_pending",
          schedule: { ...(match.schedule || {}), status: "deposit_pending" },
        }),
        paymentGate: { ...gate, status: paid ? "cleared" : "pending" },
        ...(billingPair ? {pricingPolicySnapshot:{version:billingPair.version,
          members:billingPair.members,createdAtClient:now}} : {}),
        ...(independentDecision ? {proposalResponseSummary: {
          [viewerApplicationId]: { response: "accepted", respondedAtClient: now },
          [candidateApplicationId]: { response: "accepted", respondedAtClient: other?.respondedAtClient || "" },
        }} : {}),
        status: "mutualAccepted", mutualAcceptedAt: match.mutualAcceptedAt || field.serverTimestamp(), updatedAt: field.serverTimestamp(),
      }, { merge: true });
      if (!paid) {
        tx.update(viewerRef, { scheduleStatus:"deposit_pending" });
        tx.update(counterpartRef, { scheduleStatus:"deposit_pending" });
      }
    } else if (declinedFinalized) {
      // Both people had a full independent opportunity to respond.
      const firstDeclinerId = other?.response === "declined" ? candidateApplicationId : viewerApplicationId;
      tx.set(matchRef, {
        status: "declined", proposalStatus: "declined",
        declinedByApplicationId: firstDeclinerId,
        declinedCounterpartApplicationId: firstDeclinerId === viewerApplicationId ? candidateApplicationId : viewerApplicationId,
        proposalResponseSummary: {
          [viewerApplicationId]: { response, respondedAtClient: now },
          [candidateApplicationId]: { response: other?.response || "", respondedAtClient: other?.respondedAtClient || "" },
        },
        proposalDecisionFinalizedAtClient: now,
        updatedAt: field.serverTimestamp(),
      }, {merge:true});
      tx.update(counterpartRef, {
        ...buildDeclineReentryPatch(counterpart),
        "currentProposal.status": "declined",
        "currentProposal.counterpartResponse": response,
        "currentProposal.endedByCounterpart": response === "declined",
        "currentProposal.outcome": other?.response === "declined" ? "self_declined" : "counterpart_declined",
        updatedAt: field.serverTimestamp(),
      });
    } else if (response === "declined" && !independentDecision) {
      // Older matches preserve their original immediate-decline behavior.
      tx.set(matchRef, {
        status: "declined", proposalStatus: "declined", declinedByApplicationId: viewerApplicationId,
        declinedCounterpartApplicationId: candidateApplicationId, updatedAt: field.serverTimestamp(),
      }, { merge: true });
      tx.update(counterpartRef, {
        ...buildDeclineReentryPatch(counterpart),
        "currentProposal.status": "declined", "currentProposal.counterpartResponse": "declined",
        "currentProposal.endedByCounterpart": true, "currentProposal.outcome": "counterpart_declined",
        updatedAt: field.serverTimestamp(),
      });
    } else {
      // Independent first decision is private; proposed stays active for the other member.
      // 매칭 문서에도 쓰기를 수행하여 동시 응답 트랜잭션을 충돌/재시도로 직렬화합니다.
      tx.set(matchRef, { lastProposalResponseAt: field.serverTimestamp() }, { merge: true });
    }
    return { ok: true, matchId, response, responseOrder: order, bothAccepted, alreadySubmitted,
      independentDecision, declinedFinalized };
  });
}

const respondTwoWeeksProposal = onCall({ region: "asia-northeast3" }, async (request) => {
  try {
    return await recordTwoWeeksProposalResponse(request);
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error("[TwoWeeksProposal] server response transaction failed:", error);
    throw new HttpsError("internal", "응답 처리 중 문제가 발생했습니다. 신청현황을 다시 확인해주세요.");
  }
});

module.exports = { respondTwoWeeksProposal, recordTwoWeeksProposalResponse, pairInMatch };
