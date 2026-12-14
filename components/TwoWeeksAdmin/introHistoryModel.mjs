// Read-only view over existing match, response and private decline-reason records.
// No extra collections and no guesses about missing historical responses.
const OUTCOMES = {counterpart_expired:"응답 기한 종료",proposed:"응답 중",declined:"소개 미성사",proposal_expired:"응답 기한 종료",expired:"기한 종료",mutualAccepted:"상호 수락",confirmed:"만남 확정",completed:"만남 완료",cancelled:"취소",canceled:"취소",failed:"미성사",schedule_expired:"일정 기한 종료"};
function getReply(match, memberId, otherId, responseMap) {
  const snapshot = match.proposalResponseSummary?.[memberId];
  const record = responseMap.get(`${match.id}:${memberId}:${otherId}`);
  const decision = snapshot?.response || record?.response || "";
  if (decision === "accepted") return "수락";
  if (decision === "declined") return "거절";
  if (match.declinedByApplicationId === memberId || match.decline?.declinedByApplicationId === memberId) return "거절";
  if (match.expiration?.nonResponderApplicationIds?.includes(memberId)) return "무응답";
  if (match.expiration?.acceptedApplicationIds?.includes(memberId)) return "수락";
  if (["mutualAccepted","confirmed","completed"].includes(match.status) || match.mutualAcceptedAt) return "수락";
  if (match.status === "proposed") return "대기";
  return "기록 없음";
}
function dateText(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value?.toDate === "function") return value.toDate().toISOString();
  if (typeof value?.toMillis === "function") return new Date(value.toMillis()).toISOString();
  if (typeof value?.seconds === "number") return new Date(value.seconds * 1000).toISOString();
  if (value instanceof Date) return value.toISOString();
  return "";
}

export function buildIntroHistory(matches = [], applications = [], responses = [], declineReasons = []) {
  const byId = new Map((applications || []).map((app) => [app.id, app]));
  const responseMap = new Map((responses || []).filter((item) => item.matchId).map((item) =>
    [`${item.matchId}:${item.viewerApplicationId}:${item.candidateApplicationId}`, item]));
  const reasonMap = new Map((declineReasons || []).filter((item) => item.matchId && item.declinedByApplicationId).map((item) =>
    [`${item.matchId}:${item.declinedByApplicationId}`, item]));
  return (matches || []).filter((match) => match.id && match.maleApplicationId && match.femaleApplicationId).map((match) => {
    const male = byId.get(match.maleApplicationId), female = byId.get(match.femaleApplicationId);
    const reasons = [match.maleApplicationId, match.femaleApplicationId].map((id) => {
      const item = reasonMap.get(`${match.id}:${id}`);
      if (!item) return null;
      return { applicationId: id, label: item.reasonLabel || "기록 없음", code: item.reasonCode || "", detail: item.reasonText || "" };
    }).filter(Boolean);
    const proposedAt = dateText(match.createdAtClient || match.createdAt);
    // The finalized timestamp is more useful than the original proposal date for
    // locating a recently declined pair. Older documents can lack that field.
    const resolvedAt = dateText(match.proposalDecisionFinalizedAtClient || match.declinedAtClient ||
      match.expiration?.processedAtClient || match.updatedAtClient || match.updatedAt);
    const statusKey = match.status || "";
    return {
      id: match.id, maleApplicationId: match.maleApplicationId, femaleApplicationId: match.femaleApplicationId,
      maleName: String(male?.basic?.nickname || male?.basic?.name || match.maleName || "남성"),
      femaleName: String(female?.basic?.nickname || female?.basic?.name || match.femaleName || "여성"),
      maleResponse: getReply(match, match.maleApplicationId, match.femaleApplicationId, responseMap),
      femaleResponse: getReply(match, match.femaleApplicationId, match.maleApplicationId, responseMap),
      status: OUTCOMES[statusKey] || statusKey || "-", statusKey,
      proposedAt, resolvedAt, date: resolvedAt || proposedAt,
      reasons,
    };
  }).sort((a, b) => b.date.localeCompare(a.date));
}

const CLOSED_PROPOSAL_STATUSES = new Set(["declined", "proposal_expired", "expired", "counterpart_expired", "failed"]);

/** Read-only view; does not change proposal availability or create another collection. */
export function getRecentClosedIntroHistory(rows = [], limit = 6) {
  return rows.filter((row) => CLOSED_PROPOSAL_STATUSES.has(row.statusKey))
    .slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
    .slice(0, Math.max(0, limit));
}

export function getMemberDeclineBreakdown(rows=[],applicationId="") {
  const map=new Map();
  for(const row of rows) for(const reason of row.reasons){
    if(reason.applicationId!==applicationId) continue;
    const key=reason.code || reason.label;
    const prior=map.get(key)||{label:reason.label,count:0};
    map.set(key,{...prior,count:prior.count+1});
  }
  return [...map.values()].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'ko'));
}
