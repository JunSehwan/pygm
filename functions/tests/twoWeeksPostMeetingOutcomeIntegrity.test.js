const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { __test: submission } = require("../twoWeeksFeedbackSubmission");
const { __test: contact } = require("../twoWeeksMutualContact");

// Run exactly the browser-facing pure result logic without Next.js.
const file = path.resolve(__dirname, "../../components/TwoWeeksProposal/postMeetingResult.js");
const code = fs.readFileSync(file, "utf8")
  .replace(/\bexport\s+/g, "") + "\nthis.__ui = { getPostMeetingOutcome, getViewerFeedbackReceipt };";
const context = vm.createContext({ String, Number, Boolean, Array, Object });
vm.runInContext(code, context, { filename: "postMeetingResult.js" });
const { getPostMeetingOutcome, getViewerFeedbackReceipt } = context.__ui;
const ids = ["male1", "female1"];
const matchBase = { id: "match1", status: "completed", maleApplicationId: ids[0], femaleApplicationId: ids[1] };
const response = (intent) => ({ meetingResult: "met", continueMeetingIntent: intent, contactShareConsent: intent === "yes", submittedAtClient: new Date().toISOString() });

for (const [title, maleChoice, femaleChoice, outcome, opened] of [
  ["both want contact", "yes", "yes", "connected", true],
  ["male yes female no", "yes", "no", "not_connected", false],
  ["male no female yes", "no", "yes", "not_connected", false],
  ["both no", "no", "no", "not_connected", false],
]) {
  test(`completed feedback outcome: ${title}`, () => {
    const feedbacks = { [ids[0]]: response(maleChoice), [ids[1]]: response(femaleChoice) };
    assert.equal(submission.makeFeedbackStatus(feedbacks), "completed");
    const summary = submission.makeFeedbackSummary(feedbacks);
    assert.equal(summary.submittedCount, 2);
    assert.equal(summary.mutualContactConsent, opened);
    const match = {
      ...matchBase,
      feedbackStatus: "completed",
      feedbackSummary: summary,
      feedbackSubmissions: Object.fromEntries(ids.map((id) => [id, { submitted: true, meetingResult: "met", submittedAtClient: "2026-11-02T09:00:00Z" }])),
      connectionOutcome: { status: opened ? "mutual_connected" : "not_connected", mutualContactConsent: opened },
      // The public match MUST NOT contain actual private feedbacks.
    };
    assert.equal(getPostMeetingOutcome(match), outcome);
    assert.equal(contact.isMutualInterest(match, ids, feedbacks), opened);
    assert.equal(Boolean(getViewerFeedbackReceipt(match, { id: ids[0] })?.submitted), true);
    assert.equal(Boolean(getViewerFeedbackReceipt(match, { id: ids[1] })?.submitted), true);
    assert.equal(getViewerFeedbackReceipt(match, { id: "non_member" }), null);
  });
}

test("one submitted remains waiting, but receipt is visible and private intent is not exposed", () => {
  const feedbacks = { male1: response("yes") };
  const match = {
    ...matchBase,
    feedbackStatus: submission.makeFeedbackStatus(feedbacks),
    feedbackSummary: submission.makeFeedbackSummary(feedbacks),
    feedbackSubmissions: { male1: { submitted: true, meetingResult: "met", submittedAtClient: "2026-11-02" } },
  };
  assert.equal(getPostMeetingOutcome(match), "waiting");
  assert.equal(getViewerFeedbackReceipt(match, { id: "male1" }).submitted, true);
  assert.equal(getViewerFeedbackReceipt(match, { id: "female1" }), null);
});

test("issue reporting and expiry cannot turn into a normal no-contact result", () => {
  const base = { ...matchBase, feedbackSummary: { submittedCount: 2 } };
  assert.equal(getPostMeetingOutcome({ ...base, feedbackStatus: "issue_reported" }), "review");
  assert.equal(getPostMeetingOutcome({ ...base, feedbackStatus: "reviewed" }), "reviewed");
  assert.equal(getPostMeetingOutcome({ ...base, feedbackStatus: "timeout_processed" }), "expired");
});

test("legacy feedback and migration still support result receipt without exposing counterpart choice", () => {
  const feedbacks = { male1: response("no"), female1: response("no") };
  const legacy = { ...matchBase, feedbackStatus: "completed", feedbacks };
  assert.equal(getPostMeetingOutcome(legacy), "not_connected");
  assert.equal(getViewerFeedbackReceipt(legacy, { id: "male1" }).continueMeetingIntent, "no");
});

test("server consent requires BOTH to have met and consented", () => {
  const oneNoShow = { male1: response("yes"), female1: { meetingResult: "counterpart_no_show", continueMeetingIntent: "yes", contactShareConsent: true } };
  assert.equal(submission.makeFeedbackSummary(oneNoShow).needsAdminReview, true);
  assert.equal(submission.makeFeedbackStatus(oneNoShow), "issue_reported");
  assert.equal(contact.isMutualInterest(matchBase, ids, oneNoShow), false);
});

test("QA mutual contact retrieval uses isolated authenticated functions, never main anonymous auth", () => {
  const service = fs.readFileSync(path.resolve(__dirname, "../../components/TwoWeeksProposal/proposalService.js"), "utf8");
  const section = service.slice(service.indexOf("export async function loadMutualContact"), service.indexOf("export async function ensureFeedbackAccess"));
  assert.match(section, /await getFeedbackViewerFunctions\(viewerApplication\)/);
  assert.doesNotMatch(section, /await ensureAuth\(\)/);
});

test("QA result notifications are logged as skipped without reaching SMS provider", async () => {
  const { __test: notification } = require("../twoWeeksFeedbackAdminNotification");
  const result = await notification.sendCustomerLms({
    application: { testMode: true, basic: { phoneNormalized: "01000000004" } },
    message: "Completed",
  });
  assert.equal(result.status, "skipped");
  assert.equal(result.reason, "QA_TEST_ACCOUNT");
});

test("stale public mutual-open flags never override private contact refusal", () => {
  const match = { ...matchBase, contactOpenStatus: "mutual_open",
    feedbackSummary: { mutualContactConsent: true },
    connectionOutcome: { status: "mutual_connected", mutualContactConsent: true } };
  const feedbacks = { male1: response("yes"), female1: response("no") };
  assert.equal(contact.isMutualInterest(match, ids, feedbacks), false);
  assert.equal(contact.isMutualInterest(match, ids, { male1: response("yes") }), false);
});
