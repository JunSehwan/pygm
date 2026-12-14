const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function testEnv({ oldViewer = null, oldOther = null, matchStatus = 'proposed', viewerStatus = 'proposed', otherStatus = 'proposed', independent = false } = {}) {
  const matchId = 'round_new_m_f';
  const docMap = new Map();
  const save = (c, id, data) => docMap.set(`${c}/${id}`, structuredClone(data));
  save('twoweeksMatches', matchId, { roundId: 'round_new', maleApplicationId: 'm', femaleApplicationId: 'f', status: matchStatus, proposalStatus: 'proposed', scheduleStatus: 'not_started', ...(independent ? {proposalDecisionPolicy:'independent_until_both_or_deadline_v1'} : {}) });
  save('twoweeksApplications', 'm', { uid: 'male-uid', roundId: 'round_new', status: 'approved', reviewStatus: 'approved', matchingStatus: viewerStatus, currentProposal: { matchId, candidateApplicationId: 'f', status: 'proposed', response: 'pending' } });
  save('twoweeksApplications', 'f', { uid: 'female-uid', roundId: 'round_new', status: 'approved', reviewStatus: 'approved', matchingStatus: otherStatus, currentProposal: { matchId, candidateApplicationId: 'm', status: 'proposed', response: 'pending' } });
  if (oldViewer) save('twoweeksProposalResponses', 'm_f', oldViewer);
  if (oldOther) save('twoweeksProposalResponses', 'f_m', oldOther);
  const db = {
    collection(c) {return {doc(id) {return {id, path:`${c}/${id}`};}};},
    async runTransaction(cb) {
      const updates = [];
      const tx = {
        async get(ref) { const data = docMap.get(ref.path); return {id:ref.id,exists:!!data,data:()=>data}; },
        async getAll(...refs) { return Promise.all(refs.map((ref) => this.get(ref))); },
        set(ref, patch, options) {updates.push(['set',ref.path,patch,options]);},
        update(ref, patch) {updates.push(['update',ref.path,patch]);},
      };
      const result = await cb(tx);
      for (const [method,key,patch,opt] of updates) {
        const item = method==='set' && !opt?.merge ? {} : {...docMap.get(key)};
        for (const [field,value] of Object.entries(patch)) {
          const names=field.split('.');let target=item;
          for (const name of names.slice(0,-1)) target=target[name] ||= {};
          target[names.at(-1)]=value;
        }
        docMap.set(key,item);
      }
      return result;
    },
  };
  const firestore=()=>db;
  firestore.FieldValue={serverTimestamp:()=>({__serverTimestamp:true})};
  const admin={apps:[{}],firestore};
  class HttpsError extends Error {constructor(code,message){super(message);this.code=code;}}
  const dependencies = {
    'firebase-functions/v2/https': {onCall:(_,cb)=>cb,HttpsError},
    'firebase-admin': admin,
    './twoWeeksCallerAuth':{assertApplicationOwner:async()=>({isAdmin:false})},
    './twoWeeksMeetingDepositGate': require('../twoWeeksMeetingDepositGate'),
    './twoWeeksScheduleSubmission':{buildScheduleOpeningPatch:()=>({scheduleStatus:'ready',schedule:{status:'ready'}})},
    './twoWeeksSchedulePolicy':{getProposalResponseDueMs:()=>Date.now()+3600000,toMillis:()=>0},
    './twoWeeksDeclineReentry': require('../twoWeeksDeclineReentry'),
    './twoWeeksBillingLifecycle': require('../twoWeeksBillingLifecycle'),
    './twoWeeksBillingPolicy': require('../twoWeeksBillingPolicy'),
    './twoWeeksProposalDecisionPolicy': require('../twoWeeksProposalDecisionPolicy'),
  };
  const file=path.join(__dirname,'../twoWeeksProposalRespond.js');
  const mockModule={exports:{}};
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{require:n=>{if (!(n in dependencies)) throw Error(n);return dependencies[n];},module:mockModule,exports:mockModule.exports,console,Date},{filename:file});
  const request=(response)=>({data:{viewerApplicationId:'m',candidateApplicationId:'f',matchId,response},auth:{uid:'male-uid'}});
  return {handler:mockModule.exports.recordTwoWeeksProposalResponse,request,db,docMap};
}

