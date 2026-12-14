// Admin-only final decision for FUTURE billed-match cancellation.
// This callable never operates on a legacy cancellation and never acts before
// cancellation is recorded. All balance/history changes are transactional.
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const {isAdminUid} = require('./twoWeeksCallerAuth');
const {POLICY_VERSION} = require('./twoWeeksBillingPolicy');
const {getBalance} = require('./twoWeeksDepositPolicy');
const {isMatchingRestricted} = require('./twoWeeksSanctionPolicy');

if (!admin.apps.length) admin.initializeApp();

const REASONS = new Set(['unilateral','mutual_agreement','accident','illness','operational','other']);
const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{8,120}$/.test(id);
function validateReviewInput(data = {}) {
  if (!validId(data.matchId) || !validId(data.operationId) || !['approve','waive'].includes(data.action) ||
      !REASONS.has(data.reason) || typeof data.memo !== 'string' || data.memo.trim().length < 3 || data.memo.trim().length > 300) {
    throw new HttpsError('invalid-argument','만남·승인 사유·메모를 확인해주세요.');
  }
  const amount = Number(data.amount || 0);
  if (data.action === 'approve' && (!Number.isSafeInteger(amount) || amount < 0)) {
    throw new HttpsError('invalid-argument','승인할 차감 금액을 확인해주세요.');
  }
  if (data.reason === 'mutual_agreement' && amount > 0) {
    throw new HttpsError('invalid-argument','양측 합의 취소는 보증금을 차감할 수 없습니다.');
  }
  if (data.action === 'waive' && amount !== 0) throw new HttpsError('invalid-argument','면제 처리는 차감 금액이 0원이어야 합니다.');
  return {matchId:data.matchId,operationId:data.operationId,action:data.action,
    amount,reason:data.reason,memo:data.memo.trim()};
}
async function reviewTwoWeeksCancellation(request, db = admin.firestore(), authorize = isAdminUid) {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated','관리자 인증이 필요합니다.');
  if (!await authorize(request.auth.uid)) throw new HttpsError('permission-denied','관리자만 차감 여부를 확정할 수 있습니다.');
  const input=validateReviewInput(request.data);
  const matchRef=db.collection('twoweeksMatches').doc(input.matchId);
  return db.runTransaction(async(tx)=>{
    const matchSnap=await tx.get(matchRef);
    if (!matchSnap.exists) throw new HttpsError('not-found','취소된 만남을 찾지 못했습니다.');
    const match=matchSnap.data() || {};
    const previous=match.cancellation || {};
    if (match.pricingPolicySnapshot?.version !== POLICY_VERSION || previous.policyVersion !== POLICY_VERSION ||
        match.status !== 'cancelled' || previous.status !== 'completed') {
      throw new HttpsError('failed-precondition','새 요금정책의 종료된 만남만 검토할 수 있습니다.');
    }
    if (previous.reviewStatus === 'completed') {
      if (previous.reviewOperationId === input.operationId && previous.reviewedByUid === request.auth.uid &&
          previous.reviewAction === input.action && previous.reviewReason === input.reason &&
          previous.reviewMemo === input.memo && Number(previous.deductionAmount || 0) === (input.action === 'waive' ? 0 : input.amount)) {
        return {ok:true,alreadyProcessed:true,deductionAmount:Number(previous.deductionAmount || 0)};
      }
      throw new HttpsError('already-exists','이미 관리자 최종 검토가 완료된 취소입니다.');
    }
    if (previous.reviewStatus !== 'pending') throw new HttpsError('failed-precondition','검토 대기 상태가 아닙니다.');
    const applicationId=String(previous.byApplicationId || '');
    const participants=[match.maleApplicationId,match.femaleApplicationId];
    if (!participants.includes(applicationId) || participants[0] === participants[1]) {
      throw new HttpsError('failed-precondition','취소 회원 정보를 확인해주세요.');
    }
    const applicationRef=db.collection('twoweeksApplications').doc(applicationId);
    const appSnap=await tx.get(applicationRef);
    if (!appSnap.exists) throw new HttpsError('not-found','취소 회원 정보가 없습니다.');
    const app=appSnap.data() || {};
    const previousReviewPause=String(app.matchingPauseReason || '');
    if (app.lastCancelledMatchId !== input.matchId ||
        !['cancellation_review','user_paused','admin_override'].includes(previousReviewPause) ||
        (app.currentProposal?.matchId && app.currentProposal.matchId !== input.matchId)) {
      throw new HttpsError('failed-precondition','회원의 현재 매칭 상태가 변경되어 관리자 확인이 필요합니다.');
    }
    const potential=Number(previous.potentialDeduction);
    const actual=input.action === 'waive' ? 0 : input.amount;
    const balance=getBalance(app.deposit || {});
    if (!Number.isSafeInteger(potential) || potential < 0 || potential > 20000 || actual > potential || actual > balance) {
      throw new HttpsError('failed-precondition','예상 차감액과 현재 예치금 잔액을 확인해주세요.');
    }
    if (previous.depositWaived === true && actual > 0) {
      throw new HttpsError('failed-precondition','보증금 면제 만남은 금전 차감을 할 수 없습니다.');
    }
    const history=Array.isArray(app.deposit?.history) ? app.deposit.history : [];
    const historyId=`cancel_review_${input.matchId}_${applicationId}`;
    if (history.some((row)=>row?.id === historyId)) throw new HttpsError('already-exists','이미 보증금 처리 내역이 있습니다.');
    const after=balance-actual;
    const required=Number(previous.depositRequired || 0);
    const topUp=Math.max(0,required-after);
    const restricted=isMatchingRestricted(app) || app.nextRoundStatus === 'sanction_restricted';
    const manualPause=previous.wasManuallyPaused === true || ['user_paused','admin_override'].includes(previousReviewPause);
    const paused=restricted || manualPause;
    const nowClient=new Date().toISOString();
    const field=admin.firestore.FieldValue;
    tx.update(applicationRef,{
      'deposit.balance':after,
      'deposit.reviewHoldAmount':0,
      'billingBenefits.lastPaidPolicyVersion':POLICY_VERSION,
      'deposit.totalDeducted':Number(app.deposit?.totalDeducted || 0)+actual,
      'deposit.topUpRequiredAmount':topUp,
      'deposit.history':actual ? [...history,{id:historyId,type:'deduction',matchId:input.matchId,
        amount:actual,balanceAfter:after,reason:input.reason,note:input.memo,adminUid:request.auth.uid,createdAtClient:nowClient}] : history,
      ...require('./twoWeeksBillingLifecycle').releaseReservationFields({...app,id:applicationId},input.matchId,field),
      matchingStatus:paused?'paused':'not_started',
      matchingAvailability:paused?'paused':'active',
      nextRoundStatus:restricted?'sanction_restricted':manualPause?'user_paused':'ready',
      matchingPauseReason:paused?restricted?'sanction_restricted':'user_paused':field.delete(),
      updatedAt:field.serverTimestamp(),
    });
    tx.update(matchRef,{
      'cancellation.reviewStatus':'completed',
      'cancellation.reviewOperationId':input.operationId,
      'cancellation.reviewAction':input.action,
      'cancellation.reviewReason':input.reason,
      'cancellation.reviewMemo':input.memo,
      'cancellation.reviewedByUid':request.auth.uid,
      'cancellation.reviewedAt':field.serverTimestamp(),
      'cancellation.reviewedAtClient':nowClient,
      'cancellation.deductionAmount':actual,
      'cancellation.balanceAfter':after,
      'cancellation.topUpRequiredAmount':topUp,
      updatedAt:field.serverTimestamp(),
    });
    return {ok:true,alreadyProcessed:false,deductionAmount:actual,balanceAfter:after,topUpRequiredAmount:topUp};
  });
}
const resolveTwoWeeksCancellationReview=onCall({region:'asia-northeast3',timeoutSeconds:60},request=>reviewTwoWeeksCancellation(request));
module.exports={resolveTwoWeeksCancellationReview,reviewTwoWeeksCancellation,validateReviewInput};
