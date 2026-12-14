// One shared predicate for the action-required count and member-list filter.
// Historic penalties and voluntary pauses must not be treated as pending work.
const NO_RESPONSE_REASONS = new Set([
  "proposal_no_response", "proposal_expired", "schedule_no_response",
  "schedule_expired", "schedule_first_choice", "schedule_counterpart_choice",
]);
const EXPIRED_SCHEDULES = new Set(["proposal_expired", "schedule_expired", "counterpart_expired"]);

export function isCurrentNoResponseAdminReview(application = {}) {
  if (String(application.matchingStatus || "") !== "paused" ||
      String(application.nextRoundStatus || "") !== "admin_review") return false;
  const pauseReason = String(application.matchingPauseReason || "");
  const expiredReason = String(application.currentProposal?.expiredReason || application.schedule?.expiredReason || "");
  const stats = application.penaltyStats || {};
  const count = Number(stats.totalNoResponseCount || 0) ||
    Number(stats.proposalNoResponseCount || 0) + Number(stats.scheduleNoResponseCount || 0);
  // An explicit OTHER pause reason (e.g. cancellation review, sanction) must
  // take precedence over stale no-response history from an older match.
  return NO_RESPONSE_REASONS.has(pauseReason) || (!pauseReason && (
    NO_RESPONSE_REASONS.has(expiredReason) ||
    EXPIRED_SCHEDULES.has(String(application.scheduleStatus || "")) ||
    (stats.lastAdminDecision === "review_held" && count > 0)
  ));
}
