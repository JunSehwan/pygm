// Read-only selector for the administrator's legacy closed-match reentry action.
// The application currently-linked match is authoritative. Never silently
// replace it with a different history record just to make reentry succeed.
const CLOSED_STATES = new Set([
  "expired", "proposal_expired", "schedule_expired", "declined", "failed",
  "cancelled", "canceled", "completed", "withdrawn",
]);

function text(value) {
  return String(value || "").trim();
}

function getMillis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

export function isClosedReentryMatch(match = {}) {
  return [match?.status, match?.proposalStatus, match?.scheduleStatus]
    .some((status) => CLOSED_STATES.has(text(status)));
}

function belongsToApplication(match, applicationId) {
  return text(match?.maleApplicationId) === applicationId ||
    text(match?.femaleApplicationId) === applicationId;
}

// Prefer the latest created match, not an older record that was recently edited.
function matchCreatedAt(match) {
  return getMillis(match?.createdAt || match?.createdAtClient ||
    match?.proposalCreatedAt || match?.proposalCreatedAtClient ||
    match?.updatedAt || match?.updatedAtClient);
}

export function resolveClosedMatchForReentry(application = {}, matches = []) {
  const applicationId = text(application.id);
  if (!applicationId) return { match: null, warning: "회원 정보를 확인할 수 없습니다." };
  const related = (Array.isArray(matches) ? matches : [])
    .filter((match) => belongsToApplication(match, applicationId));
  const linkedId = text(application?.currentProposal?.matchId);
  const active = related.filter((match) => !isClosedReentryMatch(match));

  if (linkedId) {
    const linkedMatch = related.find((match) => text(match.id) === linkedId);
    if (!linkedMatch) {
      return { match: null, warning: "현재 소개 ID와 매칭 이력을 확인해주세요. 다른 과거 매칭으로 대신 복귀할 수 없습니다." };
    }
    if (!isClosedReentryMatch(linkedMatch)) {
      return { match: null, warning: "현재 연결된 소개가 아직 종료되지 않았습니다." };
    }
    if (active.length) {
      return { match: null, warning: "별도의 진행 중 매칭 기록이 있어 확인이 필요합니다." };
    }
    return { match: linkedMatch, warning: "" };
  }

  if (active.length) {
    return { match: null, warning: "진행 중인 다른 소개가 있습니다. 매칭 이력을 확인해주세요." };
  }

  const closed = related.filter(isClosedReentryMatch)
    .sort((a, b) => matchCreatedAt(b) - matchCreatedAt(a));
  if (!closed.length) {
    return { match: null, warning: "종료된 매칭 기록을 확인할 수 없습니다." };
  }

  // Only used when currentProposal has no ID. Do not assume lastCompletedMatchId
  // is newer than a subsequent declined proposal.
  return { match: closed[0], warning: "" };
}
