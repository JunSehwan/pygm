const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const crypto = require("node:crypto");

const DELETE = Symbol("delete");
function copy(value) {
  if (Array.isArray(value)) return value.map(copy);
  if (value && typeof value === "object" && !(value instanceof Date)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)]));
  return value;
}
function merge(current, patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return copy(patch);
  const out = copy(current && typeof current === "object" ? current : {});
  for (const [key, value] of Object.entries(patch)) {
    if (value === DELETE) delete out[key];
    else if (key.includes(".")) {
      const parts = key.split(".");
      let cursor = out;
      while (parts.length > 1) cursor = cursor[parts.shift()] ||= {};
      cursor[parts[0]] = copy(value);
    } else if (value && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date)) out[key] = merge(out[key], value);
    else out[key] = copy(value);
  }
  return out;
}
function createHarness({ legacy = false, legacyPrivateEmpty = false } = {}) {
  const store = new Map();
  const refs = {};
  function refFor(path) {
    if (refs[path]) return refs[path];
    const id = path.split("/").at(-1);
    const ref = {
      id, path,
      async get() { return snapshot(ref); },
      async set(patch, opts = {}) { apply(ref, patch, opts); },
    };
    refs[path] = ref;
    return ref;
  }
  function snapshot(ref) {
    return { ref, id: ref.id, exists: store.has(ref.path), data: () => copy(store.get(ref.path) || {}) };
  }
  function apply(ref, patch, options = {}) {
    const previous = store.get(ref.path) || {};
    store.set(ref.path, options.merge ? merge(previous, patch) : copy(patch));
  }
  const db = {
    collection(name) { return { doc(id) { return refFor(`${name}/${id}`); } }; },
    batch() {
      const changes = [];
      return {
        set(ref, data, opts) { changes.push([ref, data, opts]); },
        async commit() { for (const [ref, data, opts] of changes) apply(ref, data, opts); },
      };
    },
    async runTransaction(callback) {
      const changes = [];
      const tx = {
        async get(ref) { return snapshot(ref); },
        set(ref, data, opts) { changes.push([ref, data, opts]); },
      };
      const result = await callback(tx);
      for (const [ref, data, opts] of changes) apply(ref, data, opts);
      return result;
    },
  };
  const firestore = () => db;
  firestore.FieldValue = { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => DELETE };
  const fakeAdmin = { apps: [{}], initializeApp() {}, firestore };
  const qaAuth = async (request, id) => { if (request.auth?.uid !== id) throw Error("owner mismatch"); };
  const moduleCache = {};
  function loadModule(name) {
    if (moduleCache[name]) return moduleCache[name];
    const file = path.resolve(__dirname, `../${name}.js`);
    const source = fs.readFileSync(file, "utf8");
    const exports = {};
    const mockModule = { exports };
    const requireStub = (request) => {
      if (request === "firebase-admin") return fakeAdmin;
      if (request === "firebase-functions/v2/https") return {
        onCall: (_opts, fn) => fn,
        HttpsError: class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } },
      };
      if (request === "firebase-functions/v2/firestore") return { onDocumentUpdated: (_opts, fn) => fn };
      if (request === "firebase-functions/logger") return { info() {}, warn() {}, error() {} };
      if (request === "./twoWeeksCallerAuth") return { assertApplicationOwner: qaAuth };
      if (request === "./twoWeeksDepositPolicy") return { isParticipationEligible: () => true };
      if (request === "./twoWeeksSanctionPolicy") return { isMatchingRestricted: () => false };
      if (request === "./twoWeeksFeedbackPrivateStore") return {
        getTwoWeeksFeedbacks: async (_db, matchId, legacyMatch) =>
          store.get(`twoweeksFeedbackPrivate/${matchId}`)?.feedbacks || legacyMatch.feedbacks || {},
      };
      if (request === "crypto") return crypto;
      throw new Error(`Unexpected mock dependency ${request}`);
    };
    vm.runInNewContext(`(function(require,module,exports){${source}\n})`, { Buffer, Date, String, Number, Object, Boolean, Math, process: { env: {} } }, { filename: name })(requireStub, mockModule, exports);
    return moduleCache[name] = mockModule.exports;
  }
  const maleId = "male", femaleId = "female", matchId = "match";
  const maleToken = "male-feedback-token-for-integration", femaleToken = "female-feedback-token-for-integration";
  const tokenEntry = (token, appId, counterpart) => ({ token, applicationId: appId, counterpartApplicationId: counterpart, matchId });
  store.set(`twoweeksMatches/${matchId}`, {
    maleApplicationId: maleId, femaleApplicationId: femaleId,
    status: "completed", feedbackStatus: "waiting", nextRoundLifecycleStatus: "waiting",
    feedbackTokens: legacy ? { [maleId]: tokenEntry(maleToken, maleId, femaleId), [femaleId]: tokenEntry(femaleToken, femaleId, maleId) } : {},
    ...(legacy ? { feedbacks: { [maleId]: { meetingResult: "met", continueMeetingIntent: "yes", contactShareConsent: true, submittedAtClient: "2026-11-02T01:00:00Z" } } } : {}),
  });
  store.set(`twoweeksApplications/${maleId}`, { uid: maleId, basic: { phone: "01012345678" }, deposit: { participationEligible: true }, currentProposal: { matchId } });
  store.set(`twoweeksApplications/${femaleId}`, { uid: femaleId, basic: { phone: "01098765432" }, deposit: { participationEligible: true }, currentProposal: { matchId } });
  if (!legacy) {
    store.set(`twoweeksFeedbackPrivate/${matchId}`, {
      feedbackTokens: { [maleId]: tokenEntry(maleToken, maleId, femaleId), [femaleId]: tokenEntry(femaleToken, femaleId, maleId) },
      feedbacks: {},
    });
  } else if (legacyPrivateEmpty) {
    store.set(`twoweeksFeedbackPrivate/${matchId}`, { feedbackTokens: {}, feedbacks: {} });
  }
  for (const [id, token, counterpart] of [[maleId, maleToken, femaleId], [femaleId, femaleToken, maleId]]) {
    store.set(`twoweeksFeedbackAccess/${crypto.createHash("sha256").update(token).digest("hex")}`, { matchId, applicationId: id, counterpartApplicationId: counterpart });
  }
  return {
    store, db, refs, loadModule, matchId,
    submit(id, want) {
      const token = id === maleId ? maleToken : femaleToken;
      return loadModule("twoWeeksFeedbackSubmission").submitTwoWeeksFeedback({
        auth: { uid: id },
        data: { token, feedback: { meetingResult: "met", continueMeetingIntent: want ? "yes" : "no", meetingMood: "good" } },
      });
    },
    async process(before) {
      const after = copy(store.get(`twoweeksMatches/${matchId}`));
      return loadModule("twoWeeksFeedbackLifecycle").processTwoWeeksCompletedFeedback({
        params: { matchId },
        data: { before: { data: () => before }, after: { data: () => after, ref: refFor(`twoweeksMatches/${matchId}`) } },
      });
    },
    contact(id) {
      return loadModule("twoWeeksMutualContact").getTwoWeeksMutualContact({ auth: { uid: id }, data: { viewerApplicationId: id, matchId } });
    },
  };
}

