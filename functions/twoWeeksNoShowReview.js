// Paid-policy match no-show decision. Evidence must exist in private feedback;
// only an authenticated administrator may finalize a penalty or dismiss report.
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const admin=require('firebase-admin');
const {isAdminUid}=require('./twoWeeksCallerAuth');
const {POLICY_VERSION,getAvailableDeposit}=require('./twoWeeksBillingPolicy');
const {getBalance}=require('./twoWeeksDepositPolicy');
const {releaseReservationFields}=require('./twoWeeksBillingLifecycle');
if (!admin.apps.length) admin.initializeApp();
const ACTIONS=new Set(['no_show_confirmed','self_no_show_confirmed','evidence_requested','no_show_dismissed','no_penalty_rematch']);
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{5,120}$/.test(x);
function parseRequest(data={}) {
  const {matchId,reporterApplicationId,accusedApplicationId,status,operationId}=data;
  const memo=String(data.memo||'').trim();
  if (![matchId,reporterApplicationId,accusedApplicationId,operationId].every(validId) ||
      !ACTIONS.has(status) || memo.length<3 || memo.length>300) {
    throw new HttpsError('invalid-argument','검토 대상과 사유, 처리 내용을 확인해주세요.');
  }
  return {matchId,reporterApplicationId,accusedApplicationId,status,operationId,memo};
}
function afterNoShowState(app={}, isAccused=false) {
  const manual=app.matchingPauseReason==='user_paused'||app.matchingPauseReason==='admin_override';
  const restricted=app.nextRoundStatus==='sanction_restricted';
  const pending=app.deposit?.refundRequest?.status==='requested' || app.deposit?.status==='refund_requested';
  const pause=isAccused||manual||restricted||pending;
  return {matchingStatus:pause?'paused':'not_started',matchingAvailability:pause?'paused':'active',
    nextRoundStatus:isAccused?'sanction_restricted':pending?'refund_requested':restricted?'sanction_restricted':manual?'user_paused':'ready',
    matchingPauseReason:pause ? isAccused?'sanction_restricted':pending?'refund_requested':restricted?'sanction_restricted':'user_paused' : admin.firestore.FieldValue.delete()};
}
async function resolveNoShow(request,db=admin.firestore(),authorize=isAdminUid) {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated','로그인이 필요합니다.');
  if (!await authorize(request.auth.uid)) throw new HttpsError('permission-denied','관리자만 검토할 수 있습니다.');
  const d=parseRequest(request.data);
  const matchRef=db.collection('twoweeksMatches').doc(d.matchId);
  const privateRef=db.collection('twoweeksFeedbackPrivate').doc(d.matchId);
  const operationRef=db.collection('twoweeksBillingAdminOperations').doc(d.operationId);
  return db.runTransaction(async tx=>{
    const [mSnap,fSnap,opSnap]=await Promise.all([tx.get(matchRef),tx.get(privateRef),tx.get(operationRef)]);
    if (opSnap.exists) {
      const prev=opSnap.data()||{};
      if (prev.matchId===d.matchId && prev.status===d.status && prev.adminUid===request.auth.uid)
        return {ok:true,alreadyProcessed:true};
      throw new HttpsError('already-exists','다른 요청에 사용된 처리 ID입니다.');
    }
    if (!mSnap.exists) throw new HttpsError('not-found','만남 정보를 찾지 못했습니다.');
    const m=mSnap.data()||{};
    if (m.pricingPolicySnapshot?.version !== POLICY_VERSION ||
        !['confirmed','completed'].includes(m.status) || m.noShowReviewStatus?.endsWith('_confirmed') ||
        ['no_show_dismissed','no_penalty_rematch'].includes(m.noShowReviewStatus)) {
      throw new HttpsError('failed-precondition','새 요금정책의 미처리 만남만 심사할 수 있습니다.');
    }
    const ids=[m.maleApplicationId,m.femaleApplicationId];
    if (ids.some(id=>!validId(id)) || ids[0]===ids[1] || !ids.includes(d.reporterApplicationId) ||
        !ids.includes(d.accusedApplicationId)) throw new HttpsError('failed-precondition','실제 매칭 참여자만 검토할 수 있습니다.');
    const submitted=(fSnap.exists ? fSnap.data()?.feedbacks : null)||m.feedbacks||{};
    const reported=submitted[d.reporterApplicationId]?.meetingResult;
    if (!['counterpart_no_show','self_no_show'].includes(reported)) throw new HttpsError('failed-precondition','불참 신고 기록이 없는 만남입니다.');
    const expectedAccused=reported==='self_no_show'?d.reporterApplicationId:ids.find(id=>id!==d.reporterApplicationId);
    if (d.accusedApplicationId!==expectedAccused) throw new HttpsError('failed-precondition','신고 내용과 판정 대상이 다릅니다.');
    const refs=ids.map(id=>db.collection('twoweeksApplications').doc(id));
    const snaps=await Promise.all(refs.map(ref=>tx.get(ref)));
    if (snaps.some(s=>!s.exists)) throw new HttpsError('not-found','참여자 정보가 없습니다.');
    const apps=Object.fromEntries(snaps.map((s,i)=>[ids[i],{...s.data(),id:ids[i]}]));
    const now=new Date().toISOString();
    if (d.status==='evidence_requested') {
      tx.update(matchRef,{noShowReviewStatus:'needs_review',
        [`noShowReview.${d.reporterApplicationId}`]:{status:d.status,accusedApplicationId:expectedAccused,
          memo:d.memo,reviewedByUid:request.auth.uid,reviewedAtClient:now}});
    } else {
      const confirmed=d.status==='no_show_confirmed'||d.status==='self_no_show_confirmed';
      const accused=apps[expectedAccused];
      const snapshot=m.pricingPolicySnapshot.members?.[expectedAccused];
      if (!snapshot || !Number.isSafeInteger(snapshot.depositRequired) || snapshot.depositRequired<0 || snapshot.depositRequired>20000)
        throw new HttpsError('failed-precondition','매칭 당시 보증금 금액이 불확실합니다.');
      const available=getAvailableDeposit(accused),balance=getBalance(accused.deposit||{});
      const pending=accused.deposit?.refundRequest?.status;
      if (confirmed && ['requested','pending','approved','processing'].includes(pending))
        throw new HttpsError('failed-precondition','환불 처리 중인 금액이 있어 먼저 확인해야 합니다.');
      const deduction=confirmed && !snapshot.depositWaived ? Math.min(snapshot.depositRequired,available,balance) : 0;
      const history=Array.isArray(accused.deposit?.history)?accused.deposit.history:[];
      const id=`paid_noshow_${d.matchId}_${expectedAccused}`;
      if (confirmed && history.some(row=>row.id===id)) throw new HttpsError('already-exists','이미 처리된 보증금 차감입니다.');
      const del=admin.firestore.FieldValue;
      for (const app of Object.values(apps)) {
        if (app.currentProposal?.matchId && app.currentProposal.matchId!==d.matchId)
          throw new HttpsError('failed-precondition','회원이 이미 다음 소개를 진행 중입니다.');
        const isAccused=confirmed&&app.id===expectedAccused;
        const patch={...afterNoShowState(app,isAccused),
          'billingBenefits.lastPaidPolicyVersion':POLICY_VERSION,...releaseReservationFields(app,d.matchId,del),
          currentProposal:del.delete(),schedule:del.delete(),scheduleStatus:'not_started',meetingStatus:'not_started',
          // A no-show is NOT a normal completed meeting. In particular it must
          // not consume an unused first-meeting external-platform entitlement.
          lastReviewedNoShowMatchId:d.matchId,updatedAt:del.serverTimestamp()};
        if (isAccused) {
          patch['sanctionSummary.noShowCount']=Number(app.sanctionSummary?.noShowCount||0)+1;
          patch['deposit.totalDeducted']=Number(app.deposit?.totalDeducted||0)+deduction;
          patch['deposit.balance']=balance-deduction;
          patch['deposit.topUpRequiredAmount']=Math.max(0,snapshot.depositRequired-(balance-deduction));
          if (deduction) patch['deposit.history']=[...history,{id,type:'deduction',matchId:d.matchId,
            amount:deduction,reason:'no_show_confirmed',adminUid:request.auth.uid,createdAtClient:now,balanceAfter:balance-deduction}];
        }
        tx.update(refs[ids.indexOf(app.id)],patch);
      }
      tx.update(matchRef,{noShowReviewStatus:d.status,
        [`noShowReview.${d.reporterApplicationId}`]:{status:d.status,accusedApplicationId:expectedAccused,
          deductionAmount:deduction,memo:d.memo,reviewedByUid:request.auth.uid,reviewedAtClient:now},
        feedbackStatus:'reviewed',nextRoundLifecycleStatus:'processed',updatedAt:del.serverTimestamp()});
    }
    tx.create(operationRef,{action:'paid_no_show_review',matchId:d.matchId,status:d.status,
      adminUid:request.auth.uid,createdAtClient:now});
    return {ok:true,alreadyProcessed:false};
  });
}
const resolveTwoWeeksNoShowReview=onCall({region:'asia-northeast3',timeoutSeconds:60},r=>resolveNoShow(r));
module.exports={resolveTwoWeeksNoShowReview,resolveNoShow,parseRequest};
