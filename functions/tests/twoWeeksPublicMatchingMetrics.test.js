const { test } = require("node:test");
const assert = require("node:assert/strict");
const { __testables: { isQaApplication, proposalParticipantIds, publicProposalCount,
  recordMatchingProposal, serveMatchingMetrics } } = require("../twoWeeksPublicMatchingMetrics");

const match = { status: "proposed", proposalStatus: "proposed", maleApplicationId: "male", femaleApplicationId: "female" };
const metricPath = "twoweeksPublicMetrics/matchingProposals";

function memoryDb({ qa = false, failCommit = false } = {}) {
  const docs = new Map([
    ["twoweeksApplications/male", { uid: "real-male", basic: { phone: "01012345678" } }],
    ["twoweeksApplications/female", { uid: "real-female", testMode: qa }],
  ]);
  let queue = Promise.resolve();
  const snapshot = (ref) => ({ exists: docs.has(ref.path), data: () => docs.get(ref.path) });
  const db = {
    collection: (name) => ({
      doc: (id) => ({path:`${name}/${id}`, get:async () => snapshot({path:`${name}/${id}`}),
        set:async (value) => docs.set(`${name}/${id}`, {...docs.get(`${name}/${id}`), ...value})}),
      orderBy: () => ({limit: () => ({get:async () => ({docs:[], size:0})})}),
    }),
    runTransaction: (callback) => {
      const run = queue.then(async () => {
        const pending = []; let written = false;
        const result = await callback({
          get: async (ref) => { assert.equal(written, false, "all reads precede writes"); return snapshot(ref); },
          create: (ref, value) => { written = true; assert.equal(docs.has(ref.path), false); pending.push([ref.path, value]); },
          set: (ref, value) => { written = true; pending.push([ref.path, { ...docs.get(ref.path), ...value }]); },
        });
        if (failCommit) { failCommit = false; throw new Error("temporary commit failure"); }
        for (const [key, value] of pending) docs.set(key, value);
        return result;
      });
      queue = run.catch(() => {});
      return run;
    },
    docs,
  };
  return db;
}

test("one new proposal counts one pair; retry and recreation of same match count once", async () => {
  const db = memoryDb();
  assert.equal(await recordMatchingProposal(db, "match-1", match, "event-1"), true);
  assert.equal(await recordMatchingProposal(db, "match-1", match, "event-1"), false);
  assert.equal(await recordMatchingProposal(db, "match-1", match, "recreated-event"), false);
  assert.equal(db.docs.get(metricPath).proposalCount, 1);
  assert.deepEqual(Object.keys(db.docs.get("twoweeksPublicMetricEvents/match-1")).sort(), ["countedAt", "eventId"]);
});

test("concurrent different pairs add individually and duplicate delivery stays idempotent", async () => {
  const db = memoryDb();
  const results = await Promise.all([recordMatchingProposal(db, "a", match), recordMatchingProposal(db, "b", match), recordMatchingProposal(db, "a", match)]);
  assert.deepEqual(results, [true, true, false]);
  assert.equal(db.docs.get(metricPath).proposalCount, 2);
});

test("failed commit leaves neither ledger nor increment and can be retried", async () => {
  const db = memoryDb({ failCommit: true });
  await assert.rejects(recordMatchingProposal(db, "retry", match), /temporary/);
  assert.equal(db.docs.has(metricPath), false);
  assert.equal(db.docs.has("twoweeksPublicMetricEvents/retry"), false);
  assert.equal(await recordMatchingProposal(db, "retry", match), true);
  assert.equal(db.docs.get(metricPath).proposalCount, 1);
});

test("QA, reserved international phone, test provider and test uid are excluded", async () => {
  for (const application of [{ testMode: true }, { isTest: true }, { basic: { phone: "+82 10-0000-0009" } },
    { phoneIdentityVerification: { provider: "TEST_OTP" } }, { uid: "twqa_01000000001" }]) assert.equal(isQaApplication(application), true);
  assert.equal(isQaApplication({ uid: 123 }), false);
  const db = memoryDb({ qa: true });
  assert.equal(await recordMatchingProposal(db, "test", match), false);
  assert.equal(db.docs.has(metricPath), false);
});

test("draft, completed, malformed, same-person, missing-participant and test matches do not count", async () => {
  for (const patch of [{ status: "draft" }, { status: "completed" }, { proposalStatus: "draft" },
    { testMode: true }, { femaleApplicationId: "male" }, { maleApplicationId: "a/b" }, { maleApplicationId: "" }]) {
    assert.equal(proposalParticipantIds({ ...match, ...patch }), null);
  }
  const db = memoryDb();
  assert.equal(await recordMatchingProposal(db, "missing", { ...match, maleApplicationId: "missing" }), false);
  assert.equal(db.docs.has(metricPath), false);
});

function response() {
  return { headers: {}, code: 0, body: null, set(key, value) { this.headers[key] = value; return this; },
    status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; }, send(body) { this.body = body; return this; } };
}
test("public endpoint keeps the historical base separate from new proposals and rejects mutations", async () => {
  const db = memoryDb();
  let res = response(); await serveMatchingMetrics({ method: "GET" }, res, db);
  assert.deepEqual(res.body, {proposalCount:0, baseProposalCount:80, totalProposalCount:80});
  await recordMatchingProposal(db, "one", match);
  res = response(); await serveMatchingMetrics({ method: "GET" }, res, db);
  assert.equal(res.code, 200); assert.deepEqual(res.body, {proposalCount:1, baseProposalCount:80, totalProposalCount:81});
  assert.equal(res.headers["Access-Control-Allow-Origin"], "*");
  for (const [method, status] of [["OPTIONS", 204], ["POST", 405], ["DELETE", 405]]) {
    res = response(); await serveMatchingMetrics({ method }, res, db); assert.equal(res.code, status);
  }
  assert.equal(db.docs.get(metricPath).proposalCount, 1);
});

test("invalid counters never leak non-finite or negative values", () => {
  for (const value of [-1, NaN, Infinity, "42", 2.5, null, undefined]) assert.equal(publicProposalCount(value), 0);
  assert.equal(publicProposalCount(12), 12);
});

test("historical counting includes later outcomes but skips drafts and test data", () => {
  for (const status of ["proposed", "mutualAccepted", "confirmed", "completed", "declined", "cancelled", "expired"]) {
    assert.deepEqual(proposalParticipantIds({...match,status,proposalStatus:status},true),["male","female"]);
  }
  assert.equal(proposalParticipantIds({...match,status:"draft"},true),null);
  assert.equal(proposalParticipantIds({...match,proposalStatus:"draft"},true),null);
  assert.equal(proposalParticipantIds({...match,testMode:true},true),null);
});
test("the historical base is added once and remains finite for invalid or very large inputs", () => {
  const {totalProposalCount}=require("../shared/twoWeeksPublicMetricPolicy");
  assert.equal(totalProposalCount(20),100);
  assert.equal(totalProposalCount(0),80);
  assert.equal(totalProposalCount(-1),80);
  assert.equal(totalProposalCount(Number.MAX_SAFE_INTEGER),Number.MAX_SAFE_INTEGER);
});
