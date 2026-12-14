// Single policy for proposal-decline reentry. Preserve closed-match history and
// honor explicit holds, account closure and sanctions. This module has no DB writes.
const { isMatchingRestricted } = require("./twoWeeksSanctionPolicy");

const HOLD_STATES = new Set([
  "admin_review", "sanction_restricted", "user_paused", "top_up_required",
  "refund_requested", "refunded", "feedback_overdue", "paused", "not_ready",
]);
const STOPPED_ACCOUNTS = new Set(["withdrawn", "rejected", "cancelled"]);

function mayResumeAfterDecline(application = {}) {
  if (STOPPED_ACCOUNTS.has(String(application.status || ""))) return false;
  if (application.reviewStatus && application.reviewStatus !== "approved") return false;
  if (application.matchingAvailability && application.matchingAvailability !== "active") return false;
  if (HOLD_STATES.has(String(application.nextRoundStatus || ""))) return false;
  if (!["", "ready", "pending", "queued"].includes(String(application.nextRoundStatus || ""))) return false;
  if (["refund_requested", "refunded"].includes(String(application.deposit?.status || ""))) return false;
  if (application.withdrawal?.status === "completed" || isMatchingRestricted(application)) return false;
  return true;
}

function buildDeclineReentryPatch(application = {}) {
  if (mayResumeAfterDecline(application)) {
    return { matchingStatus: "not_started", nextRoundStatus: "ready", matchingAvailability: "active" };
  }
  // An existing pause must not be accidentally released by a counterpart's decline.
  return { matchingStatus: application.matchingAvailability === "paused" ? "paused" : "declined" };
}

module.exports = { mayResumeAfterDecline, buildDeclineReentryPatch };
