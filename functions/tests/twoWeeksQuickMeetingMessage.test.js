const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function deepMerge(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (value && typeof value === 'object' && !Array.isArray(value) &&
        target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) {
      deepMerge(target[key], value);
    } else target[key] = value;
  }
}

function setup({ qa = false, cancelled = false, future = false, wrongMember = false, smsFails = false } = {}) {
  const now = Date.now();
  const state = {
    'twoweeksMatches/match-1': {
      maleApplicationId: 'a', femaleApplicationId: 'b',
      status: cancelled ? 'cancelled' : 'confirmed', scheduleStatus: cancelled ? 'cancelled' : 'confirmed',
      finalMeeting: {startAtClient: new Date(now + (future ? 3 : 0.15) * 60 * 60 * 1000).toISOString()},
    },
    'twoweeksApplications/a': {uid: 'alice', currentProposal:{matchId:'match-1'}, basic: {phone: qa ? '01000000001' : '01022223333'}},
    'twoweeksApplications/b': {uid: 'bob', currentProposal:{matchId:'match-1'}, basic: {phone: '01044445555'}},
  };
  let sent = 0;
  const makeRef = (key) => ({
    key, get: async () => ({exists: Boolean(state[key]),data: () => state[key]}),
    set: async (patch) => deepMerge(state[key] ||= {}, patch),
  });
  const db = {
    collection: (name) => ({doc: (id) => makeRef(`${name}/${id}`)}),
    runTransaction: async (fn) => {
      const pending = [];
      const result = await fn({
        get: (ref) => ref.get(),
        set: (ref, value) => pending.push([ref, value]),
      });
      for (const [ref, value] of pending) await ref.set(value);
      return result;
    },
  };
  function firestore() {return db;}
  firestore.FieldValue = {serverTimestamp: () => new Date().toISOString()};
  const HttpsError = class extends Error {
    constructor(code, message) {super(message);this.code=code;}
  };
  const dependencies = {
    'firebase-functions/v2/https': {onCall: (_, cb) => cb, HttpsError},
    'firebase-admin': {apps: [{}],firestore},
    'axios': {post: async () => {sent++; if (smsFails) throw Error('SMS provider offline'); return {data:{requestId:'stub'}};}},
    'crypto-js': {algo: {HMAC: {create: () => ({update: () => {},finalize: () => ({toString: () => 'stub'})})},SHA256: {}},enc: {Base64: {}}},
    './twoWeeksCallerAuth': {assertApplicationOwner: async (req, id) => {
      if (wrongMember || (id !== 'a' && id !== 'b')) throw new HttpsError('permission-denied', '신청자 인증 실패');
    },isAdminUid: async () => false},
    './twoWeeksAdminSms': {sendTwoWeeksAdminSms: async () => ({status: 'skipped'})},
  };
  const source = fs.readFileSync(path.join(__dirname,'..','twoWeeksMissingArrivalAlert.js'),'utf8');
  const testModule = {exports:{}};
  vm.runInNewContext(source, {
    module:testModule, exports:testModule.exports,
    require:(id)=>{if (!Object.hasOwn(dependencies,id)) throw Error(id);return dependencies[id];},
    console,Date,Promise,Buffer,URL,encodeURIComponent,process:{env:{
      NEXT_PUBLIC_NCP_SERVICE_ID:'dummy', NEXT_PUBLIC_NCP_KEY:'dummy',
      NEXT_PUBLIC_NCP_SECRET_KEY:'dummy',NEXT_PUBLIC_MY_NUM:'01088887777',
    }},
  }, {filename:'twoWeeksMissingArrivalAlert.js'});
  const call = (type = 'at_entrance') => testModule.exports.sendTwoWeeksMeetingQuickMessage({
    auth:{uid:'alice'}, data:{matchId:'match-1',reporterApplicationId:'a',type},
  });
  return {call, state, getSent:()=>sent};
}

test('quick message sends only the selected server template and locks immediate duplicate', async () => {
  const fixture = setup();
  const first = await fixture.call();
  assert.equal(first.status, 'sent');
  assert.equal(fixture.getSent(), 1);
  assert.equal(fixture.state['twoweeksMatches/match-1'].meetingQuickMessages.a.lastType,'at_entrance');
  const second = await fixture.call('late_5');
  assert.equal(second.status, 'cooldown');
  assert.equal(fixture.getSent(), 1);
});

test('reserved QA sender and recipient never trigger a real SMS', async () => {
  const fixture = setup({qa:true});
  const result = await fixture.call('inside_cafe');
  assert.equal(result.status,'test_skipped');
  assert.equal(fixture.getSent(),0);
});

test('cancelled or non-meeting-day match cannot send alerts', async () => {
  await assert.rejects(setup({cancelled:true}).call(), /진행 중인 확정/);
  await assert.rejects(setup({future:true}).call(), /만남 당일/);
});

test('wrong application and arbitrary SMS text are rejected', async () => {
  await assert.rejects(setup({wrongMember:true}).call(), /신청자 인증 실패/);
  await assert.rejects(setup().call('hacked_text'), /알림 유형/);
});

test('the same message cannot be sent twice within five minutes', async () => {
  const fixture = setup();
  assert.equal((await fixture.call('inside_cafe')).status, 'sent');
  const state = fixture.state['twoweeksMatches/match-1'].meetingQuickMessages.a;
  state.lastAttemptAtClient = new Date(Date.now() - 61000).toISOString();
  const again = await fixture.call('inside_cafe');
  assert.equal(again.status,'cooldown');
  assert.equal(fixture.getSent(),1);
});

test('photo-update message needs uploaded photo and verified arrival', async () => {
  const fixture = setup();
  await assert.rejects(fixture.call('photo_updated'), /현장사진/);
  assert.equal(fixture.getSent(),0);
});

test('failed provider send is recorded as failed rather than sent', async () => {
  const fixture = setup({smsFails:true});
  await assert.rejects(fixture.call('late_10'), /문자를 보내지 못했습니다/);
  assert.equal(fixture.state['twoweeksMatches/match-1'].meetingQuickMessages.a.status,'failed');
});

test('stale member linked to a newer match never triggers SMS', async () => {
  const fixture = setup();
  fixture.state['twoweeksApplications/a'].currentProposal.matchId = 'new-match';
  await assert.rejects(fixture.call('late_5'), /문자를 보내지 못했습니다/);
  assert.equal(fixture.getSent(),0);
});