test('legacy acceptance from old match is not reused as a new acceptance',async()=>{
  const t=testEnv({oldViewer:{matchId:'old',response:'accepted'},oldOther:{matchId:'old',response:'accepted'}});
  const result=await t.handler(t.request('accepted'),t.db);
  assert.equal(result.bothAccepted,false);
  assert.equal(result.alreadySubmitted,false);
  assert.equal(t.docMap.get('twoweeksProposalResponses/m_f').matchId,'round_new_m_f');
  assert.equal(t.docMap.get('twoweeksMatches/round_new_m_f').status,'proposed');
});
test('old decline does not block current acceptance',async()=>{
  const t=testEnv({oldViewer:{matchId:'old',response:'declined'},oldOther:{matchId:'old',response:'declined'}});
  const result=await t.handler(t.request('accepted'),t.db);
  assert.equal(result.bothAccepted,false);
  assert.equal(t.docMap.get('twoweeksProposalResponses/m_f').response,'accepted');
});
test('same-match counterpart response can advance to mutual acceptance',async()=>{
  const t=testEnv({oldOther:{matchId:'round_new_m_f',response:'accepted'}});
  const result=await t.handler(t.request('accepted'),t.db);
  assert.equal(result.bothAccepted,true);
  assert.equal(t.docMap.get('twoweeksMatches/round_new_m_f').status,'mutualAccepted');
});
test('terminal new match must remain closed',async()=>{
  const t=testEnv({matchStatus:'expired'});
  await assert.rejects(t.handler(t.request('accepted'),t.db),/상태가 변경되어/);
  assert.equal(t.docMap.has('twoweeksProposalResponses/m_f'),false);
});
test('double tap is idempotent only for the same match',async()=>{
  const t=testEnv({oldViewer:{matchId:'round_new_m_f',response:'accepted',responseOrder:1}});
  const result=await t.handler(t.request('accepted'),t.db);
  assert.equal(result.alreadySubmitted,true);
  assert.equal(result.bothAccepted,false);
});

test('historical completed applicant state does not block a freshly proposed match',async()=>{
  // Reproduces the supplied production snapshot: both currentProposal IDs refer to
  // this proposed match, but the male applicant still has completed from an old round.
  const t=testEnv({viewerStatus:'completed',otherStatus:'proposed'});
  const result=await t.handler(t.request('accepted'),t.db);
  assert.equal(result.ok,true);
  assert.equal(result.bothAccepted,false);
  assert.equal(t.docMap.get('twoweeksApplications/m').matchingStatus,'accepted');
  assert.equal(t.docMap.get('twoweeksMatches/round_new_m_f').status,'proposed');
});

test('both users can accept even if counterpart applicant has historical completed status',async()=>{
  const t=testEnv({viewerStatus:'completed',otherStatus:'completed',oldOther:{matchId:'round_new_m_f',response:'accepted'}});
  const result=await t.handler(t.request('accepted'),t.db);
  assert.equal(result.bothAccepted,true);
  assert.equal(t.docMap.get('twoweeksMatches/round_new_m_f').status,'mutualAccepted');
  assert.equal(t.docMap.get('twoweeksApplications/m').matchingStatus,'mutualAccepted');
  assert.equal(t.docMap.get('twoweeksApplications/f').matchingStatus,'mutualAccepted');
});

test('historical completed applicant status does not suppress a current-match decline',async()=>{
  const t=testEnv({viewerStatus:'completed'});
  const result=await t.handler({ ...t.request('declined'), data: {...t.request('declined').data, declineReason:{code:'personal_timing'}}}, t.db);
  assert.equal(result.ok,true);
  assert.equal(t.docMap.get('twoweeksMatches/round_new_m_f').status,'declined');
  assert.equal(t.docMap.get('twoweeksApplications/f').matchingStatus,'not_started');
  assert.equal(t.docMap.get('twoweeksApplications/m').matchingStatus,'not_started');
  assert.equal(t.docMap.get('twoweeksApplications/m').nextRoundStatus,'ready');
  assert.equal(t.docMap.get('twoweeksApplications/f').currentProposal.status,'declined');
});

test('current proposal terminal state cannot be overridden by stale top level status',async()=>{
  const t=testEnv({viewerStatus:'proposed'});
  t.docMap.get('twoweeksApplications/m').currentProposal.status='declined';
  await assert.rejects(t.handler(t.request('accepted'),t.db),/상태가 변경되어/);
  assert.equal(t.docMap.has('twoweeksProposalResponses/m_f'),false);
});

test('independent proposal: first decline is saved privately without ending the matching opportunity',async()=>{
  const t=testEnv({independent:true});
  const data={...t.request('declined').data,declineReason:{code:'basic_conditions'}};
  const result=await t.handler({...t.request('declined'),data},t.db);
  assert.equal(result.independentDecision,true);
  assert.equal(result.declinedFinalized,false);
  assert.equal(t.docMap.get('twoweeksMatches/round_new_m_f').status,'proposed');
  assert.equal(t.docMap.get('twoweeksApplications/f').currentProposal.response,'pending');
  assert.equal(t.docMap.get('twoweeksApplications/m').matchingStatus,'proposed');
  assert.equal(t.docMap.get('twoweeksProposalDeclineReasons/round_new_m_f_m').reasonCode,'basic_conditions');
});

