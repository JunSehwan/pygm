const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../components/TwoWeeksProposal/proposalService.js'), 'utf8');
const callableNames = [
  'getMemberServices', 'getFeedbackViewerFunctions',
  'notifyMutualAcceptedSchedule', 'notifyProposalDeclined',
  'saveProposalResponse', 'submitScheduleSelection',
];
function functionSource(name) {
  const expression = new RegExp(`^(?:export )?async function ${name}\\(`, 'm');
  const match = expression.exec(source);
  assert.ok(match, `${name} must exist`);
  const end = source.indexOf('\n}\n', match.index);
  assert.ok(end > match.index, `${name} must have a closing brace`);
  return source.slice(match.index, end + 2).replace(/^export /, '');
}

function harness({ uid = 'twqa_01000000004', qaUid = uid, validClaims = true } = {}) {
  const events = [];
  const qaServices = {
    auth: {
      currentUser: { uid: qaUid, getIdTokenResult: async () => ({ claims: validClaims ? { twoweeksQa: true, twoweeksQaPhone: '01000000004' } : {} }) },
      authStateReady: async () => {},
    },
    db: { name: 'qa-db' }, storage: { name: 'qa-storage' }, functions: { name: 'qa-functions' },
  };
  const defaultAuth = { currentUser: { uid: 'administrator' } };
  const variables = {
    getTwoWeeksQaServices: () => qaServices,
    isReservedTwoWeeksTestPhone: (phone) => /^0100000000[1-9]$/.test(phone),
    ensureAuth: async () => { events.push(['defaultAuthUsed']); return defaultAuth.currentUser; },
    auth: defaultAuth,
    db: { name: 'default-db' }, storage: { name: 'default-storage' },
    getFunctions: () => ({ name: 'default-functions' }),
    httpsCallable: (func, name) => async (payload) => {
      events.push([func.name, name, payload]);
      return { data: name === 'respondTwoWeeksProposal' ? { ok: true, bothAccepted: payload.response === 'accepted' } :
        name === 'submitTwoWeeksSchedule' ? { ok: true } : { status: 'skipped' } };
    },
    normalizeTwoWeeksDeclineReason: () => ({ valid: true, code: 'personal_timing', text: '' }),
    Date,
    console,
  };
  const context = vm.createContext(variables);
  const definitions = callableNames.map(functionSource).join('\n');
  vm.runInContext(`${definitions}\nthis.qaCallables = { ${callableNames.join(', ')} };`, context);
  return { functions: context.qaCallables, events, qaServices };
}
const viewer = { id: 'app-qa4', uid: 'twqa_01000000004', currentProposal: { matchId: 'match-1' } };
const counterpart = { id: 'app-other' };

test('0004 QA acceptance uses its isolated auth for response AND follow-up notice', async () => {
  const h = harness();
  const result = await h.functions.saveProposalResponse({ viewerApplication: viewer, candidateApplication: counterpart, response: 'accepted' });
  assert.equal(result.bothAccepted, true);
  assert.deepEqual(h.events.map((event) => event.slice(0, 2)), [
    ['qa-functions', 'respondTwoWeeksProposal'],
    ['qa-functions', 'notifyTwoWeeksMutualAccepted'],
  ]);
  assert.equal(h.events[0][2].viewerApplicationId, 'app-qa4');
});

test('0004 QA decline also uses its own auth for notice', async () => {
  const h = harness();
  const result = await h.functions.saveProposalResponse({ viewerApplication: viewer, candidateApplication: counterpart, response: 'declined', declineReason: { code: 'personal_timing' } });
  assert.equal(result.matchId, 'match-1');
  assert.deepEqual(h.events.map((event) => event.slice(0, 2)), [
    ['qa-functions', 'respondTwoWeeksProposal'],
    ['qa-functions', 'notifyTwoWeeksProposalDeclined'],
  ]);
});

test('0004 QA schedule selection uses isolated Firebase Functions', async () => {
  const h = harness();
  const result = await h.functions.submitScheduleSelection(viewer, counterpart, { mode: 'first', timeIds: [], placeIds: [] });
  assert.equal(result.ok, true);
  assert.deepEqual(h.events.map((event) => event.slice(0, 2)), [['qa-functions', 'submitTwoWeeksSchedule']]);
});

test('QA auth is not replaced with admin auth if test UID or claims differ', async () => {
  for (const fixture of [{ qaUid: 'twqa_01000000003' }, { validClaims: false }]) {
    const h = harness(fixture);
    await assert.rejects(
      h.functions.saveProposalResponse({ viewerApplication: viewer, candidateApplication: counterpart, response: 'accepted' }),
      /테스트 계정 인증이 만료/,
    );
    assert.equal(h.events.length, 0);
  }
});

test('regular members keep main Firebase functions routing', async () => {
  const h = harness({ uid: 'member-uid' });
  const real = { id: 'app-real', uid: 'member-uid', currentProposal: { matchId: 'match-real' } };
  await h.functions.submitScheduleSelection(real, counterpart, { mode: 'first' });
  assert.deepEqual(h.events.map((event) => event.slice(0, 2)), [
    ['defaultAuthUsed'],
    ['default-functions', 'submitTwoWeeksSchedule'],
  ]);
});
