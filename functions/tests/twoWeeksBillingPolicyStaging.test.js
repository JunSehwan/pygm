const assert = require('node:assert/strict');
const {test} = require('node:test');
const {POLICY_VERSION, resolveBillingPolicy, computeMeetingInvoice, cancellationAssessment} = require('../twoWeeksBillingPolicy');
const config = {enabled: true, version: POLICY_VERSION, effectiveAtClient: '2026-11-08T00:00:00+09:00'};
function app(gender, date = '2026-11-09T00:00:00+09:00', extra = {}) {
  return {basic:{gender},createdAt:{toMillis:()=>Date.parse(date)},deposit:{balance:0},...extra};
}
test('policy is disabled by default and preserves legacy women',()=>{
  assert.equal(resolveBillingPolicy({application:app('female')}).fee,0);
  assert.equal(resolveBillingPolicy({application:app('female',{bad:true})}).version,'legacy');
});
test('activation applies only to new joins after explicit start',()=>{
  assert.equal(resolveBillingPolicy({application:app('female','2026-11-07T00:00:00+09:00'),config}).version,'legacy');
  assert.equal(resolveBillingPolicy({application:app('female'),config}).deposit,10000);
  assert.equal(resolveBillingPolicy({application:app('male'),config}).deposit,20000);
});
test('new member first meeting amounts: male 25000 female 15000',()=>{
  for (const [gender,total] of [['male',25000],['female',15000]]) {
    const a = app(gender);
    assert.equal(computeMeetingInvoice({application:a,policy:resolveBillingPolicy({application:a,config})}).totalDue,total);
  }
});
test('reusable balance only charges 5000 new fee; partial balance is respected',()=>{
  const a = app('female','2026-11-09T00:00:00+09:00',{deposit:{balance:10000}});
  const p=resolveBillingPolicy({application:a,config});
  assert.equal(computeMeetingInvoice({application:a,policy:p}).totalDue,5000);
  a.deposit.balance=3500;
  assert.equal(computeMeetingInvoice({application:a,policy:p}).totalDue,11500);
});
test('pending refund and penalty hold cannot be spent twice',()=>{
  const a=app('male','2026-11-09T00:00:00+09:00',{deposit:{balance:20000,refundRequest:{status:'requested',amount:15000},pendingDeductionAmount:2000}});
  assert.equal(computeMeetingInvoice({application:a,policy:resolveBillingPolicy({application:a,config})}).totalDue,22000);
});
test('external benefit requires verified admin and is first-meeting only',()=>{
  const a=app('female','2026-11-09T00:00:00+09:00',{billingBenefits:{externalFirstMeeting:{status:'approved',verifiedByUid:'admin',paymentVerified:true,usedMatchId:''}}});
  const p=resolveBillingPolicy({application:a,config});
  assert.equal(computeMeetingInvoice({application:a,policy:p}).totalDue,0);
  a.billingBenefits.externalFirstMeeting.usedMatchId='oldmatch';
  assert.equal(computeMeetingInvoice({application:a,policy:p}).totalDue,15000);
});
test('fee credit and admin waiver never eliminate deposit requirement',()=>{
  const a=app('male','2026-11-09T00:00:00+09:00',{billingBenefits:{unusedFeeBalance:5000,feeWaivers:{available:2}}});
  assert.equal(computeMeetingInvoice({application:a,policy:resolveBillingPolicy({application:a,config})}).totalDue,20000);
  assert.equal(computeMeetingInvoice({application:a,policy:resolveBillingPolicy({application:a,config})}).feeSource,'prior_paid');
});
test('24h boundary: exactly 24h is free, one ms later is 50 percent',()=>{
  const start=Date.parse('2026-11-20T14:00:00+09:00');
  assert.equal(cancellationAssessment({meetingStartMs:start,cancelledAtMs:start-86400000,confirmed:true,depositRequired:10000}).potentialDeduction,0);
  assert.equal(cancellationAssessment({meetingStartMs:start,cancelledAtMs:start-86400000+1,confirmed:true,depositRequired:10000}).potentialDeduction,5000);
});
test('no show waived deposit creates no fictitious debit',()=>{
  const x=cancellationAssessment({noShow:true,depositRequired:20000,depositWaived:true});
  assert.equal(x.potentialDeduction,0);
  assert.equal(x.approvedDeduction,0);
});

test('a client-provided time cannot authorize charging a legacy membership',()=>{
  const forged={basic:{gender:'female'},createdAtClient:'2026-11-12T00:00:00+09:00',deposit:{balance:0}};
  assert.equal(resolveBillingPolicy({application:forged,config}).version,'legacy');
});
test('future policy excludes refund_requested balance without matching request details',()=>{
  const a=app('male');a.deposit={balance:20000,status:'refund_requested'};
  assert.equal(computeMeetingInvoice({application:a,policy:resolveBillingPolicy({application:a,config})}).totalDue,25000);
});
test('reserved fee or external first-use cannot be silently reused for another match',()=>{
  const a=app('male');a.billingBenefits={unusedFeeBalance:5000,reservedFeeMatchId:'match_A'};
  const policy=resolveBillingPolicy({application:a,config});
  assert.throws(()=>computeMeetingInvoice({application:a,policy,matchId:'match_B'}), /RESERVED_FOR_ANOTHER_MATCH/);
  assert.equal(computeMeetingInvoice({application:a,policy,matchId:'match_A'}).feeDue,0);
  const x=app('female');x.billingBenefits={externalFirstMeeting:{status:'reserved',reservedMatchId:'match_A',verifiedByUid:'admin',paymentVerified:true,usedMatchId:''}};
  const xpolicy=resolveBillingPolicy({application:x,config});
  assert.throws(()=>computeMeetingInvoice({application:x,policy:xpolicy,matchId:'match_B'}), /EXTERNAL_BENEFIT_RESERVED/);
  assert.equal(computeMeetingInvoice({application:x,policy:xpolicy,matchId:'match_A'}).totalDue,0);
});
test('post-start cancellation never automatically marks a 50 percent deduction',()=>{
  const start=Date.parse('2026-11-20T14:00:00+09:00');
  const result=cancellationAssessment({meetingStartMs:start,cancelledAtMs:start+1000,confirmed:true,depositRequired:10000});
  assert.equal(result.potentialDeduction,0);
  assert.equal(result.approvedDeduction,0);
  assert.equal(result.status,'admin_review');
});
