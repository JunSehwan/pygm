// External-first-meeting women's voucher: admin records physical delivery only.
// Eligibility/20-person cap is reserved by the normal-meeting feedback lifecycle.
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const admin=require('firebase-admin');
const {isAdminUid}=require('./twoWeeksCallerAuth');
if (!admin.apps.length) admin.initializeApp();
const valid=id=>typeof id==='string' && /^[A-Za-z0-9_-]{10,120}$/.test(id);
async function manageGiftVoucher(request,db=admin.firestore(),authorize=isAdminUid) {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated','로그인이 필요합니다.');
  if (!await authorize(request.auth.uid)) throw new HttpsError('permission-denied','관리자만 상품권 기록을 확인할 수 있습니다.');
  const applicationId=request.data?.applicationId;
  if (!valid(applicationId)) throw new HttpsError('invalid-argument','회원 식별정보가 올바르지 않습니다.');
  const action=request.data?.action || 'get';
  if (!['get','mark_paid'].includes(action)) throw new HttpsError('invalid-argument','지원하지 않는 요청입니다.');
  const claimRef=db.collection('twoweeksGiftVoucherClaims').doc(applicationId);
  if (action==='get') {
    const snap=await claimRef.get();
    if (!snap.exists) return {ok:true,eligible:false};
    const claim=snap.data();
    return {ok:true,eligible:true,matchId:claim.matchId,amount:claim.amount,
      status:claim.status,sequence:claim.sequence,paidAtClient:claim.paidAtClient||''};
  }
  const memo=String(request.data?.memo||'').trim().slice(0,150);
  const operationId=String(request.data?.operationId||'');
  if (memo.length<2 || !valid(operationId)) throw new HttpsError('invalid-argument','실제 발송 기록과 작업 ID를 입력해주세요.');
  return db.runTransaction(async tx=>{
    const appRef=db.collection('twoweeksApplications').doc(applicationId);
    const [claimSnap,appSnap]=await Promise.all([tx.get(claimRef),tx.get(appRef)]);
    if (!claimSnap.exists || !appSnap.exists) throw new HttpsError('not-found','상품권 대상 회원이 아닙니다.');
    const claim=claimSnap.data();
    if (claim.status==='paid') {
      if (claim.operationId===operationId && claim.paidByUid===request.auth.uid)
        return {ok:true,alreadyProcessed:true};
      throw new HttpsError('already-exists','이미 지급 완료한 상품권입니다.');
    }
    if (claim.status!=='pending' || claim.amount!==10000 || claim.sequence<1 || claim.sequence>20 ||
        claim.matchId !== appSnap.data()?.billingBenefits?.giftVoucher?.matchId) {
      throw new HttpsError('failed-precondition','상품권 대상 및 지급 이력을 확인해주세요.');
    }
    const now=new Date().toISOString();
    tx.update(claimRef,{status:'paid',memo,operationId,paidByUid:request.auth.uid,
      paidAt:admin.firestore.FieldValue.serverTimestamp(),paidAtClient:now});
    tx.update(appRef,{'billingBenefits.giftVoucher.status':'paid',
      'billingBenefits.giftVoucher.paidByUid':request.auth.uid,
      'billingBenefits.giftVoucher.paidAtClient':now,updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    return {ok:true,alreadyProcessed:false};
  });
}
const manageTwoWeeksGiftVoucher=onCall({region:'asia-northeast3',timeoutSeconds:45},req=>manageGiftVoucher(req));
module.exports={manageGiftVoucher,manageTwoWeeksGiftVoucher};