test('independent proposal: second acceptance finalizes prior decline without billing',async()=>{
  const t=testEnv({independent:true});
  const decline={...t.request('declined').data,declineReason:{code:'personal_timing'}};
  await t.handler({...t.request('declined'),data:decline},t.db);
  const female={...t.request('accepted'),data:{viewerApplicationId:'f',candidateApplicationId:'m',matchId:'round_new_m_f',response:'accepted'}};
  const result=await t.handler(female,t.db);
  assert.equal(result.bothAccepted,false);
  assert.equal(result.declinedFinalized,true);
  assert.equal(t.docMap.get('twoweeksMatches/round_new_m_f').status,'declined');
  assert.equal(t.docMap.get('twoweeksMatches/round_new_m_f').proposalResponseSummary.f.response,'accepted');
  assert.equal(t.docMap.get('twoweeksApplications/m').matchingStatus,'not_started');
  assert.equal(t.docMap.get('twoweeksApplications/f').matchingStatus,'not_started');
  assert.equal(t.docMap.get('twoweeksMatches/round_new_m_f').paymentGate,undefined);
});

test('independent proposal: second decline after acceptance finalizes and preserves reasons',async()=>{
  const t=testEnv({independent:true});
  await t.handler(t.request('accepted'),t.db);
  const female={...t.request('declined'),data:{viewerApplicationId:'f',candidateApplicationId:'m',matchId:'round_new_m_f',response:'declined',declineReason:{code:'lifestyle_profile'}}};
  const result=await t.handler(female,t.db);
  assert.equal(result.declinedFinalized,true);
  assert.equal(t.docMap.get('twoweeksApplications/m').matchingStatus,'not_started');
  assert.equal(t.docMap.get('twoweeksMatches/round_new_m_f').proposalResponseSummary.m.response,'accepted');
  assert.equal(t.docMap.get('twoweeksProposalDeclineReasons/round_new_m_f_f').reasonLabel,'직업·생활 조건');
});

test('independent proposal: a member pause is not released by the second response',async()=>{
  const t=testEnv({independent:true});
  await t.handler({...t.request('declined'),data:{...t.request('declined').data,declineReason:{code:'personal_timing'}}},t.db);
  const female=t.docMap.get('twoweeksApplications/f');
  female.matchingAvailability='paused';female.nextRoundStatus='user_paused';
  const second={...t.request('accepted'),data:{viewerApplicationId:'f',candidateApplicationId:'m',matchId:'round_new_m_f',response:'accepted'}};
  await t.handler(second,t.db);
  assert.equal(t.docMap.get('twoweeksApplications/f').matchingStatus,'paused');
  assert.equal(t.docMap.get('twoweeksApplications/f').matchingAvailability,'paused');
});

test('an approved Frip member receives both first-meeting benefits with billing disabled', async () => {
  const matchId = 'round_new_m_f';
  const t = testEnv({oldOther: {matchId, response: 'accepted'}});
  const {buildActionPatch} = require('../twoWeeksBillingAdmin');
  const member = t.docMap.get('twoweeksApplications/m');
  member.basic = {gender: 'male'};
  t.docMap.get('twoweeksApplications/f').basic = {gender: 'female'};
  const {patch} = buildActionPatch({
    app: {...member, currentProposal: null, matchingStatus: 'not_started'},
    input: {action: 'approve_frip'},
    adminUid: 'operator',
    timestamp: '2026-11-16T10:00:00.000Z',
  });
  member.billingBenefits = {externalFirstMeeting: patch['billingBenefits.externalFirstMeeting']};

  const result = await t.handler(t.request('accepted'), t.db);
  assert.equal(result.bothAccepted, true);
  const match = t.docMap.get('twoweeksMatches/' + matchId);
  assert.equal(match.pricingPolicySnapshot.members.m.depositWaived, true);
  assert.equal(match.pricingPolicySnapshot.members.m.feeSource, 'external_paid');
  assert.equal(match.paymentGate.members.m.amountDue, 0);
  assert.equal(match.paymentGate.members.f.amountDue, 0);
  assert.equal(match.scheduleStatus, 'ready');
  const after = t.docMap.get('twoweeksApplications/m');
  assert.equal(after.billingBenefits.externalFirstMeeting.status, 'reserved');
  assert.equal(after.billingBenefits.externalFirstMeeting.reservedMatchId, matchId);
});

test('legacy match-only and alias pointers can respond within the same two live applications', async () => {
  const t = testEnv();
  delete t.docMap.get('twoweeksApplications/m').currentProposal.candidateApplicationId;
  t.docMap.get('twoweeksApplications/f').currentProposal = {matchId:'round_new_m_f',candidateId:'m'};
  assert.equal((await t.handler(t.request('accepted'),t.db)).ok, true);
});
test('a changed match or contradictory partner on either side rejects the response before any write', async () => {
  for (const [who,patch] of [['m',{candidateId:'wrong'}],['f',{candidateApplicationId:'wrong'}],['f',{matchId:'new_match'}]]) {
    const t = testEnv();
    Object.assign(t.docMap.get('twoweeksApplications/'+who).currentProposal, patch);
    await assert.rejects(t.handler(t.request('accepted'),t.db), /진행 중인 소개/);
    assert.equal(t.docMap.has('twoweeksProposalResponses/m_f'), false);
  }
});
