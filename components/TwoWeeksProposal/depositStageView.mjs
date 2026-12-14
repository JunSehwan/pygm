// UI-only gate for a match that has already met its deposit requirement.
// Bank transfer enforcement remains on the Cloud Function, never in the browser.
export function shouldShowClearedDepositNotice({
  paymentGate = {}, status = '', isMeetingConfirmed = false,
  schedule = {}, hasSeen = false, matchId = '', applicationId = '',
} = {}) {
  const timeChoices = Array.isArray(schedule.timeChoices) ? schedule.timeChoices : [];
  const placeChoices = Array.isArray(schedule.placeChoices) ? schedule.placeChoices : [];
  return Boolean(
    matchId && applicationId && !hasSeen && !isMeetingConfirmed &&
    paymentGate.phase === 'before_schedule' && paymentGate.status === 'cleared' &&
    ['ready', 'needs_first_choice'].includes(status) &&
    timeChoices.length === 0 && placeChoices.length === 0 &&
    !schedule.firstSelectorApplicationId && !schedule.finalChoice
  );
}
