const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const file=pathToFileURL(path.resolve(__dirname,'../../components/TwoWeeksAdmin/adminDataDiagnostics.js')).href;
test('financial warnings surface without altering member records',async()=>{
 const {inspectTwoWeeksAdminData}=await import(file);
 const input={id:'person_1',status:'approved',deposit:{balance:1000,pendingDeductionAmount:2000},
    billingBenefits:{feeWaivers:{available:-1},unusedFeeBalance:-5000,
      externalFirstMeeting:{status:'reserved',paymentVerified:true,reservedMatchId:''}}};
 const original=JSON.stringify(input);
 const result=inspectTwoWeeksAdminData([input],[]);
 for(const type of ['invalid_fee_waiver_balance','invalid_unused_fee_balance','deposit_hold_conflict','external_reservation_missing_match']){
  assert.ok(result.issues.some(x=>x.kind===type),type);
 }
 assert.equal(JSON.stringify(input),original);
});
test('valid benefit ledger does not create spurious warnings',async()=>{
 const {inspectTwoWeeksAdminData}=await import(file);
 const result=inspectTwoWeeksAdminData([{id:'person_1',deposit:{balance:20000,pendingDeductionAmount:5000},
 billingBenefits:{feeWaivers:{available:2},unusedFeeBalance:5000,externalFirstMeeting:{status:'approved',verifiedByUid:'admin'}}}],[]);
 for(const issue of result.issues) assert.ok(!issue.kind.startsWith('invalid_') && !issue.kind.startsWith('external_') && issue.kind !== 'deposit_hold_conflict', issue.kind);
});
