'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {POLICY_VERSION,resolveBillingPolicy,cancellationAssessment} = require('../twoWeeksBillingPolicy');
const {prepareBillingPair,releaseReservationFields,finalizeMeetingFee,paymentApprovalFields} = require('../twoWeeksBillingLifecycle');
const POLICY_CONFIG = {enabled:true,version:POLICY_VERSION,effectiveAtClient:'2026-11-06T00:00:00+09:00'};
const field = {delete:()=>({__delete:true})};
const app = (id,gender,extra={})=>({id,status:'approved',reviewStatus:'approved',createdAt:'2026-11-07T00:00:00+09:00',
  basic:{gender},deposit:{balance:0,history:[],totalDeposited:0},billingBenefits:{},...extra});
const pair=(male,female)=>prepareBillingPair(male,female,POLICY_CONFIG,'match_test_0001');
test('new paid policy quotes male 25,000 KRW and female 15,000 KRW',()=>{
  const [m,f]=pair(app('maleTest100','male'),app('femaleTest100','female')).prepared;
  assert.deepEqual([m.quote.totalDue,f.quote.totalDue],[25000,15000]);
  assert.deepEqual([m.quote.feeDue,m.quote.depositDue,f.quote.feeDue,f.quote.depositDue],[5000,20000,5000,10000]);
});
test('existing available deposit and carried fee reduce only the actual shortfall',()=>{
  const male=app('maleTest100','male',{deposit:{balance:18000},billingBenefits:{unusedFeeBalance:5000}});
  const woman=app('femaleTest100','female',{deposit:{balance:4500},billingBenefits:{feeWaivers:{available:2}}});
  const [m,f]=pair(male,woman).prepared;
  assert.deepEqual([m.quote.totalDue,f.quote.totalDue],[2000,5500]);
  assert.equal(m.quote.feeSource,'prior_paid');
  assert.equal(f.quote.feeSource,'admin_waiver');
});
test('verified external paid first meeting skips both fees and deposits',()=>{
  const externalFirstMeeting={status:'approved',paymentVerified:true,verifiedByUid:'verified_admin',usedMatchId:'',reservedMatchId:'',refunded:false};
  const [m,f]=pair(app('maleTest100','male',{billingBenefits:{externalFirstMeeting}}),
    app('femaleTest100','female',{billingBenefits:{externalFirstMeeting}})).prepared;
  assert.deepEqual([m.quote.totalDue,f.quote.totalDue],[0,0]);
  assert.equal(m.quote.feeSource,'external_paid');
  assert.equal(f.quote.depositRequired,0);
});
test('unverified external platform referral gives NO fee/deposit waiver',()=>{
  const unverified=app('maleTest100','male',{billingBenefits:{externalFirstMeeting:{status:'approved',usedMatchId:''}}});
  assert.equal(pair(unverified,app('femaleTest100','female')).prepared[0].quote.totalDue,25000);
});
test('legacy entrants stay legacy, even if billing has been activated',()=>{
  const prior=app('maleTest100','male',{createdAt:'2026-11-01T00:00:00+09:00'});
  assert.equal(resolveBillingPolicy({application:prior,config:POLICY_CONFIG}).version,'legacy');
  const snapshot=pair(prior,app('femaleTest100','female')).members.maleTest100;
  assert.equal(snapshot.policyVersion,'legacy');
});
test('pending refund and pending deposit debit are excluded from usable balances',()=>{
  const male=app('maleTest100','male',{deposit:{balance:20000,pendingDeductionAmount:10000},
    billingBenefits:{unusedFeeBalance:5000,feeRefundRequest:{status:'requested',amount:5000}}});
  const q=require('../twoWeeksBillingPolicy').computeMeetingInvoice({application:male,
    policy:resolveBillingPolicy({application:male,config:POLICY_CONFIG}),matchId:'match_test_0001'});
  assert.deepEqual([q.feeDue,q.depositDue,q.totalDue],[5000,10000,15000]);
});
test('pending manual fee or deposit refund blocks new billed match',()=>{
  const withFeeRefund=app('maleTest100','male',{billingBenefits:{unusedFeeBalance:5000,
    feeRefundRequest:{status:'requested',amount:5000}}});
  assert.throws(()=>pair(withFeeRefund,app('femaleTest100','female')),/PENDING_FEE_REFUND_REVIEW/);
  const withDepositRefund=app('maleTest100','male',{deposit:{balance:20000,
    refundRequest:{status:'processing',amount:20000}}});
  assert.throws(()=>pair(withDepositRefund,app('femaleTest100','female')),/PENDING_DEPOSIT_REFUND_REVIEW/);
});
test('bank approval adds deposit to deposit ledger and fee to separate credit ledger',()=>{
  const male=app('maleTest100','male');
  const m=pair(male,app('femaleTest100','female')).prepared[0];
  const entry={...m.snapshot,...m.quote};
  const patch=paymentApprovalFields(male,entry,'match_test_0001','adminUid','2026-11-07T11:00:00Z');
  assert.equal(patch['deposit.balance'],20000);
  assert.equal(patch['deposit.totalDeposited'],20000);
  assert.equal(patch['billingBenefits.unusedFeeBalance'],5000);
  assert.equal(patch['billingBenefits.feeHistory'][0].amount,5000);
  assert.equal(patch['deposit.history'][0].amount,20000);
});
test('fee is consumed only once when normal meeting is finalized',()=>{
  const male=app('maleTest100','male',{billingBenefits:{unusedFeeBalance:5000,
    reservedFeeMatchId:'match_test_0001',reservedFeeSource:'new_payment'}});
  const snapshot={policyVersion:POLICY_VERSION,fee:5000,feeSource:'new_payment'};
  const patch=finalizeMeetingFee(male,'match_test_0001',snapshot,field,'2026-11-07T12:00:00Z');
  assert.equal(patch['billingBenefits.unusedFeeBalance'],0);
  assert.equal(patch['billingBenefits.lastPaidPolicyVersion'],POLICY_VERSION);
  assert.equal(patch['billingBenefits.feeHistory'].length,1);
  assert.equal(finalizeMeetingFee({...male,billingBenefits:{...male.billingBenefits,lastConsumedFeeMatchId:'match_test_0001'}},'match_test_0001',snapshot,field,'x')['billingBenefits.unusedFeeBalance'],undefined);
});
test('fee waiver is consumed only after normal meeting; cancelled reservations only release',()=>{
  const woman=app('femaleTest100','female',{billingBenefits:{feeWaivers:{available:3,used:0},
    reservedFeeMatchId:'match_test_0001',reservedFeeSource:'admin_waiver'}});
  const released=releaseReservationFields(woman,'match_test_0001',field);
  assert.equal(released['billingBenefits.reservedFeeMatchId'].__delete,true);
  assert.equal(released['billingBenefits.feeWaivers'],undefined);
  const consumed=finalizeMeetingFee(woman,'match_test_0001',{policyVersion:POLICY_VERSION,feeSource:'admin_waiver',fee:5000},field,'2026-11-07T12:00:00Z');
  assert.deepEqual([consumed['billingBenefits.feeWaivers'].available,consumed['billingBenefits.feeWaivers'].used],[2,1]);
});
test('exactly 24 hours before is free, less than 24h is half, no-show is full',()=>{
  const t=Date.parse('2026-11-09T12:00:00+09:00');
  const quote=at=>cancellationAssessment({meetingStartMs:t,cancelledAtMs:at,confirmed:true,depositRequired:10000});
  assert.equal(quote(t-86400000).potentialDeduction,0);
  assert.equal(quote(t-86399999).potentialDeduction,5000);
  assert.equal(cancellationAssessment({noShow:true,depositRequired:10000}).potentialDeduction,10000);
  assert.equal(cancellationAssessment({noShow:true,depositRequired:0,depositWaived:true}).potentialDeduction,0);
});
test('cannot reserve an already-reserved fee for a different match',()=>{
  const male=app('maleTest100','male',{billingBenefits:{unusedFeeBalance:5000,reservedFeeMatchId:'old_match'}});
  assert.throws(()=>pair(male,app('femaleTest100','female')),/RESERVED_FOR_ANOTHER_MATCH/);
});

