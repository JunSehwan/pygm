// Public, privacy-safe feedback outcome state. Actual feedback answers live in
// twoweeksFeedbackPrivate and must never be read from a browser-facing match.
export function getPostMeetingOutcome(match = {}, mutualContact = null) {
  const ids = [match.maleApplicationId, match.femaleApplicationId].filter(Boolean);
  const feedbackStatus = String(match.feedbackStatus || "");
  const submissions = match.feedbackSubmissions || {};
  const legacyFeedbacks = match.feedbacks || {};
  const submittedCount = ids.length === 2
    ? ids.filter((id) => Boolean(submissions[id]?.submitted || submissions[id]?.submittedAtClient || legacyFeedbacks[id])).length
    : 0;
  const summaryCount = Number(match.feedbackSummary?.submittedCount || 0);
  const outcomeStatus = String(match.connectionOutcome?.status || "");
  const bothSubmitted = ids.length === 2 && (
    submittedCount >= 2 ||
    summaryCount >= 2 ||
    (feedbackStatus === "completed" && ["mutual_connected", "not_connected"].includes(outcomeStatus))
  );

  // A non-attendance or safety report must be reviewed, not treated as a
  // straightforward mutual rejection.
  if (feedbackStatus === "issue_reported" || match.feedbackSummary?.needsAdminReview === true) return "review";
  if (feedbackStatus === "reviewed") return "reviewed";
  if (feedbackStatus === "timeout_processed") return "expired";
  if (!bothSubmitted) return "waiting";

  const connected =
    outcomeStatus === "mutual_connected" ||
    match.connectionOutcome?.mutualContactConsent === true ||
    match.feedbackSummary?.mutualContactConsent === true ||
    match.feedbackSummary?.mutualInterest === true ||
    match.contactOpenStatus === "mutual_open" ||
    Boolean(mutualContact?.phone) ||
    // Legacy format only; no private feedback is fetched into the UI.
    (ids.length === 2 && ids.every((id) => {
      const feedback = legacyFeedbacks[id] || {};
      const intent = String(feedback.continueMeetingIntent || feedback.meetAgainIntent || "");
      return feedback.meetingResult === "met" && intent === "yes" && feedback.contactShareConsent !== false;
    }));
  return connected ? "connected" : "not_connected";
}

export function getViewerFeedbackReceipt(match = {}, application = {}) {
  const id = String(application?.id || "");
  const matchId = String(match?.id || "");
  if (!id || !matchId) return null;
  const participantIds = [match.maleApplicationId, match.femaleApplicationId].filter(Boolean);
  if (!participantIds.includes(id)) return null;
  if (match.feedbacks?.[id]) return match.feedbacks[id];
  if (application.lastFeedback?.matchId === matchId && application.lastFeedback.status === "completed") {
    return application.lastFeedback;
  }
  const receipt = match.feedbackSubmissions?.[id];
  if (receipt?.submitted === true || receipt?.submittedAtClient) {
    return {
      meetingResult: String(receipt.meetingResult || ""),
      submittedAtClient: String(receipt.submittedAtClient || ""),
      submitted: true,
    };
  }
  return null;
}
