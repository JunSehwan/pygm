// QA-only conversion and immutable meeting-time normalization (Asia/Seoul).
const KST_MS = 9 * 60 * 60 * 1000;
const WEEK_DAYS = ["일", "월", "화", "수", "목", "금", "토"];

function parseQaKstDateTime(value, nowMs = Date.now()) {
  const input = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(input)) {
    throw new Error("한국시간으로 날짜와 시간을 정확히 입력해주세요.");
  }
  const ms = Date.parse(`${input}:00+09:00`);
  if (!Number.isFinite(ms) || new Date(ms + KST_MS).toISOString().slice(0, 16) !== input) {
    throw new Error("존재하지 않는 날짜입니다.");
  }
  if (ms < nowMs - 2 * 60 * 60 * 1000 || ms > nowMs + 14 * 24 * 60 * 60 * 1000) {
    throw new Error("QA 일정은 현재 기준 2시간 전부터 14일 뒤까지만 설정할 수 있습니다.");
  }
  return { ms, iso: new Date(ms).toISOString(), input };
}

function buildQaMeetingTimePatch(match, iso) {
  const existing = match?.finalMeeting || match?.schedule?.finalMeeting;
  if (!existing || typeof existing !== "object") throw new Error("확정된 만남 정보가 없습니다.");
  const oldTime = existing.finalTimeChoice || match?.schedule?.finalTimeChoice || existing.timeChoice || {};
  const local = new Date(Date.parse(iso) + KST_MS);
  const dateKey = local.toISOString().slice(0, 10);
  const hhmm = local.toISOString().slice(11, 16);
  const [, month, day] = dateKey.split("-").map(Number);
  const dayLabel = `${month}. ${day}. (${WEEK_DAYS[local.getUTCDay()]})`;
  const timeChoice = {
    ...oldTime,
    id: `qa_${dateKey}_${hhmm.replace(":", "")}`,
    dateKey,
    dateLabel: dayLabel,
    dayLabel,
    timeLabel: hhmm,
    startAtClient: iso,
    timeSlotKey: "qa_custom",
    slotLabel: "QA 일정 직접 설정",
  };
  const applyChoice = (original = {}) => ({
    ...original,
    dateKey,
    dateLabel: dayLabel,
    dayLabel,
    timeLabel: hhmm,
    startAtClient: iso,
    timeChoice,
    ...(original.finalTimeChoice ? { finalTimeChoice: timeChoice } : {}),
  });
  const oldChoice = match?.schedule?.finalChoice || match?.schedule?.selectedChoice || existing;
  const finalChoice = applyChoice(oldChoice);
  const meeting = {
    ...existing,
    dateKey,
    dateLabel: dayLabel,
    dayLabel,
    timeLabel: hhmm,
    startAtClient: iso,
    finalTimeChoice: timeChoice,
    timeChoice,
    ...(existing.selectedChoice ? { selectedChoice: applyChoice(existing.selectedChoice) } : {}),
  };
  const schedule = match?.schedule || {};
  return {
    finalMeeting: meeting,
    schedule: {
      ...schedule,
      finalMeeting: meeting,
      finalTimeChoice: timeChoice,
      finalChoice,
      selectedChoice: applyChoice(schedule.selectedChoice || oldChoice),
      ...(schedule.timeChoice ? { timeChoice } : {}),
    },
    timeChoice,
    finalChoice,
    dateLabel: dayLabel,
    timeLabel: hhmm,
  };
}

function hasMeetingSideEffects(match = {}) {
  const reminders = match.reminders || {};
  const reminderStarted = Object.entries(reminders).some(([key, value]) =>
    (/sentAt|attemptCount|claimedAt|lock/i.test(key)) && Boolean(value));
  return Boolean(
    reminderStarted ||
    Object.keys(match.meetingArrival || {}).length ||
    Object.keys(match.meetingSupportReports || {}).length ||
    Object.keys(match.arrivalNotificationSms || {}).length ||
    Object.keys(match.feedbacks || {}).length ||
    Object.keys(match.feedbackTokens || {}).length ||
    match.feedbackRequestSms?.attemptCount ||
    match.feedbackRequestSms?.sentAtClient ||
    match.postMeeting?.feedbackRequestedAtClient ||
    match.postMeeting?.feedbackMarkedAtClient ||
    ["completed", "partial", "reviewed", "feedback_requested", "issue_reported", "timeout_processed"].includes(match.feedbackStatus) ||
    ["feedback_requested", "completed"].includes(match.meetingStatus)
  );
}

module.exports = { parseQaKstDateTime, buildQaMeetingTimePatch, hasMeetingSideEffects };