for (const [label, maleWants, femaleWants] of [
  ["both yes", true, true], ["male yes female no", true, false],
  ["male no female yes", false, true], ["both no", false, false],
]) {
  test(`transaction -> lifecycle -> private contact: ${label}`, async () => {
    const h = createHarness();
    const m1 = copy(h.store.get("twoweeksMatches/match"));
    const first = await h.submit("male", maleWants);
    assert.equal(first.feedbackStatus, "partial");
    await h.process(m1);
    const before2 = copy(h.store.get("twoweeksMatches/match"));
    const second = await h.submit("female", femaleWants);
    assert.equal(second.feedbackStatus, "completed");
    await h.process(before2);
    const match = h.store.get("twoweeksMatches/match");
    const feedbacks = h.store.get("twoweeksFeedbackPrivate/match").feedbacks;
    assert.equal(Object.keys(feedbacks).length, 2);
    assert.equal(match.feedbackStatus, "completed");
    assert.equal(match.feedbackSummary.submittedCount, 2);
    assert.equal(match.nextRoundLifecycleStatus, "processed");
    assert.equal(match.connectionOutcome.status, maleWants && femaleWants ? "mutual_connected" : "not_connected");
    assert.equal(Object.hasOwn(match, "feedbacks"), false);
    const maleContact = await h.contact("male");
    const femaleContact = await h.contact("female");
    assert.equal(maleContact.opened, maleWants && femaleWants);
    assert.equal(femaleContact.opened, maleWants && femaleWants);
    if (maleWants && femaleWants) {
      assert.equal(maleContact.contact.phone, "01098765432");
      assert.equal(femaleContact.contact.phone, "01012345678");
    }
  });
}

test("legacy first feedback is not erased when second feedback moves to private storage", async () => {
  const h = createHarness({ legacy: true });
  const before = copy(h.store.get("twoweeksMatches/match"));
  const result = await h.submit("female", false);
  assert.equal(result.feedbackStatus, "completed");
  const privateDoc = h.store.get("twoweeksFeedbackPrivate/match");
  assert.equal(Object.keys(privateDoc.feedbacks).length, 2);
  assert.equal(Object.keys(privateDoc.feedbackTokens).length, 2);
  await h.process(before);
  assert.equal(h.store.get("twoweeksMatches/match").feedbackStatus, "completed");
});


test("partially migrated empty private map preserves old public response and tokens", async () => {
  const h = createHarness({ legacy: true, legacyPrivateEmpty: true });
  const before = copy(h.store.get("twoweeksMatches/match"));
  const result = await h.submit("female", false);
  assert.equal(result.feedbackStatus, "completed");
  const privateDoc = h.store.get("twoweeksFeedbackPrivate/match");
  assert.equal(Object.keys(privateDoc.feedbacks).length, 2);
  assert.equal(Object.keys(privateDoc.feedbackTokens).length, 2);
  await h.process(before);
  assert.equal(h.store.get("twoweeksMatches/match").feedbackStatus, "completed");
});
