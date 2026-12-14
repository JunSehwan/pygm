const test=require('node:test');
const assert=require('node:assert/strict');
const {POLICY_VERSION,billingConfigForMatch,resolveBillingPolicy}=require('../twoWeeksBillingPolicy');
const {prepareBillingPair}=require('../twoWeeksBillingLifecycle');
const {buildGate,fullyPaid}=require('../twoWeeksMeetingDepositGate');
const {publicPricing}=require('../twoWeeksPublicPricing');
const app=(id,gender,extra={})=>({id,status:'approved',basic:{gender},createdAt:'2026-10-01T00:00:00Z',deposit:{balance:0},...extra});
test('public price never falls back to the inactive historical zero-fee policy',()=>{
  for(const config of [{},{enabled:false},{enabled:true,version:'legacy'}]) {
    const p=publicPricing(config);assert.deepEqual([p.fee,p.maleDeposit,p.femaleDeposit],[5000,20000,10000]);
  }
});
test('new server-created proposal bills both genders correctly even for old accounts and missing activation',()=>{
  const m=app('m','male'),f=app('f','female',{deposit:{policy:'waived',policySource:'female_default_2026',waived:true,balance:0}});
  const before=JSON.stringify([m,f]);
  const config=billingConfigForMatch({enabled:false},{billingPolicyVersion:POLICY_VERSION});
  const pair=prepareBillingPair(m,f,config,'new_match');
  const gate=buildGate(m,f,'2026-11-25T00:00:00Z',pair);
  assert.deepEqual([gate.members.m.feeDue,gate.members.m.depositDue,gate.members.m.amountDue],[5000,20000,25000]);
  assert.deepEqual([gate.members.f.feeDue,gate.members.f.depositDue,gate.members.f.amountDue],[5000,10000,15000]);
  assert.equal(fullyPaid(gate),false);assert.equal(JSON.stringify([m,f]),before);
});
test('new registration enrollment selects the standard; unmarked historical records and frozen quotes stay intact',()=>{
  assert.equal(resolveBillingPolicy({application:app('f','female',{billingEnrollment:{version:POLICY_VERSION}})}).deposit,10000);
  assert.equal(resolveBillingPolicy({application:app('f','female')}).fee,0);
  const frozen={version:POLICY_VERSION,fee:0,deposit:0};
  assert.equal(resolveBillingPolicy({application:app('f','female'),frozenSnapshot:frozen}).deposit,0);
});
test('new-match billing honors approved Frip, unused fee credit, existing deposits and manual waivers',()=>{
  const config=billingConfigForMatch({}, {billingPolicyVersion:POLICY_VERSION});
  const external={status:'approved',verifiedByUid:'admin',paymentVerified:true,usedMatchId:''};
  const m=app('m','male',{deposit:{balance:20000},billingBenefits:{unusedFeeBalance:5000}});
  const f=app('f','female',{billingBenefits:{externalFirstMeeting:external}});
  const pair=prepareBillingPair(m,f,config,'new_match');
  assert.deepEqual(pair.prepared.map(p=>p.quote.totalDue),[0,0]);
  const revoked=app('f','female',{billingBenefits:{externalFirstMeeting:{...external,revokedForFuture:true}}});
  assert.equal(prepareBillingPair(m,revoked,config,'new_match').prepared[1].quote.totalDue,15000);
});
