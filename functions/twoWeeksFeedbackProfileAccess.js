const TERMINAL_MATCH_STATUSES = new Set([
  "withdrawn", "declined", "cancelled", "canceled", "failed", "expired",
  "proposal_expired", "schedule_expired", "counterpart_expired",
]);

function parseTime(value) {
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

// Only the current introduction, or that same match during its own outstanding
// feedback window, may read a complete counterpart profile. This helper never
// grants access to arbitrary historical introductions.
function canReadMatchedProfile({ viewer = {}, match = {}, viewerFeedback = null, nowMs = Date.now() } = {}) {
  const matchId = String(match.id || "");
  if (viewer.status === "withdrawn" || viewer.withdrawal?.status === "completed") return false;
  if (!matchId || TERMINAL_MATCH_STATUSES.has(String(match.status || ""))) return false;
  if (String(viewer.currentProposal?.matchId || "") === matchId && match.status !== "completed") return true;
  if (String(match.status || "") !== "completed") return false;
  // A stale currentProposal is not proof that the completed appointment
  // vanished. The caller must still be an authenticated match participant.
  const linkedToCompletedMatch =
    String(viewer.lastCompletedMatchId || "") === matchId ||
    String(viewer?.schedule?.matchId || "") === matchId ||
    String(viewer?.schedule?.finalMeeting?.matchId || "") === matchId;
  if (!linkedToCompletedMatch) return false;
  if (!["requested", "waiting", "partial"].includes(String(match.feedbackStatus || ""))) return false;
  if (viewerFeedback || (viewer.lastFeedback?.matchId === matchId && viewer.lastFeedback?.status === "completed")) return false;
  const requestMs = parseTime(match?.postMeeting?.feedbackRequestedAtClient) ||
    parseTime(match?.postMeeting?.feedbackRequestedAt);
  const deadline = parseTime(match?.postMeeting?.feedbackDeadlineAtClient) ||
    parseTime(match?.postMeeting?.feedbackDeadlineAt) ||
    (requestMs ? requestMs + 48 * 60 * 60 * 1000 : 0);
  // If the server did not record any feedback request, never reopen indefinitely.
  if (!deadline || nowMs > deadline) return false;
  return true;
}

module.exports = { canReadMatchedProfile };
