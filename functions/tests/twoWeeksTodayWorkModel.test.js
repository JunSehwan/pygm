const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const pathToModel = pathToFileURL(path.resolve(__dirname,'../../components/TwoWeeksAdmin/todayWorkModel.mjs')).href;
test('today tasks count pending members and payments from full data',async()=>{
  const {getAdminTodoCounts}=await import(pathToModel);
  const apps=[{id:'a',reviewStatus:'pending'},{id:'b',reviewStatus:'incomplete',deposit:{refundRequest:{status:'requested'}}}];
  const matches=[{id:'m',maleApplicationId:'a',femaleApplicationId:'b',status:'mutualAccepted',scheduleStatus:'deposit_pending',paymentGate:{members:{a:{status:'pending'},b:{status:'confirmed'}}}}];
  const counts=getAdminTodoCounts(apps,matches);
  assert.equal(counts.review,1);
  assert.equal(counts.incomplete,1);
  assert.equal(counts.payment,1);
  assert.equal(counts.refund,1);
});
test('closed matches do not count as pending payment',async()=>{
  const {getAdminTodoCounts}=await import(pathToModel);
  const counts=getAdminTodoCounts([],[{id:'m',maleApplicationId:'a',femaleApplicationId:'b',status:'cancelled',scheduleStatus:'deposit_pending',paymentGate:{members:{a:{status:'pending'}}}}]);
  assert.equal(counts.payment,0);
});

test('today work contains only currently paused no-response review members',async()=>{
  const {getAdminTodoCounts}=await import(pathToModel);
  const reviewPause=(id, extra={})=>({id,matchingStatus:'paused',nextRoundStatus:'admin_review',matchingPauseReason:'proposal_no_response',...extra});
  const apps=[
    reviewPause('a'),
    reviewPause('b',{matchingPauseReason:'schedule_no_response'}),
    reviewPause('qa',{testMode:true}),
    reviewPause('dummy',{isDummy:true}),
    reviewPause('old',{matchingStatus:'not_started'}),
    {id:'history',matchingStatus:'not_started',penaltyStats:{totalNoResponseCount:3}},
    {id:'voluntary',matchingStatus:'paused',nextRoundStatus:'user_paused',matchingPauseReason:'proposal_no_response'},
    {id:'sanction',matchingStatus:'paused',nextRoundStatus:'admin_review',matchingPauseReason:'sanction_restricted'},
    {id:'legacy',matchingStatus:'paused',nextRoundStatus:'admin_review',scheduleStatus:'schedule_expired'},
    {id:'held',matchingStatus:'paused',nextRoundStatus:'admin_review',penaltyStats:{totalNoResponseCount:2,lastAdminDecision:'review_held'}},
    {id:'cancellation',matchingStatus:'paused',nextRoundStatus:'admin_review',matchingPauseReason:'cancellation_review',penaltyStats:{totalNoResponseCount:2,lastAdminDecision:'review_held'}},
  ];
  const counts=getAdminTodoCounts(apps,[]);
  assert.equal(counts.noResponseReview,4);
});

 test('pending future cancellation is shown under a separate admin review task',async()=>{
  const {getAdminTodoCounts}=await import(pathToModel);
  const apps=[{id:'c',matchingStatus:'paused',nextRoundStatus:'admin_review',matchingPauseReason:'cancellation_review'}];
  const rows=[{id:'c1',status:'cancelled',cancellation:{reviewStatus:'pending'}},
    {id:'legacy',status:'cancelled',cancellation:{reviewStatus:'completed'}}];
  const count=getAdminTodoCounts(apps,rows);
  assert.equal(count.noResponseReview,0);
  assert.equal(count.cancellationReview,1);
});
