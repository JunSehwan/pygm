// Resolve a billed match whose feedback deadline passed without sufficient
// confirmation. Never spend a fee credit automatically in an ambiguous case.
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const admin=require('firebase-admin');
const {isAdminUid}=require('./twoWeeksCallerAuth');
const {POLICY_VERSION}=require('./twoWeeksBillingPolicy');
const {finalizeMeetingFee,releaseReservationFields,isPaidMember}=require('./twoWeeksBillingLifecycle');
const {isMatchingRestricted}=require('./twoWeeksSanctionPolicy');
if (!admin.apps.length) admin.initializeApp();
const valid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{8,120}$/.test(id);
async function reviewPaidMeeting(request,db=admin.firestore(),authorize=isAdminUid) {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated','로그인이 필요합니다.');
  if (!await authorize(request.auth.uid)) throw new HttpsError('permission-denied','관리자만 결정할 수 있습니다.');
  const {matchId,operationId,decision}=request.data||{};
  const memo=String(request.data?.memo||'').trim();
  if (!valid(matchId)||!valid(operationId)||!['met','not_met'].includes(decision)||memo.length<10||memo.length>300)
    throw new HttpsError('invalid-argument','판정 사유를 10자 이상 기록해주세요.');
  const matchRef=db.collection('twoweeksMatches').doc(matchId);
  return db.runTransaction(async tx=>{
    const matchSnap=await tx.get(matchRef);
    if (!matchSnap.exists) throw new HttpsError('not-found','만남 정보를 찾지 못했습니다.');
    const m=matchSnap.data()||{};
    if (m.paidOutcomeReview?.status==='completed') {
      if (m.paidOutcomeReview.operationId===operationId && m.paidOutcomeReview.adminUid===request.auth.uid)
        return {ok:true,alreadyProcessed:true};
      throw new HttpsError('already-exists','이미 처리 완료한 만남입니다.');
    }
    if (m.pricingPolicySnapshot?.version!==POLICY_VERSION||m.feedbackStatus!=='paid_review_pending'||
        m.paidOutcomeReview?.status!=='pending')
      throw new HttpsError('failed-precondition','금전 처리를 보류한 만남만 검토할 수 있습니다.');
    const ids=[m.maleApplicationId,m.femaleApplicationId];
    if (!ids[0]||!ids[1]||ids[0]===ids[1]) throw new HttpsError('failed-precondition','회원 식별정보가 없습니다.');
    const refs=ids.map(id=>db.collection('twoweeksApplications').doc(id));
    const snaps=await Promise.all(refs.map(ref=>tx.get(ref)));
    if (snaps.some(s=>!s.exists)) throw new HttpsError('not-found','참여자 정보를 찾지 못했습니다.');
    const now=new Date().toISOString();
    const field=admin.firestore.FieldValue;
    // When the operator verifies a normal meeting after a feedback timeout,
    // preserve the same manual-voucher eligibility as the automatic both-met
    // lifecycle. The woman must have actually submitted her private feedback.
    const femaleIndex=ids.indexOf(m.femaleApplicationId);
    const female=femaleIndex>=0 ? {id:ids[femaleIndex],...snaps[femaleIndex].data()} : null;
    const femaleSnapshot=m.pricingPolicySnapshot?.members?.[m.femaleApplicationId]||{};
    const ext=female?.billingBenefits?.externalFirstMeeting||{};
    const privateSnap=decision==='met' && female
      ? await tx.get(db.collection('twoweeksFeedbackPrivate').doc(matchId)) : null;
    const privateRows=privateSnap?.data()?.feedbacks || m.feedbacks || {};
    const eligibleGift=Boolean(decision==='met' && female &&
      femaleSnapshot.policyVersion===POLICY_VERSION && femaleSnapshot.externalOnly!==true && femaleSnapshot.feeSource==='external_paid' &&
      ext.status==='reserved' && ext.reservedMatchId===matchId && !ext.usedMatchId &&
      !female.lastCompletedMatchId && privateRows[female.id]?.meetingResult==='met');
    let giftPatch={};
    if (eligibleGift) {
      const claimRef=db.collection('twoweeksGiftVoucherClaims').doc(female.id);
      const campaignRef=db.collection('twoweeksGiftVoucherCampaigns').doc('external_first_meeting_2026');
      const [claim,campaign]=await Promise.all([tx.get(claimRef),tx.get(campaignRef)]);
      if (!claim.exists) {
        const count=Number(campaign?.data()?.reservedCount||0);
        if (!Number.isInteger(count)||count<0||count>20)
          throw new HttpsError('failed-precondition','상품권 지급 선착순 기록을 확인해주세요.');
        if (count<20) {
          tx.create(claimRef,{applicationId:female.id,matchId,amount:10000,sequence:count+1,
            status:'pending',campaignId:'external_first_meeting_2026',completedAtClient:now,
            completedAt:field.serverTimestamp(),source:'operator_verified_normal_meeting'});
          tx.set(campaignRef,{reservedCount:count+1,limit:20,amountPerPerson:10000,
            updatedAt:field.serverTimestamp()},{merge:true});
          giftPatch={'billingBenefits.giftVoucher':{status:'pending',matchId,amount:10000,sequence:count+1}};
        }
      }
    }
    for (let i=0;i<ids.length;i++) {
      const id=ids[i],app={id,...snaps[i].data()};
      if (app.currentProposal?.matchId && app.currentProposal.matchId!==matchId)
        throw new HttpsError('failed-precondition','이미 다음 소개가 시작된 회원이 있습니다.');
      const snapshot=m.pricingPolicySnapshot?.members?.[id]||{};
      const feePatch=decision==='met'&&isPaidMember(snapshot)
        ? finalizeMeetingFee(app,matchId,snapshot,field,now)
        : releaseReservationFields(app,matchId,field);
      const paused=isMatchingRestricted(app)||['user_paused','admin_override'].includes(app.matchingPauseReason)||
        ['requested','processing','approved'].includes(app.deposit?.refundRequest?.status);
      tx.update(refs[i],{...feePatch,...(id===m.femaleApplicationId?giftPatch:{}),
        ...(isPaidMember(snapshot)?{'billingBenefits.lastPaidPolicyVersion':POLICY_VERSION}:{}),currentProposal:field.delete(),schedule:field.delete(),
        matchingStatus:paused?'paused':'not_started',matchingAvailability:paused?'paused':'active',
        matchingPauseReason:paused?(app.matchingPauseReason||'refund_requested'):field.delete(),
        nextRoundStatus:paused?(app.nextRoundStatus||'refund_requested'):'ready',
        scheduleStatus:'not_started',meetingStatus:'not_started',
        ...(decision==='met'?{lastCompletedMatchId:matchId,lastCompletedAt:field.serverTimestamp(),lastCompletedAtClient:now}:{}),
        updatedAt:field.serverTimestamp()});
    }
    tx.update(matchRef,{feedbackStatus:decision==='met'?'completed':'reviewed',
      nextRoundLifecycleStatus:'processed',paidOutcomeReview:{status:'completed',decision,operationId,
        adminUid:request.auth.uid,memo,reviewedAtClient:now},updatedAt:field.serverTimestamp()});
    return {ok:true,alreadyProcessed:false};
  });
}
const resolveTwoWeeksMeetingOutcome=onCall({region:'asia-northeast3',timeoutSeconds:60},req=>reviewPaidMeeting(req));
module.exports={reviewPaidMeeting,resolveTwoWeeksMeetingOutcome};
