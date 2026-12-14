// One current, nonterminal match only. Never expose profiles from older rounds.
// This is a display gate; the actual candidate data comes from the existing
// participant-authorized, sanitized match profile source.
const ELIGIBLE_PHASES = new Set([
  "mutual", "schedule_action", "schedule_wait", "deposit_pending", "confirmed",
  "meeting_tomorrow", "meeting_soon", "meeting_day",
]);

export function canOpenSchedulePartnerProfile({
  activeSection = "",
  phase = "",
  matchId = "",
  currentMatchId = "",
  hasCandidate = false,
  scheduleOpen = false,
} = {}) {
  return activeSection === "intro" &&
    ELIGIBLE_PHASES.has(phase) &&
    Boolean(matchId && currentMatchId && matchId === currentMatchId && hasCandidate) &&
    (scheduleOpen || phase === "mutual");
}
