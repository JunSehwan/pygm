// Presentation hint only. Never use browser storage as authorization to read an application.
export const TWO_WEEKS_DASHBOARD_SESSION_KEY = "twoweeks_proposal_verified_session_v1";
export const TWO_WEEKS_DASHBOARD_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hasRecentTwoWeeksDashboardSession(raw, now = Date.now()) {
  if (typeof raw !== "string" || !raw) return false;
  try {
    const session = JSON.parse(raw);
    const created = Number(session?.savedAt);
    const profile = session?.profile;
    return Number.isFinite(created) && created > 0 && created <= now &&
      now - created < TWO_WEEKS_DASHBOARD_SESSION_TTL_MS &&
      profile?.verified === true && typeof profile?.phone === "string" && profile.phone.replace(/\D/g, "").length >= 10;
  } catch {
    return false;
  }
}
