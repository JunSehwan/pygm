const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const {buildSchedulePolicy} = require('../twoWeeksSchedulePolicy');

function loadFrontendSchedule() {
  const source = fs.readFileSync(path.join(root, 'components/TwoWeeksProposal/ProposalDashboard.js'), 'utf8');
  const start = source.indexOf('function buildAutoScheduleOptions(');
  const end = source.indexOf('\nfunction getScheduleFromMatch(', start);
  assert.ok(start > 0 && end > start);
  const snippet = source.slice(start, end);
  const scope = { Date, getTimeMs(value) {
    if (value?.toMillis) return value.toMillis();
    if (typeof value === 'number') return value;
    return Date.parse(value || '') || 0;
  }};
  vm.runInNewContext(snippet + '\nthis.read = getScheduleOptionsForMatch;', scope);
  return scope.read;
}

const read = loadFrontendSchedule();
test('schedule date must come from match policy, not when page is opened', () => {
  const server = buildSchedulePolicy('2026-10-27T03:39:47.506Z');
  const current = { createdAtClient: '2026-10-27T03:39:47.506Z', schedulePolicy: server };
  assert.deepEqual(Array.from(read(current), v=>v.id), Array.from(server.timeOptions,v=>v.id));
  assert.equal(read(current)[0].dateKey, '2026-11-06');
  assert.equal(read(current)[4].dateKey, '2026-11-08');
});
test('legacy match without policy calculates exact server KST week, even on a later day', () => {
  for(const iso of ['2026-10-27T03:39:47.506Z','2026-10-29T13:00:00.000Z', '2026-11-01T03:00:00.000Z']) {
    const expected = buildSchedulePolicy(iso);
    const actual = read({createdAtClient:iso});
    assert.deepEqual(Array.from(actual, v=>v.id), Array.from(expected.timeOptions, v=>v.id));
    assert.deepEqual(Array.from(actual, v=>v.startAtClient), Array.from(expected.timeOptions, v=>v.startAtClient));
  }
  assert.equal(read({}).length,0, 'missing anchor must not silently display arbitrary weekend');
});

function loadCancellationPolicy() {
  const source = fs.readFileSync(path.join(root, 'functions/twoWeeksMatchCancellation.js'), 'utf8');
  const mod = {exports:{}};
  const fakeAdmin = {apps:[{}],firestore(){return {};}}, deps = {
    'firebase-functions/v2/https':{onCall:(config,callback)=>callback,HttpsError:class HttpsError extends Error{}},
    'firebase-admin':fakeAdmin,
    'axios':{},'crypto-js':{},
    './twoWeeksAdminSms':{sendTwoWeeksAdminSms(){}},
    './twoWeeksCallerAuth':{assertApplicationOwner(){}},
    './twoWeeksTestAuth':{isReservedTwoWeeksTestPhone(){return false;}},
    './twoWeeksDepositPolicy':{DEFAULT_DEPOSIT_AMOUNT:30000,getBalance(){},getRequiredBalance(){},isDepositWaived(){},isParticipationEligible(){}},
    './twoWeeksSanctionPolicy':{recommendSanction(){}},
    './twoWeeksBillingPolicy':require('../twoWeeksBillingPolicy'),
    './twoWeeksBillingLifecycle': require('../twoWeeksBillingLifecycle'),
  };
  vm.runInNewContext(source,{module:mod,exports:mod.exports,require(id){if(!(id in deps))throw Error(id);return deps[id];},Date,console},{filename:'twoWeeksMatchCancellation.js'});
  return mod.exports.getCancellationPolicy;
}
const getCancellationPolicy=loadCancellationPolicy();
const meetingAt=Date.parse('2026-11-07T10:00:00.000Z');
const match={status:'confirmed',scheduleStatus:'confirmed',finalMeeting:{startAtClient:new Date(meetingAt).toISOString()}};
test('cancellation: before schedule and >24h free, within 24h max 10000; started requires review', () => {
  assert.equal(getCancellationPolicy({status:'mutualAccepted',scheduleStatus:'ready'},meetingAt-86400000,30000).amount,0);
  assert.equal(getCancellationPolicy(match,meetingAt-86400000-1000,30000).amount,0);
  assert.equal(getCancellationPolicy(match,meetingAt-86400000,30000).amount,0);
  assert.equal(getCancellationPolicy(match,meetingAt-86400000+1,30000).amount,10000);
  assert.equal(getCancellationPolicy(match,meetingAt-1000,20000).amount,10000);
  assert.equal(getCancellationPolicy(match,meetingAt-1000,0).amount,0);
  assert.equal(getCancellationPolicy(match,meetingAt,30000).code,'meeting_started');
});

test('deposit policy capped by actual required balance (30k, 20k, waived)', () => {
  const file=fs.readFileSync(path.join(root,'components/TwoWeeksShared/depositPolicy.js'),'utf8');
  const scope={}; vm.runInNewContext(file.replace(/^export /gm,'')+'\nthis.read = getDepositDeductionPolicy;',scope);
  const three=scope.read(30000),two=scope.read(20000),zero=scope.read(0);
  assert.equal(three.afterMutualAcceptBeforeScheduleConfirmed.amount,0);
  assert.equal(three.afterScheduleConfirmedUntilDayBefore.amount,0);
  assert.equal(three.sameDayCancel.amount,10000);
  assert.equal(three.noShow.amount,20000);
  assert.equal(two.noShow.amount,20000);
  assert.equal(zero.noShow.amount,0);
});
