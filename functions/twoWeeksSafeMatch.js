const admin = require('firebase-admin');
const {POLICY_VERSION}=require('./twoWeeksBillingPolicy');
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {isAdminUid} = require('./twoWeeksCallerAuth');
const {hasTwoWeeksMatchingIdentity} = require('./twoWeeksTestAuth');
const {isMatchingRestricted} = require('./twoWeeksSanctionPolicy');
const {companyPairDecision, isSafetyHeld, normalizeCompanyName, companyInput} = require('./twoWeeksCompanyPolicy');
const {hasOpenProposalPointer} = require('./twoWeeksProposalDecisionPolicy');
const {aliasId} = require('./twoWeeksCompanyAdmin');
const {sanitizePublicCandidate, redactText, proposalProfileIssue} = require('./twoWeeksPublicProfilePolicy');
const {getQaReplayParticipantId, isMarkedQaApplication} = require('./twoWeeksQaReplayPolicy');
const {isParticipationEligible}=require('./twoWeeksDepositPolicy');
const {buildSchedulePolicy, PROPOSAL_RESPONSE_DUE_HOURS, SCHEDULE_STAGE_DUE_HOURS, SCHEDULE_TOTAL_DUE_HOURS} = require('./twoWeeksSchedulePolicy');
if (!admin.apps.length) admin.initializeApp();
function unavailable(app = {}, now = Date.now()) {
  if (['withdrawn','rejected','cancelled'].includes(app.status)) return '이용 중지 상태';
  const completed = app.applicationCompletedAt || app.applicationCompletedAtClient || app.applicationCompletedByUid || app.applicationCompletedSms?.status === 'sent';
  if (!(app.status === 'approved' && app.reviewStatus === 'approved') &&
      !(completed && (app.status === 'approved' || app.reviewStatus === 'approved') && app.status !== 'rejected' && app.reviewStatus !== 'rejected')) return '프로필 승인 필요';
  if (!hasTwoWeeksMatchingIdentity(app)) return '본인인증 필요';
  if (isSafetyHeld(app,now)) return '운영자 안전 검토로 신규 매칭 보류';
  if (isMatchingRestricted(app,now)) return '회원 제재로 매칭 제한 중';
  const deposit = app.deposit || {};
  if (['refund_requested','refunded'].includes(deposit.status) || ['requested','pending','processing','approved'].includes(deposit.refundRequest?.status) || Number(deposit.reviewHoldAmount || 0)) return '정산 검토 필요';
  const paidPolicy=app.billingBenefits?.lastPaidPolicyVersion==='twoweeks_billing_2026_11_v1';
  const depositEligible=paidPolicy||isParticipationEligible(deposit)||
    (deposit.status==='topup_required'&&Number(deposit.topUpRequiredAmount || 0)>0)||
    (['pending','unrequested','not_requested'].includes(String(deposit.status || 'pending'))&&
      ['later','not_requested',''].includes(String(deposit.requestStage || ''))&&!deposit.noShowResolution&&Number(deposit.totalDeducted || 0)===0);
  if(!depositEligible)return '보증금 상태 확인 필요';
  const proposal = app.currentProposal || {};
  if (hasOpenProposalPointer(proposal)) return '진행 중인 소개 있음';
  if (app.nextRoundStatus && app.nextRoundStatus !== 'ready') return '다음 회차 준비 상태 확인 필요';
  if (app.matchingAvailability && app.matchingAvailability !== 'active') return '매칭 참여 일시정지';
  if (app.matchingStatus !== 'not_started') return '현재 매칭 상태 확인 필요';
  return '';
}
function preview(app) {
  return sanitizePublicCandidate({id:app.id,roundId:app.roundId,roundLabel:app.roundLabel || '',status:app.status,
    reviewStatus:app.reviewStatus,matchingStatus:app.matchingStatus,photoRevealStatus:'proposal_visible',
    basic:{gender:app.basic?.gender || '',nickname:app.basic?.nickname || '',birthYear:app.basic?.birthYear || null,age:app.basic?.age || null,
      activityAreas:app.basic?.activityAreas || [],preferredArea:app.basic?.preferredArea || '',availableTimeSlots:app.basic?.availableTimeSlots || [],
      height:app.basic?.height || null,introduction:app.basic?.introduction || '',maritalStatus:app.basic?.maritalStatus || ''},
    identity:{jobCategory:app.identity?.jobCategory || '',companyScale:app.identity?.companyScale || '',educationLevel:app.identity?.educationLevel || '',
      representativePhoto:app.identity?.representativePhoto || null,additionalPhotos:app.identity?.additionalPhotos || []},
    profileTraits:app.profileTraits || {},matchingPreferences:{marriagePlan:app.matchingPreferences?.marriagePlan || '',childrenPlan:app.matchingPreferences?.childrenPlan || '',
      smoking:app.matchingPreferences?.smoking || '',smokingPreference:app.matchingPreferences?.smokingPreference || '',drinkingFrequency:app.matchingPreferences?.drinkingFrequency || '',
      ...(app.consents?.religionSensitive === true?{religion:app.matchingPreferences?.religion || '',religionPreference:app.matchingPreferences?.religionPreference || ''}:{})},
    disclosure:{profileDetailsVersion:'v2',proposalPhotosVisible:true,sanitizedForDashboard:true}},[app]);
}
async function createSafeMatch(request, db=admin.firestore()) {
  if (!request.auth?.uid || !await isAdminUid(request.auth.uid)) throw new HttpsError('permission-denied','관리자만 매칭을 생성할 수 있습니다.');
  const {maleApplicationId, femaleApplicationId, acknowledgedConflictCodes=[], companyConfirmationKey='', recommendationNote='', operationId} = request.data || {};
  if (![maleApplicationId,femaleApplicationId,operationId].every(id=>/^[\w-]{1,160}$/.test(id || '')) || maleApplicationId === femaleApplicationId) throw new HttpsError('invalid-argument','매칭 대상과 작업 번호를 확인해주세요.');
  const {calculateMatchingCompatibility} = await import('./shared/twoWeeksMatchingCompatibility.mjs');
  const maleRef=db.collection('twoweeksApplications').doc(maleApplicationId), femaleRef=db.collection('twoweeksApplications').doc(femaleApplicationId);
  const opRef=db.collection('twoweeksSafeMatchOperations').doc(operationId);
  return db.runTransaction(async tx=>{
    const [m,f,op] = await Promise.all([tx.get(maleRef),tx.get(femaleRef),tx.get(opRef)]);
    if (op.exists) {
      if (op.data().maleApplicationId !== maleApplicationId || op.data().femaleApplicationId !== femaleApplicationId || op.data().adminUid !== request.auth.uid) throw new HttpsError('already-exists','다른 작업에서 사용 중인 식별자입니다.');
      return {ok:true,matchId:op.data().matchId,alreadyCreated:true};
    }
    if (!m.exists || !f.exists) throw new HttpsError('not-found','매칭 대상 회원을 찾을 수 없습니다.');
    const male={...m.data(),id:m.id},female={...f.data(),id:f.id};
    const automatic=request.data?.mode==="automatic";
    const {isTestMember,strictConflicts}=require("./shared/twoWeeksExperience");
    if(automatic && [male,female].some(isTestMember))throw new HttpsError("failed-precondition","테스트 계정은 자동 제안에서 제외됩니다.");
    const strict=[...strictConflicts(male,female),...strictConflicts(female,male)];
    if(strict.length)throw new HttpsError("failed-precondition","회원 지정 필수조건 충돌 · "+[...new Set(strict)].join(", "));
    for (const a of [male,female]) { const reason=unavailable(a); if (reason) throw new HttpsError('failed-precondition',`${a.basic?.nickname || '회원'}: ${reason}`); }
    if (male.basic?.gender !== 'male' || female.basic?.gender !== 'female' || !male.roundId || male.roundId !== female.roundId) throw new HttpsError('failed-precondition','성별과 회차를 확인해주세요.');
    const aliases={};
    for (const a of [male,female]) {
      if (!companyInput(a)) continue;
      const alias = await tx.get(db.collection('twoweeksCompanyAliases').doc(aliasId(companyInput(a))));
      aliases[normalizeCompanyName(companyInput(a))]=alias.data() || {};
    }
    const decision=companyPairDecision(male,female,aliases);
    if (decision.blocked) throw new HttpsError('failed-precondition',decision.message,{code:decision.code});
    if (decision.requiresConfirmation && (automatic || companyConfirmationKey !== decision.confirmationKey)) {
      throw new HttpsError('failed-precondition',decision.message,{code:decision.code});
    }
    for (const app of [male, female]) {
      const issue = proposalProfileIssue(app);
      if (issue) throw new HttpsError('failed-precondition', `${app.basic?.nickname || '회원'}: ${issue}`);
    }
    // Excluded phone-number collection is intentionally absent until legal review.
    const score=calculateMatchingCompatibility(male,female);
    if (!score.complete) throw new HttpsError('failed-precondition','매칭 적합도 필수정보가 필요합니다.');
    const conflicts=score.blockers || [];
    if(automatic && conflicts.length)throw new HttpsError("failed-precondition","자동 제안 조건이 변경됐습니다.");
    if (conflicts.some(c=>!Array.isArray(acknowledgedConflictCodes) || !acknowledgedConflictCodes.includes(c.code))) throw new HttpsError('failed-precondition','핵심 조건 충돌을 다시 확인해주세요.');
    const history=await tx.get(db.collection('twoweeksMatches').where('maleApplicationId','==',male.id).where('femaleApplicationId','==',female.id));
    const previous=history.docs.map(d=>({id:d.id,...d.data()})).filter(m=>!(m.proposalDispatch==='recalled' && m.status==='cancelled'));
    const replay=getQaReplayParticipantId(male,female,previous);
    if (previous.length && !replay) throw new HttpsError('already-exists','같은 상대와 매칭 이력이 있습니다.');
    const matchRef=(replay||history.docs.length>0)?db.collection('twoweeksMatches').doc():db.collection('twoweeksMatches').doc(`${male.roundId}_${male.id}_${female.id}`);
    const existing=await tx.get(matchRef);
    if (existing.exists) throw new HttpsError('already-exists','이미 생성된 매칭입니다.');
    const now=new Date().toISOString(),due=new Date(Date.now()+48*3600000).toISOString();
    const note=String(recommendationNote || '').replace(/[\r\n]+/g,' ').trim().slice(0,160);
    if (redactText(note,[male,female])!==note) throw new HttpsError('invalid-argument','공개 추천 이유에서 회사·학교명과 연락처를 삭제해주세요.');
    const schedulePolicy=buildSchedulePolicy(now);
    tx.create(matchRef,{...(request.data?.dispatchProtocol===1?{proposalDispatch:'pending'}:{}),billingPolicyVersion:POLICY_VERSION,roundId:male.roundId,maleApplicationId:male.id,femaleApplicationId:female.id,
      maleName:redactText(male.basic?.nickname || '남성 회원',[male]),femaleName:redactText(female.basic?.nickname || '여성 회원',[female]),
      candidatePreviews:{[male.id]:preview(female),[female.id]:preview(male)},
      securePhotoPolicy:{proposalStageUsesClearPhotos:true,originalPhotoVisibleFromProposal:true,previewVersion:'clear_v1'},
      privacyPolicyVersion:'private_org_v1',status:'proposed',proposalStatus:'proposed',proposalDecisionPolicy:'independent_until_both_or_deadline_v1',
      scheduleStatus:'not_started',responseDueDays:2,responseDueHours:48,responseDueAtClient:due,schedulePolicy,
      scoreTotal:score.total || 0,areaOverlap:score.areaOverlap || [],timeOverlap:score.timeOverlap || [],ageDiff:score.ageDiff ?? null,
      matchingCompatibility:score,publicMatchingReasons:score.reasons || [],publicMatchingReasonVersion:score.reasonVersion || 'public_v4',
      operatorRecommendationNote:note,operatorRecommendationReviewedBy:note?request.auth.uid:'',
      compatibilityConflictReview:{status:conflicts.length?'admin_confirmed':'not_required',conflictCodes:conflicts.map(c=>c.code),conflictLabels:conflicts.map(c=>c.label),reviewedByUid:request.auth.uid,reviewedAtClient:now},
      policySnapshot:{proposalResponseDueHours:PROPOSAL_RESPONSE_DUE_HOURS,scheduleSelectionDueHours:SCHEDULE_TOTAL_DUE_HOURS,firstScheduleSelectionDueHours:SCHEDULE_STAGE_DUE_HOURS,counterpartScheduleSelectionDueHours:SCHEDULE_STAGE_DUE_HOURS,meetingWeekRule:schedulePolicy.meetingWeekRule,meetingTimeZone:schedulePolicy.timeZone,firstSelectorWins:true,photoRevealAfterScheduleConfirmed:false},
      createdByUid:request.auth.uid,createdAtClient:now,createdAt:admin.firestore.FieldValue.serverTimestamp(),updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    for (const [app,ref,counterpart] of [[male,maleRef,female],[female,femaleRef,male]]) tx.update(ref,{
      ...(isMarkedQaApplication(app)&&app.qaReplayAllowedCounterpartIds?{qaReplayAllowedCounterpartIds:admin.firestore.FieldValue.delete()}:{}),
      matchingStatus:'proposed',currentProposal:{candidateApplicationId:counterpart.id,matchId:matchRef.id,status:'proposed',response:'pending',responseDueDays:2,responseDueHours:48,responseDueAtClient:due,createdAtClient:now,createdAt:admin.firestore.FieldValue.serverTimestamp()},updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    if (decision.requiresConfirmation) tx.create(db.collection('twoweeksCompanyAudit').doc(),{
      applicationIds:[male.id,female.id],matchId:matchRef.id,action:'confirm_pair',reasonCode:decision.code,
      companyInputs:[companyInput(male),companyInput(female)],adminUid:request.auth.uid,at:now});
    tx.create(opRef,{maleApplicationId,femaleApplicationId,matchId:matchRef.id,adminUid:request.auth.uid,createdAtClient:now});
    return {ok:true,matchId:matchRef.id,alreadyCreated:false};
  });
}
module.exports={unavailable,preview,createSafeMatch,createTwoWeeksSafeMatch:onCall({region:'asia-northeast3',timeoutSeconds:60}, request => createSafeMatch(request))};
