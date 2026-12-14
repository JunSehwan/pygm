const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const { canReadMatchedProfile } = require("../twoWeeksFeedbackProfileAccess");

function loadQaProofWithMocks({ verifyIdToken, isAdmin = async () => false } = {}) {
  const target = path.resolve(__dirname, "../twoWeeksDashboardQaProof.js");
  const source = require("node:fs").readFileSync(target, "utf8");
  const isolated = new Module(target, module);
  isolated.filename = target;
  isolated.paths = module.paths;
  isolated.require = (name) => {
    if (name === "firebase-functions/v2/https") {
      return { HttpsError: class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } } };
    }
    if (name === "firebase-admin") return { auth: () => ({ verifyIdToken }) };
    if (name === "./twoWeeksCallerAuth") return { isAdminUid: isAdmin };
    if (name === "./twoWeeksTestAuth") return require("../twoWeeksTestAuth");
    return require(name);
  };
  isolated._compile(source, target);
  return isolated.exports.assertQaDashboardLookupAccess;
}

const PHONE = "01000000004";
const VALID_CLAIMS = { uid: `twqa_${PHONE}`, twoweeksQa: true, twoweeksQaPhone: PHONE };

test("reserved QA number cannot be accessed with an anonymous session", async () => {
  const access = loadQaProofWithMocks({ verifyIdToken: async () => { throw new Error("invalid"); } });
  await assert.rejects(() => access({ auth: { uid: "anonymous-user" }, data: {} }, PHONE), { code: "permission-denied" });
});

test("QA proof must be cryptographically verified; forged or wrong-phone claims never work", async () => {
  const forged = loadQaProofWithMocks({ verifyIdToken: async () => { throw new Error("forged token"); } });
  await assert.rejects(() => forged({ auth: { uid: "anon" }, data: { qaIdToken: "forged" } }, PHONE), { code: "permission-denied" });
  const wrongPhone = loadQaProofWithMocks({ verifyIdToken: async () => ({ ...VALID_CLAIMS, twoweeksQaPhone: "01000000001" }) });
  await assert.rejects(() => wrongPhone({ auth: { uid: "anon" }, data: { qaIdToken: "signed" } }, PHONE), { code: "permission-denied" });
});

test("valid signed QA proof bridges isolated QA auth to dashboard auth", async () => {
  const access = loadQaProofWithMocks({ verifyIdToken: async () => VALID_CLAIMS });
  assert.equal(await access({ auth: { uid: "anon" }, data: { qaIdToken: "signed" } }, PHONE), true);
});

test("admin can use reserved QA number and normal phone is left to SMS flow", async () => {
  const access = loadQaProofWithMocks({ verifyIdToken: async () => VALID_CLAIMS, isAdmin: async (uid) => uid === "admin" });
  assert.equal(await access({ auth: { uid: "admin" }, data: {} }, PHONE), true);
  assert.equal(await access({ auth: { uid: "anon" }, data: {} }, "01012345678"), false);
});

const meeting = {
  id: "m1", status: "completed", feedbackStatus: "requested",
  postMeeting: { feedbackDeadlineAtClient: "2026-11-03T00:00:00.000Z" },
};

test("current match profiles are available; rejected and older matches are not", () => {
  assert.equal(canReadMatchedProfile({ viewer: { currentProposal: { matchId: "m1" } }, match: { id: "m1", status: "confirmed" } }), true);
  assert.equal(canReadMatchedProfile({ viewer: { currentProposal: { matchId: "m2" } }, match: { id: "m1", status: "confirmed" } }), false);
  assert.equal(canReadMatchedProfile({ viewer: { currentProposal: { matchId: "m1" } }, match: { id: "m1", status: "declined" } }), false);
});

test("completed meeting profile is visible only before own feedback deadline and submission", () => {
  const viewer = { lastCompletedMatchId: "m1" };
  const time = Date.parse("2026-11-01T12:00:00.000Z");
  assert.equal(canReadMatchedProfile({ viewer, match: meeting, nowMs: time }), true);
  assert.equal(canReadMatchedProfile({ viewer, match: meeting, viewerFeedback: { meetingResult: "met" }, nowMs: time }), false);
  assert.equal(canReadMatchedProfile({ viewer, match: meeting, nowMs: Date.parse("2026-11-04T00:00:00.000Z") }), false);
  assert.equal(canReadMatchedProfile({ viewer, match: { ...meeting, feedbackStatus: "completed" }, nowMs: time }), false);
  assert.equal(canReadMatchedProfile({ viewer: {}, match: meeting, nowMs: time }), false);
  // A new/obsolete proposal reference must not hide the open feedback for
  // this specifically linked completed match.
  assert.equal(canReadMatchedProfile({ viewer: { lastCompletedMatchId: "m1", currentProposal: { matchId: "m2" } }, match: meeting, nowMs: time }), true);
});
