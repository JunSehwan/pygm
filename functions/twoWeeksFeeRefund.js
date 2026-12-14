// Unused paid meeting fees are separate from refundable deposits. No bank
// transfer is performed by this service; admin records an external payment.
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const admin=require('firebase-admin');
const {assertApplicationOwner,isAdminUid}=require('./twoWeeksCallerAuth');
if (!admin.apps.length) admin.initializeApp();
const valid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{8,120}$/.test(x);
async function manageFeeRefund(request,db=admin.firestore(),authorize=isAdminUid,verifyOwner=assertApplicationOwner) {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated','로그인이 필요합니다.');
  const {applicationId,action,operationId}=request.data||{};
  const memo=String(request.data?.memo||'').trim().slice(0,200);
  if (!valid(applicationId) || !valid(operationId) || !['request','approve','reject'].includes(action))
    throw new HttpsError('invalid-argument','이용료 환불 요청정보를 확인해주세요.');
  if (action==='request') await verifyOwner(request,applicationId,{allowAdmin:false});
  else if (!await authorize(request.auth.uid)) throw new HttpsError('permission-denied','관리자만 환불 확정할 수 있습니다.');
  if (action==='approve' && (request.data?.manualRefundConfirmed!==true || memo.length<5))
    throw new HttpsError('invalid-argument','외부 계좌 환불을 완료한 뒤 처리 증빙을 5자 이상 기록해주세요.');
  const appRef=db.collection('twoweeksApplications').doc(applicationId);
  const opRef=db.collection('twoweeksBillingAdminOperations').doc(operationId);
  return db.runTransaction(async tx=>{
    const [appSnap,opSnap]=await Promise.all([tx.get(appRef),tx.get(opRef)]);
    if(opSnap.exists) {
      const prev=opSnap.data();
      if(prev.action===`fee_refund_${action}`&&prev.applicationId===applicationId&&prev.actorUid===request.auth.uid)
        return {ok:true,alreadyProcessed:true};
      throw new HttpsError('already-exists','중복 작업 ID입니다.');
    }
    if(!appSnap.exists)throw new HttpsError('not-found','신청서를 찾지 못했습니다.');
    const app=appSnap.data();
    const b=app.billingBenefits||{};
    const credit=Number(b.unusedFeeBalance||0);
    const refund=b.feeRefundRequest||{};
    const timestamp=new Date().toISOString();
    if (!Number.isSafeInteger(credit)||credit<0) throw new HttpsError('failed-precondition','이용료 잔액을 확인해주세요.');
    const patch={updatedAt:admin.firestore.FieldValue.serverTimestamp()};
    let amount=0;
    if(action==='request') {
      if(b.reservedFeeMatchId || app.currentProposal?.matchId ||
          (app.matchingStatus && ['proposed','accepted','mutualAccepted','confirmed'].includes(app.matchingStatus)))
        throw new HttpsError('failed-precondition','진행 중인 만남 또는 예약된 이용료가 있습니다.');
      if(refund.status==='requested' || refund.status==='processing') throw new HttpsError('already-exists','이미 환불을 검토 중입니다.');
      if(credit<5000 || credit%5000!==0) throw new HttpsError('failed-precondition','환불할 미사용 이용료가 없습니다.');
      amount=credit;
      patch['billingBenefits.feeRefundRequest']={status:'requested',amount,
        requestedAtClient:timestamp,operationId};
    } else {
      if(refund.status!=='requested' || !Number.isSafeInteger(Number(refund.amount)) ||
          Number(refund.amount)<=0 || Number(refund.amount)>credit || b.reservedFeeMatchId || app.currentProposal?.matchId)
        throw new HttpsError('failed-precondition','환불 대상 금액 또는 진행 중인 소개를 확인해주세요.');
      amount=Number(refund.amount);
      patch['billingBenefits.feeRefundRequest']={...refund,status:action==='approve'?'paid':'rejected',
        processedAtClient:timestamp,adminUid:request.auth.uid,memo,operationId};
      if(action==='approve') {
        const history=Array.isArray(b.feeHistory)?b.feeHistory:[];
        const entryId=`fee_refund_${operationId}`;
        if(history.some(h=>h.id===entryId)) throw new HttpsError('already-exists','이미 처리된 환불 이력입니다.');
        patch['billingBenefits.unusedFeeBalance']=credit-amount;
        patch['billingBenefits.feeHistory']=[...history,{id:entryId,type:'refund',amount,
          reason:memo,adminUid:request.auth.uid,createdAtClient:timestamp}];
      }
    }
    tx.update(appRef,patch);
    tx.create(opRef,{action:`fee_refund_${action}`,applicationId,actorUid:request.auth.uid,
      amount,createdAtClient:timestamp});
    return {ok:true,alreadyProcessed:false,amount};
  });
}
const manageTwoWeeksFeeRefund=onCall({region:'asia-northeast3',timeoutSeconds:60},r=>manageFeeRefund(r));
module.exports={manageFeeRefund,manageTwoWeeksFeeRefund};
