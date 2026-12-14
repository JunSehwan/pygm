const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const crypto = require('node:crypto');

const PHONE = '01000000004';
const challengeId = 'qa-challenge';
const adminUid = '9OqbfNZW6lgq5NLB0lAigkYQxME2';
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function makeFixture({ uid = `twqa_${PHONE}`, testMode = true, qaAllowed = true } = {}) {
  const docs = new Map();
  const member = {
    uid, testMode, basic: { phoneNormalized: PHONE, phone: PHONE, name: 'QA 사용자' },
    phoneIdentityVerification: { provider: 'TEST_OTP', verified: true },
  };
  docs.set(`twoweeksApplications/qa-app`, member);
  docs.set(`twoweeksDashboardOtpChallenges/${challengeId}`, {
    requestAuthUid: adminUid, phoneHash: sha256(PHONE), codeHash: sha256(`${challengeId}:000000`),
    consumed: false, attempts: 0, expiresAtMs: Date.now() + 60_000,
  });
  const writes = [];
  const ref = (name, id) => ({ key: `${name}/${id}`,
    get: async () => ({ exists: docs.has(`${name}/${id}`), id, data: () => docs.get(`${name}/${id}`) }),
    set: async (value, opt) => { writes.push([name, id, value, opt]); docs.set(`${name}/${id}`, value); },
  });
  const firestore = () => ({
    collection: (name) => ({
      doc: (id) => ref(name, id),
      where: (_field, _op, value) => ({ limit: () => ({get: async () => ({
        docs: name === 'twoweeksApplications' && (value === PHONE || value === '010-0000-0004')
          ? [{id:'qa-app', data:()=>member}] : [],
      })}) }),
    }),
    runTransaction: async (fn) => fn({
      get: (r) => r.get(),
      update: (r, patch) => { const current = docs.get(r.key) || {}; docs.set(r.key, {...current, ...patch}); },
    }),
  });
  firestore.FieldValue = { increment: () => 1, serverTimestamp: () => 'server-now' };
  firestore.Timestamp = { fromMillis: (n) => n };
  let qaTokenIssued = false;
  const fakeAdmin = { firestore, auth: () => ({ createCustomToken: async (tokenUid, claims) => {
    assert.equal(tokenUid, `twqa_${PHONE}`);
    assert.deepEqual(claims, { twoweeksQa: true, twoweeksQaPhone: PHONE });
    qaTokenIssued = true;
    return 'SIGNED_QA_ONLY';
  }})};
  const filename = path.resolve(__dirname, '../twoWeeksDashboardAuth.js');
  const isolated = new Module(filename, module);
  isolated.filename = filename;
  isolated.paths = module.paths;
  isolated.require = (name) => {
    if (name === 'firebase-functions/v2/https') return {
      HttpsError: class HttpsError extends Error {constructor(code, message){super(message);this.code=code;}},
      onCall: (_opts, handler) => handler,
    };
    if (name === 'firebase-admin') return fakeAdmin;
    if (name === './twoWeeksCallerAuth') return {
      assertApplicationOwner: async () => ({}),
      isVerifiedReservedQaApplication: (application) => application.uid === `twqa_${PHONE}` && application.testMode === true && application.phoneIdentityVerification?.verified === true && application.phoneIdentityVerification?.provider === 'TEST_OTP',
    };
    if (name === './twoWeeksDashboardQaProof') return {
      assertQaDashboardLookupAccess: async () => {
        if (!qaAllowed) {const e = new Error('QA access denied');e.code='permission-denied';throw e;}
        return true;
      },
    };
    return Module.createRequire(filename)(name);
  };
  isolated._compile(fs.readFileSync(filename, 'utf8'), filename);
  return {
    verify: isolated.exports.verifyTwoWeeksDashboardOtp,
    writes, docs, qaTokenIssued: () => qaTokenIssued,
  };
}

const request = {auth: {uid:adminUid}, data: {phone:PHONE,code:'000000',challengeId,preferredApplicationId:'qa-app'}};

test('verified reserved QA OTP creates isolated QA token without replacing admin auth or session', async () => {
  const fixture = makeFixture();
  const result = await fixture.verify(request);
  assert.equal(result.qaIsolated, true);
  assert.equal(result.qaCustomToken, 'SIGNED_QA_ONLY');
  assert.equal(result.sessionAuthorized, false);
  assert.equal(result.applicationId, 'qa-app');
  assert.equal(fixture.qaTokenIssued(), true);
  assert.equal(fixture.writes.some(([collection]) => collection === 'twoweeksDashboardSessions'), false);
  assert.equal(fixture.docs.get(`twoweeksDashboardOtpChallenges/${challengeId}`).consumed, true);
});

test('unauthorized QA request rejects without consuming the OTP', async () => {
  const fixture = makeFixture({ qaAllowed:false });
  await assert.rejects(fixture.verify(request), {code:'permission-denied'});
  assert.equal(fixture.qaTokenIssued(), false);
  assert.equal(fixture.docs.get(`twoweeksDashboardOtpChallenges/${challengeId}`).consumed, false);
});

test('legacy account is kept on original dashboard-session route, never minted as QA', async () => {
  const fixture = makeFixture({uid:'legacy-user'});
  const result = await fixture.verify(request);
  assert.equal(result.sessionAuthorized, true);
  assert.equal(result.qaCustomToken, undefined);
  assert.equal(fixture.qaTokenIssued(), false);
  assert.equal(fixture.writes.some(([collection]) => collection === 'twoweeksDashboardSessions'), true);
});
