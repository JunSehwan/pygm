const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const path = require('node:path');

const FEEDBACK_GATE = require('../twoWeeksFeedbackProfileAccess').canReadMatchedProfile;
const PHONE = '01000000004';
const qaMember = {
  uid: `twqa_${PHONE}`,
  testMode: true,
  basic: { phoneNormalized: PHONE },
  phoneIdentityVerification: { provider: 'TEST_OTP', verified: true },
};
function loadAuthGate(app, sessions = {}) {
  const filename = path.resolve(__dirname, '../twoWeeksCallerAuth.js');
  const source = fs.readFileSync(filename, 'utf8');
  const isolated = new Module(filename, module);
  isolated.filename = filename;
  isolated.paths = module.paths;
  const FakeHttpsError = class extends Error { constructor(code, message) { super(message); this.code = code; } };
  const fakeAdmin = {
    firestore: () => ({
      collection: (name) => ({
        doc: (id) => ({
          get: async () => ({ exists: name === 'twoweeksApplications' ? Boolean(app[id]) : name === 'twoweeksDashboardSessions' ? Boolean(sessions[id]) : false,
            id, data: () => name === 'twoweeksApplications' ? app[id] : name === 'twoweeksDashboardSessions' ? sessions[id] : {} }),
        }),
      }),
    }),
  };
  isolated.require = (name) => {
    if (name === 'firebase-functions/v2/https') return { HttpsError: FakeHttpsError };
    if (name === 'firebase-admin') return fakeAdmin;
    return Module.createRequire(filename)(name);
  };
  isolated._compile(source, filename);
  return isolated.exports;
}

test('admin can complete verified 0004 feedback QA without changing global member permissions', async () => {
  const gate = loadAuthGate({ qa4: qaMember });
  const permitted = await gate.assertApplicationOwner({ auth: { uid: '9OqbfNZW6lgq5NLB0lAigkYQxME2' } }, 'qa4', { allowAdmin: false, allowQaAdmin: true });
  assert.equal(permitted.viaQaAdmin, true);
  await assert.rejects(() => gate.assertApplicationOwner({ auth: { uid: '9OqbfNZW6lgq5NLB0lAigkYQxME2' } }, 'qa4', { allowAdmin: false }), { code: 'permission-denied' });
  await assert.rejects(() => gate.assertApplicationOwner({ auth: { uid: 'unknown' } }, 'qa4', { allowAdmin: false, allowQaAdmin: true }), { code: 'permission-denied' });
});

test('QA exception cannot access real members or unverified/forged test applicants', async () => {
  const gate = loadAuthGate({ real: { uid: 'real-user', basic: { phoneNormalized: '01012341234' } }, fake: { ...qaMember, uid: 'fake', testMode: true }, missing: { ...qaMember, phoneIdentityVerification: { provider: 'TEST_OTP', verified: false } } });
  const req = { auth: { uid: '9OqbfNZW6lgq5NLB0lAigkYQxME2' } };
  for (const id of ['real','fake','missing']) {
    await assert.rejects(() => gate.assertApplicationOwner(req, id, { allowAdmin: false, allowQaAdmin: true }), { code: 'permission-denied' });
  }
});

test('active member session remains allowed but a session for another application does not', async () => {
  const gate = loadAuthGate({ qa4: qaMember }, {
    valid: { applicationId: 'qa4', expiresAtMs: Date.now() + 360000, revoked: false },
    wrong: { applicationId: 'other', expiresAtMs: Date.now() + 360000, revoked: false },
  });
  assert.equal((await gate.assertApplicationOwner({ auth: { uid: 'valid' } }, 'qa4', { allowAdmin: false })).viaDashboardSession, true);
  await assert.rejects(() => gate.assertApplicationOwner({ auth: { uid: 'wrong' } }, 'qa4', { allowAdmin: false, allowQaAdmin: true }), { code: 'permission-denied' });
});

test('profile stays visible before feedback even if currentProposal becomes stale, never after feedback or expiry', () => {
  const date = Date.parse('2026-11-01T15:00:00Z');
  const match = { id:'m1', status:'completed', feedbackStatus:'waiting', postMeeting: {feedbackRequestedAtClient: '2026-11-01T13:00:00Z'} };
  const viewer = { lastCompletedMatchId:'m1', currentProposal:{matchId:'m2'} };
  assert.equal(FEEDBACK_GATE({viewer, match, nowMs:date}), true);
  assert.equal(FEEDBACK_GATE({viewer, match, nowMs:date, viewerFeedback: {meetingResult:'met'}}), false);
  assert.equal(FEEDBACK_GATE({viewer, match, nowMs:Date.parse('2026-11-05T15:00:00Z')}), false);
  assert.equal(FEEDBACK_GATE({viewer:{}, match, nowMs:date}), false);
  assert.equal(FEEDBACK_GATE({viewer, match:{...match, status:'cancelled'}, nowMs:date}), false);
});
