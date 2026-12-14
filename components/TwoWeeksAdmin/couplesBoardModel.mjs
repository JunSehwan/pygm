// Read-only projection of the existing matches + applications + responses.
// No extra Firestore collection and no client-side state writes.
const CLOSED = new Set(["declined", "cancelled", "canceled", "expired", "proposal_expired", "schedule_expired", "counterpart_expired", "failed", "withdrawn"]);
const LAST = new Set(["completed"]);
const SCHEDULE_STAGES = new Set(["ready", "needs_first_choice", "waiting_counterpart", "needs_final_choice", "place_pending"]);

export function getMatchOperationsStage(match = {}) {
  const status = String(match.status || "");
  const scheduleStatus = String(match.scheduleStatus || match.schedule?.status || "");
  if (CLOSED.has(status) || CLOSED.has(scheduleStatus)) return null;
  if (["partial", "issue_reported", "paid_review_pending"].includes(String(match.feedbackStatus || ""))) {
    return { key: "result", label: "결과 대기·검토", next: "피드백·상대 선택 확인", tab: "results", priority: 1 };
  }
  if (LAST.has(status) || scheduleStatus === "completed") {
    if (["paid_review_pending", "pending", "issue_reported", "awaiting_counterpart"].includes(String(match.feedbackStatus || ""))) {
      return { key: "result", label: "결과 확인", next: "결과·피드백 확인", tab: "results", priority: 2 };
    }
    return null;
  }
  if (match.cancellation?.reviewStatus === "pending" || match.noShowReviewStatus === "pending") {
    return { key: "result", label: "관리자 검토", next: "신고·취소 확인", tab: "results", priority: 0 };
  }
  if (scheduleStatus === "deposit_pending") {
    return { key: "payment", label: "입금 확인", next: "은행 입금 확인", tab: "schedule", priority: 0 };
  }
  if (["confirmed", "schedule_confirmed"].includes(scheduleStatus) || status === "confirmed") {
    return { key: "meeting", label: "만남 확정", next: "만남 당일 관리", tab: "schedule", priority: 3 };
  }
  if (SCHEDULE_STAGES.has(scheduleStatus) || status === "mutualAccepted") {
    return { key: "schedule", label: "일정 조율", next: "일정·장소 확인", tab: "schedule", priority: 1 };
  }
  if (status === "proposed" && ["", "proposed"].includes(String(match.proposalStatus || ""))) {
    return { key: "proposal", label: "소개 응답", next: "남녀 응답 확인", tab: "matching", priority: 2 };
  }
  return null;
}

function responseFor(match, memberId, responseIndex, applicationById) {
  const otherId = memberId === match.maleApplicationId ? match.femaleApplicationId : match.maleApplicationId;
  const key = `${match.id}:${memberId}:${otherId}`;
  const found = responseIndex.get(key);
  const current = applicationById.get(memberId)?.currentProposal;
  const response = found?.response || (current?.matchId === match.id ? current?.response : "") || "";
  return response === "accepted" ? "수락" : response === "declined" ? "거절" : "대기";
}

function getName(application, fallback) {
  return String(application?.basic?.nickname || application?.basic?.name || fallback || "-");
}

function toMs(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  const ms = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

export function buildActiveCouples(matches = [], applications = [], responses = [], options = {}) {
  const applicationById = new Map((applications || []).map((a) => [a.id, a]));
  const responseIndex = new Map((responses || []).filter((r) => r?.matchId).map((r) => [
    `${r.matchId}:${r.viewerApplicationId}:${r.candidateApplicationId}`, r,
  ]));
  return (matches || []).flatMap((match) => {
    if (!match?.id || !match.maleApplicationId || !match.femaleApplicationId) return [];
    const stage = getMatchOperationsStage(match);
    if (!stage) return [];
    const male = applicationById.get(match.maleApplicationId);
    const female = applicationById.get(match.femaleApplicationId);
    const qa = Boolean(male?.testMode || female?.testMode || male?.isDummy || female?.isDummy);
    if (qa && !options.includeQa) return [];
    const finalMeeting = match.finalMeeting || match.schedule?.finalMeeting || {};
    const startAt = finalMeeting.startAtClient || finalMeeting.finalTimeChoice?.startAtClient || "";
    return [{
      id: match.id, stage,
      maleName: getName(male, match.maleName || "남성"),
      femaleName: getName(female, match.femaleName || "여성"),
      maleResponse: responseFor(match, match.maleApplicationId, responseIndex, applicationById),
      femaleResponse: responseFor(match, match.femaleApplicationId, responseIndex, applicationById),
      dueAt: stage.key === "proposal" ? match.responseDueAtClient : stage.key === "payment" ? match.paymentGate?.dueAtClient : match.schedule?.dueAtClient || "",
      meetingAt: startAt,
      recentMs: toMs(match.updatedAtClient || match.updatedAt || match.createdAtClient || match.createdAt),
      qa,
    }];
  }).sort((a, b) => a.stage.priority - b.stage.priority || b.recentMs - a.recentMs || a.id.localeCompare(b.id));
}
