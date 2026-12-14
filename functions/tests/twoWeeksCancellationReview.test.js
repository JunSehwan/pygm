const {test}=require('node:test');
const assert=require('node:assert/strict');
const {reviewTwoWeeksCancellation}=require('../twoWeeksCancellationReview');
const {POLICY_VERSION}=require('../twoWeeksBillingPolicy');
const matchId='match_review_001', appId='application_0001', otherId='application_0002';
const data=(waived=false)=>({
  [`twoweeksMatches/${matchId}`]:{
    status:'cancelled',maleApplicationId:appId,femaleApplicationId:otherId,
    pricingPolicySnapshot:{version:POLICY_VERSION},
    cancellation:{status:'completed',reviewStatus:'pending',policyVersion:POLICY_VERSION,
      byApplicationId:appId,potentialDeduction:waived?0:10000,depositRequired:waived?0:20000,
      depositWaived:waived,wasManuallyPaused:false},
  },
  [`twoweeksApplications/${appId}`]:{
    lastCancelledMatchId:matchId, matchingStatus:'paused',matchingPauseReason:'cancellation_review',nextRoundStatus:'admin_review',
    deposit:waived?{policy:'waived',status:'waived',balance:0,history:[],totalDeducted:0}: 
      {policy:'required',status:'confirmed',balance:20000,reviewHoldAmount:10000,totalDeducted:0,history:[]},
  },
});
function memoryDb(rows){
  let writeCount=0;
  const refs=(key)=>({key});
  const store=structuredClone(rows);
  const db={
    collection:(name)=>({doc:(id)=>refs(`${name}/${id}`)}),
    runTransaction:async(work)=>{
      const writes=[];
      const tx={get:async(ref)=>({exists:Object.hasOwn(store,ref.key),data:()=>structuredClone(store[ref.key])}),
        update:(ref,patch)=>writes.push({key:ref.key,patch})};
      const output=await work(tx);
      for(const {key,patch} of writes){
        for(const [field,value] of Object.entries(patch)){
          const parts=field.split('.');let target=store[key];
          for(const part of parts.slice(0,-1)) target=target[part] ||= {};
          target[parts.at(-1)]=value;
        }
        writeCount++;
      }
      return output;
    },
  };
  return {db,rows:store,getWriteCount:()=>writeCount};
}
const args=(action='approve',amount=10000,operationId='review_operation_0001')=>({auth:{uid:'admin'},data:{
  matchId,operationId,action,amount,reason:'unilateral',memo:'취소 귀책 확인 완료',
}});
test('admin decision transaction debits once and releases pending hold',async()=>{
  const {db,rows,getWriteCount}=memoryDb(data());
  const first=await reviewTwoWeeksCancellation(args(),db,async()=>true);
  assert.equal(first.deductionAmount,10000);
  assert.equal(rows[`twoweeksApplications/${appId}`].deposit.balance,10000);
  assert.equal(rows[`twoweeksApplications/${appId}`].deposit.totalDeducted,10000);
  assert.equal(rows[`twoweeksApplications/${appId}`].deposit.reviewHoldAmount,0);
  assert.equal(rows[`twoweeksApplications/${appId}`].deposit.history.length,1);
  const writes=getWriteCount();
  assert.equal((await reviewTwoWeeksCancellation(args(),db,async()=>true)).alreadyProcessed,true);
  assert.equal(getWriteCount(),writes);
  await assert.rejects(reviewTwoWeeksCancellation(args('approve',10000,'review_operation_0002'),db,async()=>true),e=>e.code==='already-exists');
});
test('waiver leaves deposit intact and creates no deduction entry',async()=>{
  const {db,rows}=memoryDb(data());
  const result=await reviewTwoWeeksCancellation(args('waive',0),db,async()=>true);
  assert.equal(result.deductionAmount,0);
  assert.equal(rows[`twoweeksApplications/${appId}`].deposit.balance,20000);
  assert.equal(rows[`twoweeksApplications/${appId}`].deposit.history.length,0);
});
test('mutual cancellation cannot debit a deposit and can be recorded at zero',async()=>{
  const {db,rows,getWriteCount}=memoryDb(data());
  const request=args('approve',5000);
  request.data.reason='mutual_agreement';
  await assert.rejects(reviewTwoWeeksCancellation(request,db,async()=>true),e=>e.code==='invalid-argument');
  assert.equal(getWriteCount(),0);
  const approval=await reviewTwoWeeksCancellation({...request,data:{...request.data,action:'waive',amount:0}},db,async()=>true);
  assert.equal(approval.deductionAmount,0);
  assert.equal(rows[`twoweeksApplications/${appId}`].deposit.balance,20000);
});
test('future external deposit waiver cannot invent a monetary penalty',async()=>{
  const {db}=memoryDb(data(true));
  await assert.rejects(reviewTwoWeeksCancellation(args(),db,async()=>true),e=>e.code==='failed-precondition');
  const valid=await reviewTwoWeeksCancellation(args('waive',0),db,async()=>true);
  assert.equal(valid.deductionAmount,0);
});
test('cannot exceed frozen potential or current balance',async()=>{
  const {db,rows}=memoryDb(data());
  await assert.rejects(reviewTwoWeeksCancellation(args('approve',10001),db,async()=>true),e=>e.code==='failed-precondition');
  rows[`twoweeksApplications/${appId}`].deposit.balance=8000;
  await assert.rejects(reviewTwoWeeksCancellation(args(),db,async()=>true),e=>e.code==='failed-precondition');
});
test('non-admin and invalid operation rejected without writes',async()=>{
  const {db,getWriteCount}=memoryDb(data());
  await assert.rejects(reviewTwoWeeksCancellation(args(),db,async()=>false),e=>e.code==='permission-denied');
  await assert.rejects(reviewTwoWeeksCancellation({...args(),data:{...args().data,operationId:'?'}},db,async()=>true),e=>e.code==='invalid-argument');
  assert.equal(getWriteCount(),0);
});
