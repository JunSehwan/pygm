'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {manageFeeRefund}=require('../twoWeeksFeeRefund');
const {manageGiftVoucher}=require('../twoWeeksGiftVoucher');
const {resolveNoShow}=require('../twoWeeksNoShowReview');
const {reviewPaidMeeting}=require('../twoWeeksMeetingOutcomeReview');
const {POLICY_VERSION}=require('../twoWeeksBillingPolicy');
function makeDb(seed={}) {
  const data=new Map(Object.entries(seed).map(([k,v])=>[k,structuredClone(v)]));
  const doc=(path)=>({path,async get(){return snap(path);}});
  const snap=(path)=>{const v=data.get(path);return {id:path.split('/').pop(),exists:v!==undefined,data:()=>v};};
  const patch=(original,fields)=>{
    const next={...original};
    for(const [path,value] of Object.entries(fields)){
      if(path.includes('.')){
        const steps=path.split('.');let target=next;
        for(const part of steps.slice(0,-1)){target[part]={...(target[part]||{})};target=target[part];}
        target[steps.at(-1)]=value;
      }else next[path]=value;
    }
    return next;
  };
  const tx={get:async ref=>snap(ref.path),update(ref,fields){data.set(ref.path,patch(data.get(ref.path),fields));},
    set(ref,fields,{merge=false}={}){data.set(ref.path,merge?patch(data.get(ref.path)||{},fields):fields);},
    create(ref,fields){if(data.has(ref.path))throw new Error('already exists');data.set(ref.path,fields);}};
  return {data,collection:name=>({doc:id=>doc(`${name}/${id}`)}),runTransaction:fn=>fn(tx)};
}
const run=(action,applicationId,operationId,other={})=>({auth:{uid:'owner_or_admin'},
  data:{action,applicationId,operationId,...other}});
test('customer requests separate unused fee refund, manager confirms actual bank transfer, double click is idempotent',async()=>{
  const id='userRefund001';
  const db=makeDb({[`twoweeksApplications/${id}`]:{status:'approved',billingBenefits:{unusedFeeBalance:5000,feeHistory:[]}}});
  const request=run('request',id,'fee_req_001');
  assert.equal((await manageFeeRefund(request,db,async()=>true,async()=>true)).amount,5000);
  assert.equal(db.data.get(`twoweeksApplications/${id}`).billingBenefits.unusedFeeBalance,5000);
  assert.equal(db.data.get(`twoweeksApplications/${id}`).billingBenefits.feeRefundRequest.status,'requested');
  const adminReq=run('approve',id,'fee_approve_001',{manualRefundConfirmed:true,memo:'은행 계좌 이체확인완료'});
  assert.equal((await manageFeeRefund(adminReq,db,async()=>true)).amount,5000);
  assert.equal(db.data.get(`twoweeksApplications/${id}`).billingBenefits.unusedFeeBalance,0);
  assert.equal(db.data.get(`twoweeksApplications/${id}`).billingBenefits.feeHistory[0].type,'refund');
  assert.equal((await manageFeeRefund(adminReq,db,async()=>true)).alreadyProcessed,true);
});
test('unused fee cannot be refunded while an active match reserves it',async()=>{
  const id='userRefund002';
  const db=makeDb({[`twoweeksApplications/${id}`]:{billingBenefits:{unusedFeeBalance:5000,reservedFeeMatchId:'match_active'}}});
  await assert.rejects(()=>manageFeeRefund(run('request',id,'fee_req_002'),db,async()=>true,async()=>true),/진행 중인 만남/);
});
test('gift voucher is a manual paid record, never automatic sending, and is idempotent',async()=>{
  const id='femaleGift001';
  const db=makeDb({[`twoweeksApplications/${id}`]:{billingBenefits:{giftVoucher:{status:'pending',matchId:'match_paid_01',amount:10000,sequence:2}}},
    [`twoweeksGiftVoucherClaims/${id}`]:{status:'pending',amount:10000,sequence:2,matchId:'match_paid_01'}});
  const get=await manageGiftVoucher({auth:{uid:'admin1'},data:{action:'get',applicationId:id}},db,async()=>true);
  assert.equal(get.eligible,true);
  assert.equal(get.status,'pending');
  const req={auth:{uid:'admin1'},data:{action:'mark_paid',applicationId:id,memo:'상품권 전송완료',operationId:'gift_paid_01'}};
  assert.equal((await manageGiftVoucher(req,db,async()=>true)).ok,true);
  assert.equal(db.data.get(`twoweeksGiftVoucherClaims/${id}`).status,'paid');
  assert.equal((await manageGiftVoucher(req,db,async()=>true)).alreadyProcessed,true);
});
test('new paid-policy no-show records only review and penalty, not a normal completed meeting',async()=>{
  const matchId='match_no_show_001',femaleId='femaleNoShow01',maleId='maleNoShow001';
  const ext={status:'reserved',paymentVerified:true,verifiedByUid:'admin',usedMatchId:'',reservedMatchId:matchId};
  const db=makeDb({
    [`twoweeksMatches/${matchId}`]:{status:'confirmed',maleApplicationId:maleId,femaleApplicationId:femaleId,
      pricingPolicySnapshot:{version:POLICY_VERSION,members:{
        [maleId]:{policyVersion:POLICY_VERSION,gender:'male',depositRequired:20000,depositWaived:false},
        [femaleId]:{policyVersion:POLICY_VERSION,gender:'female',depositRequired:0,depositWaived:true}}}},
    [`twoweeksFeedbackPrivate/${matchId}`]:{feedbacks:{[maleId]:{meetingResult:'counterpart_no_show'}}},
    [`twoweeksApplications/${femaleId}`]:{deposit:{balance:0},currentProposal:{matchId},billingBenefits:{externalFirstMeeting:ext,reservedFeeMatchId:matchId,reservedFeeSource:'external_paid'}},
    [`twoweeksApplications/${maleId}`]:{deposit:{balance:20000},currentProposal:{matchId},billingBenefits:{reservedFeeMatchId:matchId,reservedFeeSource:'new_payment',unusedFeeBalance:5000}},
  });
  const req={auth:{uid:'admin'},data:{matchId,reporterApplicationId:maleId,accusedApplicationId:femaleId,
    status:'no_show_confirmed',operationId:'no_show_op_01',memo:'현장 미도착 확인'}};
  assert.equal((await resolveNoShow(req,db,async()=>true)).ok,true);
  const female=db.data.get(`twoweeksApplications/${femaleId}`);
  assert.equal(female.deposit.balance,0);
  assert.equal(female.lastCompletedMatchId,undefined);
  assert.equal(female.lastReviewedNoShowMatchId,matchId);
  assert.equal(female.billingBenefits.externalFirstMeeting.status,'approved');
  assert.equal(female.nextRoundStatus,'sanction_restricted');
  assert.equal(db.data.get(`twoweeksApplications/${maleId}`).billingBenefits.unusedFeeBalance,5000);
});

