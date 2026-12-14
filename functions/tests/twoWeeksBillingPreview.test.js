const {test} = require('node:test');
const assert = require('node:assert/strict');
const {previewMeetingBilling,simulateMemberQuote} = require('../twoWeeksBillingPreview');
const id='application_001';
const app=(gender,balance=0,extra={})=>({basic:{gender},deposit:{balance},...extra});
function fakeDb(value){return {collection:(name)=>({doc:(key)=>({get:async()=>({exists:name==='twoweeksApplications' && key===id,data:()=>value})})})};}
test('future 5k fee and gender-specific deposit are only simulated',()=>{
  assert.equal(simulateMemberQuote(app('male')).totalDue,25000);
  assert.equal(simulateMemberQuote(app('female')).totalDue,15000);
  assert.equal(simulateMemberQuote(app('female',10000)).totalDue,5000);
  assert.equal(simulateMemberQuote(app('male',20000,{billingBenefits:{feeWaivers:{available:1}}})).totalDue,0);
  assert.equal(simulateMemberQuote(app('female',0,{billingBenefits:{externalFirstMeeting:{status:'approved',verifiedByUid:'admin',paymentVerified:true,usedMatchId:''}}})).totalDue,0);
});
test('preview rejects unauthorized callers before reading member data',async()=>{
  await assert.rejects(previewMeetingBilling({auth:{uid:'visitor'},data:{applicationId:id}},fakeDb(app('male')),async()=>false),error=>error.code==='permission-denied');
  await assert.rejects(previewMeetingBilling({auth:null,data:{applicationId:id}},fakeDb(app('male')),async()=>true),error=>error.code==='unauthenticated');
});
test('next-proposal preview uses the agreed standard without rewriting member data',async()=>{
  const original=app('female');
  const output=await previewMeetingBilling({auth:{uid:'admin'},data:{applicationId:id}},fakeDb(original),async()=>true);
  assert.equal(output.current.totalDue,15000);
  assert.equal(output.simulation.totalDue,15000);
  assert.equal(output.billingEnabled,true);
  assert.equal(original.billingBenefits,undefined);
});
test('reserved credit used by another match cannot be shown as available',async()=>{
  const original=app('male',20000,{currentProposal:{matchId:'currentMatch'},billingBenefits:{unusedFeeBalance:5000,reservedFeeMatchId:'otherMatch'}});
  const output=await previewMeetingBilling({auth:{uid:'admin'},data:{applicationId:id}},fakeDb(original),async()=>true);
  assert.equal(output.simulation,null);
  assert.match(output.warning,/예약된 혜택/);
});