test('Frip benefit is released after a failed meeting and consumed only after a normal meeting', () => {
  const {prepareMemberBilling, reservationFields, releaseReservationFields, finalizeMeetingFee} = require('../twoWeeksBillingLifecycle');
  const mark = Symbol('delete');
  const field = {delete: () => mark};
  const matchId = 'first_match';
  const member = {
    id: 'frip_member', status: 'approved', basic: {gender: 'female'},
    billingBenefits: {externalFirstMeeting: {
      status: 'approved', platform: 'frip', paymentVerified: true, verifiedByUid: 'admin', usedMatchId: '',
    }},
  };
  const {quote, snapshot} = prepareMemberBilling(member, {}, matchId);
  assert.deepEqual([quote.feeDue, quote.depositDue], [0, 0]);
  const reservation = reservationFields(member, quote, matchId);
  member.billingBenefits = {
    externalFirstMeeting: reservation['billingBenefits.externalFirstMeeting'],
    reservedFeeMatchId: matchId, reservedFeeSource: 'external_paid',
  };
  const cancelled = releaseReservationFields(member, matchId, field);
  assert.equal(cancelled['billingBenefits.reservedFeeMatchId'], mark);
  assert.equal(cancelled['billingBenefits.externalFirstMeeting'].status, 'approved');
  const completed = finalizeMeetingFee(member, matchId, snapshot, field, '2026-11-17T12:00:00.000Z');
  assert.equal(completed['billingBenefits.externalFirstMeeting'].status, 'used');
  assert.equal(completed['billingBenefits.externalFirstMeeting'].usedMatchId, matchId);

  member.billingBenefits = {externalFirstMeeting: completed['billingBenefits.externalFirstMeeting']};
  assert.equal(prepareMemberBilling(member, {}, 'another_match').quote, null);
});

test('explicit manual deposit waiver applies to billing without hiding retained balance', () => {
  const {prepareMemberBilling} = require('../twoWeeksBillingLifecycle');
  const {POLICY_VERSION} = require('../twoWeeksBillingPolicy');
  const {getBalance} = require('../twoWeeksDepositPolicy');
  const config = {version: POLICY_VERSION, enabled: true, effectiveAtClient: '2026-11-17T00:00:00+09:00'};
  const member = {
    id: 'paid_member', status: 'approved', basic: {gender: 'male'}, createdAt: '2026-11-17T01:00:00+09:00',
    deposit: {policySource: 'admin_waiver', waived: true, status: 'waived', balance: 12300},
    billingBenefits: {feeWaivers: {available: 1}},
  };
  assert.equal(prepareMemberBilling(member, config, 'match').quote.totalDue, 0);
  assert.equal(prepareMemberBilling(member, {}, 'match').snapshot.depositRequired, 0);
  assert.equal(getBalance(member.deposit), 12300);
});