test('operator verified normal meeting after feedback timeout reserves a manual gift only when female private feedback exists',async()=>{
  const matchId='match_review_gift_01',maleId='maleReview001',femaleId='femaleReview001';
  const ext={status:'reserved',paymentVerified:true,verifiedByUid:'admin',usedMatchId:'',reservedMatchId:matchId};
  const db=makeDb({
    [`twoweeksMatches/${matchId}`]:{status:'completed',maleApplicationId:maleId,femaleApplicationId:femaleId,
      feedbackStatus:'paid_review_pending',paidOutcomeReview:{status:'pending'},pricingPolicySnapshot:{version:POLICY_VERSION,members:{
        [maleId]:{policyVersion:POLICY_VERSION,fee:5000,feeSource:'new_payment'},
        [femaleId]:{policyVersion:POLICY_VERSION,fee:5000,feeSource:'external_paid'}}}},
    [`twoweeksFeedbackPrivate/${matchId}`]:{feedbacks:{[femaleId]:{meetingResult:'met'}}},
    [`twoweeksApplications/${femaleId}`]:{deposit:{balance:0},currentProposal:{matchId},
      billingBenefits:{externalFirstMeeting:ext,reservedFeeMatchId:matchId,reservedFeeSource:'external_paid'}},
    [`twoweeksApplications/${maleId}`]:{deposit:{balance:20000},currentProposal:{matchId},
      billingBenefits:{reservedFeeMatchId:matchId,reservedFeeSource:'new_payment',unusedFeeBalance:5000}},
  });
  const req={auth:{uid:'admin1'},data:{matchId,operationId:'op_review_01234',decision:'met',memo:'카페 현장 양측 실제 만남 확인'}};
  assert.equal((await reviewPaidMeeting(req,db,async()=>true)).ok,true);
  assert.equal(db.data.get(`twoweeksGiftVoucherClaims/${femaleId}`).status,'pending');
  assert.equal(db.data.get('twoweeksGiftVoucherCampaigns/external_first_meeting_2026').reservedCount,1);
  assert.equal(db.data.get(`twoweeksApplications/${femaleId}`).billingBenefits.externalFirstMeeting.status,'used');
  assert.equal(db.data.get(`twoweeksApplications/${femaleId}`).billingBenefits.giftVoucher.status,'pending');
  assert.equal(db.data.get(`twoweeksApplications/${maleId}`).billingBenefits.unusedFeeBalance,0);
  assert.equal((await reviewPaidMeeting(req,db,async()=>true)).alreadyProcessed,true);
});
