const test=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
if(!process.env.FIRESTORE_EMULATOR_HOST||!String(process.env.GCLOUD_PROJECT || '').startsWith('demo-'))throw new Error('Run against an isolated demo emulator project only.');
// Never send SMS from integration tests, regardless of the invoking shell.
process.env.NEXT_PUBLIC_NCP_SERVICE_ID='';
const admin=require('firebase-admin');
admin.initializeApp({projectId:process.env.GCLOUD_PROJECT,storageBucket:`${process.env.GCLOUD_PROJECT}.appspot.com`});
const db=admin.firestore();
const {initializeApp,deleteApp}=require('firebase/app');
const {getAuth,connectAuthEmulator,signInWithCustomToken}=require('firebase/auth');
const {getFirestore,connectFirestoreEmulator,doc,getDoc,setDoc,updateDoc,query,collection,where,getDocs,terminate}=require('firebase/firestore');
const {getStorage,connectStorageEmulator,ref,getBytes,uploadBytes}=require('firebase/storage');
const {createSafeMatch,unavailable}=require('../twoWeeksSafeMatch');
const {reviewCompany,getCompanyReview}=require('../twoWeeksCompanyAdmin');
const {normalizeCompanyName}=require('../twoWeeksCompanyPolicy');
const {submitReport,listReports,readEvidence,manageReport,manageHold,reportHistory}=require('../twoWeeksSafetyReports');
const {manageDraft,cleanupDrafts}=require('../twoWeeksRegistrationDraft');
const {cleanupSafetyData}=require('../twoWeeksSafetyReports');
const {getTwoWeeksMatchedCandidateProfile}=require('../twoWeeksMatchedCandidateProfile');
const {manageBillingBenefit}=require('../twoWeeksBillingAdmin');
const {finalizeTwoWeeksApplicationSubmission,validateTwoWeeksApplicationSubmission}=require('../twoWeeksApplicationSubmission');
const adminUid='safety_operator',maleUid='safety_owner_m',femaleUid='safety_owner_f',otherUid='safety_outsider';
const request=(uid,data)=>({auth:{uid,token:{}},data});
const stamp=admin.firestore.Timestamp.now();
const app=(uid,gender,company,companyId)=>({uid,roundId:'round_safety',status:'approved',reviewStatus:'approved',matchingStatus:'not_started',matchingAvailability:'active',nextRoundStatus:'ready',
  basic:{gender,nickname:gender==='male'?'하루':'봄날',name:'비공개 이름',phoneNormalized:gender==='male'?'01011112222':'01033334444',phoneVerified:true,phoneVerificationSkipped:false,birthYear:1992,height:173,activityAreas:['강남구'],preferredArea:'강남구',availableTimeSlots:['토요일 낮'],introduction:'주말에 산책과 커피를 좋아해요.'},
  phoneIdentityVerification:{verified:true,phone:gender==='male'?'01011112222':'01033334444'},
  identity:{organizationName:company,schoolName:'한국대학교',jobCategory:'회사원',companyScale:'중견기업',educationLevel:'4년제 대학 졸업',representativePhoto:{url:'https://example.test/p.jpg'},additionalPhotos:[{url:'https://example.test/a.jpg'},{url:'https://example.test/b.jpg'}]},
  companyMatching:{status:'confirmed',inputKey:normalizeCompanyName(company),companyId},
  matchingPreferences:{marriagePlan:'within_2_years',childrenPlan:'discuss',smoking:'non_smoker',drinkingFrequency:'rarely'},consents:{privacy:true,profileContact:true,noShowDeposit:true,falseInfo:true},
  deposit:{status:'pending',requestStage:'later',balance:0,totalDeducted:0},createdAt:stamp});
const clients=[];
async function client(uid) {
  const app=initializeApp({apiKey:'demo-api-key',projectId:process.env.GCLOUD_PROJECT,storageBucket:`${process.env.GCLOUD_PROJECT}.appspot.com`},uid);
  const auth=getAuth(app);connectAuthEmulator(auth,`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`,{disableWarnings:true});
  await signInWithCustomToken(auth,await admin.auth().createCustomToken(uid));
  const firestore=getFirestore(app);connectFirestoreEmulator(firestore,'127.0.0.1',8188);
  const storage=getStorage(app);connectStorageEmulator(storage,'127.0.0.1',9298);
  clients.push({app,firestore});return{app,auth,db:firestore,storage};
}
let member,operator,outsider,matchId,reportId;
test.before(async()=>{
  for(const uid of [adminUid,maleUid,femaleUid,otherUid])await admin.auth().createUser({uid}).catch(e=>{if(e.code!=='auth/uid-already-exists')throw e;});
  await db.collection('adminConfig').doc('access').set({allowedUids:[adminUid]});
  for(const [id,data] of [['male_safety_01',app(maleUid,'male','삼성전자','samsung')],['female_safety_01',app(femaleUid,'female','삼성전자(주)','samsung')],['female_safety_02',app('safety_other_f','female','다른회사','other')]])await db.collection('twoweeksApplications').doc(id).set(data);
  member=await client(maleUid);operator=await client(adminUid);outsider=await client(otherUid);
});
test('Firestore rules reject direct match creation even by the administrator and reject member company/hold edits',async()=>{
  await assert.rejects(setDoc(doc(operator.db,'twoweeksMatches','forged'),{maleApplicationId:'male_safety_01',femaleApplicationId:'female_safety_01'}),{code:'permission-denied'});
  await assert.rejects(updateDoc(doc(member.db,'twoweeksApplications','male_safety_01'),{companyMatching:{status:'confirmed',companyId:'bypass'}}),{code:'permission-denied'});
  await assert.rejects(updateDoc(doc(member.db,'twoweeksApplications','male_safety_01'),{safetyHold:{active:false}}),{code:'permission-denied'});
  await assert.rejects(createSafeMatch(request(maleUid,{maleApplicationId:'male_safety_01',femaleApplicationId:'female_safety_01',operationId:'not_admin'})),{code:'permission-denied'});
});
test('server blocks same employer and missing input; unrelated default names can proceed',async()=>{
  await assert.rejects(createSafeMatch(request(adminUid,{maleApplicationId:'male_safety_01',femaleApplicationId:'female_safety_01',operationId:'same_company'})),/동일 회사/);
  const femaleRef=db.collection('twoweeksApplications').doc('female_safety_01');
  await femaleRef.update({'identity.organizationName':'',companyMatching:{status:'pending',inputKey:''}});
  await assert.rejects(createSafeMatch(request(adminUid,{maleApplicationId:'male_safety_01',femaleApplicationId:'female_safety_01',operationId:'unknown_company'})),/회사 정보가 부족/);
  await femaleRef.update({'identity.organizationName':'별도법인',companyMatching:{status:'pending',inputKey:'별도법인'}});
  const {companyPairDecision}=require('../twoWeeksCompanyPolicy');
  assert.equal(companyPairDecision((await db.doc('twoweeksApplications/male_safety_01').get()).data(),(await femaleRef.get()).data()).requiresConfirmation,false);
  assert.equal((await db.collection('twoweeksMatches').get()).size,0);
});
test('company master, alias review, pending decision and separate entity are enforced by subsequent server checks',async()=>{
  const input={applicationId:'female_safety_01',action:'confirm',standardName:'별도법인',aliases:['Other Corporation'],memo:'법인 확인',expectedInputKey:'별도법인'};
  const reviewed=await reviewCompany(request(adminUid,input));assert.equal(reviewed.review.status,'confirmed');
  const details=await getCompanyReview(request(adminUid,{applicationId:'female_safety_01'}));assert.equal(details.resolved.companyId,reviewed.review.companyId);
  assert.ok(details.companies.some(c=>c.aliases.includes('Other Corporation')));
  await assert.rejects(reviewCompany(request(adminUid,{...input,expectedInputKey:'stale'})),/회사 입력이 바뀌/);
});
test('manual holds block new server matches, expire and release without changing existing financial fields',async()=>{
  await manageHold(request(adminUid,{applicationId:'male_safety_01',active:true,days:7,reason:'외부 결제 확인'}));
  await assert.rejects(createSafeMatch(request(adminUid,{maleApplicationId:'male_safety_01',femaleApplicationId:'female_safety_01',operationId:'held'})),/보류/);
  await manageHold(request(adminUid,{applicationId:'male_safety_01',active:false,days:0,reason:'확인 완료'}));
  assert.equal((await db.collection('twoweeksApplications').doc('male_safety_01').get()).data().deposit.balance,0);
});
test('transaction protects against two simultaneous proposals for one member and returns only redacted snapshots',async()=>{
  const results=await Promise.allSettled(['female_safety_01','female_safety_02'].map((femaleApplicationId,i)=>createSafeMatch(request(adminUid,{maleApplicationId:'male_safety_01',femaleApplicationId,operationId:`concurrent_${i}`}))));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  matchId=results.find(r=>r.status==='fulfilled').value.matchId;
  const match=(await db.collection('twoweeksMatches').doc(matchId).get()).data();
  assert.equal(match.privacyPolicyVersion,'private_org_v1');
  assert.equal(match.billingPolicyVersion,'twoweeks_billing_2026_11_v1');
  await assert.rejects(updateDoc(doc(operator.db,'twoweeksMatches',matchId),{billingPolicyVersion:'legacy'}),{code:'permission-denied'});
  assert.ok(!JSON.stringify(match).includes('삼성전자'));assert.ok(!JSON.stringify(match).includes('한국대학교'));
  assert.equal((await getDoc(doc(member.db,'twoweeksMatches',matchId))).exists(),true);
  await assert.rejects(getDoc(doc(outsider.db,'twoweeksMatches',matchId)),{code:'permission-denied'});
  const queried=await getDocs(query(collection(member.db,'twoweeksMatches'),where('maleApplicationId','==','male_safety_01'),where('privacyPolicyVersion','==','private_org_v1')));assert.equal(queried.size,1);
  await assert.rejects(updateDoc(doc(operator.db,'twoweeksMatches',matchId),{candidatePreviews:{leak:{organizationName:'secret'}}}),{code:'permission-denied'});
  await updateDoc(doc(operator.db,'twoweeksMatches',matchId),{adminStatusChecked:true});
  await updateDoc(doc(member.db,'twoweeksMatches',matchId),{'preMeetingNotes.male_safety_01':{message:'테스트 메모'}});
  await updateDoc(doc(member.db,'twoweeksApplications','male_safety_01'),{inquiryLinkClicked:true});
});
test('actual mutual-acceptance transaction uses standard prices without activation and preserves a paid invoice on replay',async()=>{
  const {recordTwoWeeksProposalResponse}=require('../twoWeeksProposalRespond');
  const maleId='billing_fix_male_001',femaleId='billing_fix_female_001';
  const m=app('billing_fix_m_uid','male','법인엠','company_m');
  const f=app('billing_fix_f_uid','female','법인에프','company_f');
  m.roundId=f.roundId='round_billing_fix';
  f.deposit={policy:'waived',policySource:'female_default_2026',status:'waived',waived:true,balance:0};
  await db.collection('twoweeksApplications').doc(maleId).set(m);
  await db.collection('twoweeksApplications').doc(femaleId).set(f);
  const {matchId:createdId}=await createSafeMatch(request(adminUid,{maleApplicationId:maleId,femaleApplicationId:femaleId,operationId:'billing_fix_create'}));
  const maleRequest=request(m.uid,{viewerApplicationId:maleId,candidateApplicationId:femaleId,matchId:createdId,response:'accepted'});
  const femaleRequest=request(f.uid,{viewerApplicationId:femaleId,candidateApplicationId:maleId,matchId:createdId,response:'accepted'});
  await recordTwoWeeksProposalResponse(maleRequest);await recordTwoWeeksProposalResponse(femaleRequest);
  const matchRef=db.collection('twoweeksMatches').doc(createdId);
  const billed=(await matchRef.get()).data();
  assert.equal(billed.paymentGate.members[maleId].amountDue,25000);
  assert.equal(billed.paymentGate.members[femaleId].amountDue,15000);
  assert.equal(billed.scheduleStatus,'deposit_pending');
  const frozen=JSON.stringify(billed.pricingPolicySnapshot);
  await recordTwoWeeksProposalResponse(femaleRequest);
  assert.equal(JSON.stringify((await matchRef.get()).data().pricingPolicySnapshot),frozen);
});
test('matched-profile callable never releases employer or school after mutual acceptance',async()=>{
  await db.collection('twoweeksMatches').doc(matchId).update({status:'mutualAccepted',scheduleStatus:'ready'});
  const result=await getTwoWeeksMatchedCandidateProfile.run(request(maleUid,{viewerApplicationId:'male_safety_01',matchId}));
  assert.equal(result.candidate.identity.organizationName,'');assert.equal(result.candidate.identity.schoolName,'');assert.equal(result.candidate.identity.verificationDocument,null);
});
test('new proposal with no displayable photo is refused before any match or notification can be created', async () => {
  const maleId='missing_photo_m', femaleId='missing_photo_f';
  const m=app('no_photo_m','male','법인엠','m'), f=app('no_photo_f','female','법인에프','f');
  f.identity.representativePhoto={path:'private-only'}; f.identity.additionalPhotos=[];
  await db.collection('twoweeksApplications').doc(maleId).set(m);
  await db.collection('twoweeksApplications').doc(femaleId).set(f);
  await assert.rejects(createSafeMatch(request(adminUid,{maleApplicationId:maleId,femaleApplicationId:femaleId,operationId:'no_photo'})),/사진 확인 필요/);
  assert.equal((await db.collection('twoweeksMatches').where('maleApplicationId','==',maleId).get()).size,0);
  assert.equal((await db.collection('twoweeksApplications').doc(femaleId).get()).data().currentProposal,undefined);
});
test('legacy current proposal is private in Firestore and recovers in both directions through the real callable', async () => {
  const maleId = 'legacy_viewer_m', femaleId = 'legacy_viewer_f', id = 'legacy_active_proposal';
  const m = app(maleUid, 'male', '비공개남회사', 'cm');
  const f = app(femaleUid, 'female', '비공개여회사', 'cf');
  m.currentProposal = {matchId:id, candidateApplicationId:femaleId};
  f.currentProposal = {matchId:id, candidateApplicationId:maleId};
  f.identity.representativePhoto = 'https://example.test/older.jpg';
  const matchRef = db.collection('twoweeksMatches').doc(id);
  const maleRef = db.collection('twoweeksApplications').doc(maleId);
  const femaleRef = db.collection('twoweeksApplications').doc(femaleId);
  await Promise.all([maleRef.set(m), femaleRef.set(f), matchRef.set({
    maleApplicationId:maleId, femaleApplicationId:femaleId, status:'proposed',
    operatorRecommendationNote:'비공개남회사', paymentGate:{internal:'private'},
    candidatePreviewByApplicationId:{[maleId]:{identity:{schoolName:'한국대학교'}}},
  })]);
  await assert.rejects(getDoc(doc(member.db,'twoweeksMatches',id)), {code:'permission-denied'});
  const {recoverCurrentProfile} = await import('../../components/TwoWeeksProposal/currentProfileRecovery.mjs');
  for (const [uid,viewerId,partnerId,partner] of [[maleUid,maleId,femaleId,f],[femaleUid,femaleId,maleId,m]]) {
    const answer = await recoverCurrentProfile({id:viewerId,currentProposal:{matchId:id}},id,partnerId,{
      loadProfile:async () => getTwoWeeksMatchedCandidateProfile.run(request(uid,{viewerApplicationId:viewerId,matchId:id})),
      loadMatch:async (_,match,data) => ({match,candidate:data.candidate}),
    });
    assert.equal(answer.match.id,id); assert.equal(answer.candidate.basic.nickname,partner.basic.nickname);
    assert.equal(answer.candidate.identity.jobCategory,'회사원'); assert.ok(answer.candidate.identity.representativePhoto.url);
    assert.ok(!/비공개남회사|비공개여회사|한국대학교|paymentGate|candidatePreviewByApplicationId/.test(JSON.stringify(answer)));
  }
  await assert.rejects(getTwoWeeksMatchedCandidateProfile.run(request(otherUid,{viewerApplicationId:maleId,matchId:id})),{code:'permission-denied'});
  const {authenticateTwoWeeksDashboardLink} = require('../twoWeeksDashboardAuth');
  const {randomBytes,createHash} = require('node:crypto');
  const token = randomBytes(32).toString('hex'), linkUid = 'local_sms_session';
  await db.collection('twoweeksDashboardAccess').doc(maleId).set({tokenHash:createHash('sha256').update(token).digest('hex'),expiresAtMs:Date.now()+60000});
  await assert.rejects(authenticateTwoWeeksDashboardLink.run(request(linkUid,{applicationId:maleId,token:token+'x'})),{code:'permission-denied'});
  const session = await authenticateTwoWeeksDashboardLink.run(request(linkUid,{applicationId:maleId,token}));
  assert.equal(session.sessionAuthorized,true);
  const viaLink = await getTwoWeeksMatchedCandidateProfile.run(request(linkUid,{viewerApplicationId:maleId,matchId:id}));
  assert.equal(viaLink.candidate.id,femaleId);
  await assert.rejects(getTwoWeeksMatchedCandidateProfile.run(request(linkUid,{viewerApplicationId:femaleId,matchId:id})),{code:'permission-denied'});
  await maleRef.update({currentProposal:{matchId:id}});
  await femaleRef.update({currentProposal:{matchId:id,candidateId:maleId}});
  const recovered = await recoverCurrentProfile({id:maleId,currentProposal:{matchId:id}},id,'',{
    loadProfile:async () => getTwoWeeksMatchedCandidateProfile.run(request(maleUid,{viewerApplicationId:maleId,matchId:id})),
    loadMatch:async (_,match,data) => ({match,candidate:data.candidate}),
  });
  assert.equal(recovered.candidate.id,femaleId);
  assert.equal(recovered.match.id,id);
  await maleRef.update({'currentProposal.candidateId':'different_application'});
  await assert.rejects(getTwoWeeksMatchedCandidateProfile.run(request(maleUid,{viewerApplicationId:maleId,matchId:id})),{code:'failed-precondition'});
  await maleRef.update({currentProposal:{matchId:id}});
  await femaleRef.update({currentProposal:{matchId:'later'}});
  await assert.rejects(getTwoWeeksMatchedCandidateProfile.run(request(maleUid,{viewerApplicationId:maleId,matchId:id})),{code:'failed-precondition'});
  assert.equal((await matchRef.get()).data().privacyPolicyVersion, undefined);
  await matchRef.update({status:'declined'});
  await assert.rejects(getTwoWeeksMatchedCandidateProfile.run(request(maleUid,{viewerApplicationId:maleId,matchId:id})),{code:'permission-denied'});
});
test('drafts restore the owning session only and validate identity references on the server',async()=>{
  const verificationId='owned_verification';
  await db.collection('twoweeksIdentityVerifications').doc(verificationId).set({ownerUid:maleUid,verified:true,expiresAt:admin.firestore.Timestamp.fromMillis(Date.now()+60000),phone:'01011112222',name:'작성자',birth:'19920101',gender:'male'});
  await manageDraft(request(maleUid,{action:'save',screenName:'review',form:{nickname:'이어쓰기',phone:'01011112222',identityVerifiedData:{identityVerificationId:verificationId,ci:'do_not_store'},religion:'christian',consents:{religionSensitive:false}}}));
  const own=await manageDraft(request(maleUid,{action:'load'}));assert.equal(own.draft.form.nickname,'이어쓰기');assert.equal(own.draft.form.phoneVerified,true);assert.equal(own.draft.form.religion,'');
  assert.equal((await manageDraft(request(otherUid,{action:'load'}))).draft,null);
  await assert.rejects(getDoc(doc(member.db,'twoweeksRegistrationDrafts',maleUid)),{code:'permission-denied'});
  assert.ok(!JSON.stringify((await db.collection('twoweeksRegistrationDrafts').doc(maleUid).get()).data()).includes('do_not_store'));
  await manageDraft(request(maleUid,{action:'delete'}));assert.equal((await manageDraft(request(maleUid,{action:'load'}))).draft,null);
});
test('PortOne callback only checks duplicates for the verified phone', async (t) => {
  const {verifyIdentityResult} = require('../index');
  process.env.PORTONE_API_SECRET = 'demo-emulator-secret';
  const uid = 'duplicate_portone_test';
  const phone = '01022224444';
  const verificationId = 'duplicate_portone_test_id';
  const applicationRef = db.collection('twoweeksApplications').doc('duplicate_portone_test_app');
  await applicationRef.set({status: 'applied', basic: {phoneNormalized: phone}});
  let providerPhone = '01022225555';
  t.mock.method(global, 'fetch', (url, options) => {
    if (!String(url).startsWith('https://api.portone.io/identity-verifications/')) {
      throw new Error('Unexpected fetch during PortOne callback test');
    }
    assert.equal(options.method, 'GET');
    return Promise.resolve({ok: true, json: async () => ({
      status: 'VERIFIED', verifiedCustomer: {phoneNumber: providerPhone},
      requestedCustomer: {phoneNumber: phone},
    })});
  });
  const call = () => verifyIdentityResult.run(request(uid, {
    source: 'twoweeks_register', identityVerificationId: verificationId, requestedPhone: phone,
  }));

  assert.match((await call()).message, /일치하지 않습니다/);
  providerPhone = '';
  assert.match((await call()).message, /휴대전화 번호를 확인하지 못했어요/);
  providerPhone = '+82 10-2222-4444';
  await assert.rejects(call(), (error) => error.code === 'already-exists' && error.details?.duplicateKind === 'phone');
  await applicationRef.update({status: 'withdrawn'});
  assert.equal((await call()).verified, true);
});

test('a current application linked to the same CI still blocks registration on a changed phone', async () => {
  const uid = 'ci_duplicate_test';
  const phone = '01044445555';
  const ciHash = createHash('sha256').update('demo-ci-duplicate').digest('hex');
  const newVerificationId = 'ci_duplicate_new_verification';
  const liveApplicationId = 'ci_duplicate_live_app';
  const verifications = db.collection('twoweeksIdentityVerifications');
  const appRef = db.collection('twoweeksApplications').doc(liveApplicationId);
  await Promise.all([
    appRef.set({status: 'approved', basic: {phoneNormalized: '01044446666'}}),
    verifications.doc(newVerificationId).set({ownerUid: uid, phone, ciHash, verified: true,
      expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 60000)}),
    verifications.doc('ci_duplicate_old_verification').set({ciHash, applicationId: liveApplicationId}),
    ...Array.from({length: 11}, (_, index) => verifications.doc(`ci_abandoned_${index}`).set({ciHash})),
  ]);
  const check = () => validateTwoWeeksApplicationSubmission.run(request(uid, {phone, identityVerificationId: newVerificationId}));
  await assert.rejects(check(), (error) => error.code === 'already-exists' && error.details?.duplicateKind === 'identity');
  await appRef.update({withdrawal: {status: 'scheduled_after_match'}});
  await assert.rejects(check(), (error) => error.code === 'already-exists');
  await appRef.update({withdrawal: {status: 'completed'}});
  assert.deepEqual(await check(), {ready: true});
});

test('new registration uploads with owner rules, finalizes once, keeps attribution and deletes the draft',async()=>{
  const uid='new_signup_safety_owner',applicationId='new_signup_safety_001',verificationId='new_signup_identity';
  await admin.auth().createUser({uid});const owner=await client(uid);
  const incoming=app(uid,'female','새로운직장','new_co');
  incoming.basic={...incoming.basic,phoneNormalized:'01077778888',phone:'010-7777-8888',maritalStatus:'single',introduction:'주말에는 산책을 하며 동네 카페를 찾아다니는 편이에요. 편안하게 대화할 분을 만나고 싶어요.'};
  incoming.phoneIdentityVerification={verified:true,verificationId,phone:'01077778888'};
  await db.collection('twoweeksIdentityVerifications').doc(verificationId).set({ownerUid:uid,verified:true,source:'twoweeks_register',phone:'01077778888',name:'신규 가입자',birth:'19940101',gender:'female',expiresAt:admin.firestore.Timestamp.fromMillis(Date.now()+3600000)});
  const ciHash = createHash('sha256').update('demo-ci-stale').digest('hex');
  const phoneClaim = db.collection('twoweeksIdentityClaims').doc('phone_' +
    createHash('sha256').update('phone:01077778888').digest('hex'));
  const ciClaim = db.collection('twoweeksIdentityClaims').doc('ci_' + ciHash);
  const oldApplicationId = 'withdrawn_signup_safety';
  await Promise.all([
    db.collection('twoweeksApplications').doc(oldApplicationId).set({
      status: 'withdrawn', withdrawal: {status: 'completed'}, basic: {phoneNormalized: '01077778888'},
    }),
    phoneClaim.set({applicationId: oldApplicationId}),
    ciClaim.set({applicationId: 'deleted_application_no_longer_exists'}),
    db.collection('twoweeksIdentityVerifications').doc(verificationId).update({ciHash, applicationId: oldApplicationId}),
  ]);
  assert.equal((await validateTwoWeeksApplicationSubmission.run(request(uid, {
    phone: '01077778888', identityVerificationId: verificationId,
  }))).ready, true);
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9i0AAAAASUVORK5CYII=','base64');
  const upload=async(folder,name)=>{
    const path=`twoweeksApplications/${applicationId}/${uid}/${folder}/${name}`;
    await uploadBytes(ref(owner.storage,path),bytes,{contentType:'image/png'});
    return{path,url:`http://127.0.0.1:9298/v0/b/${process.env.GCLOUD_PROJECT}.appspot.com/o/${encodeURIComponent(path)}?alt=media`,name,type:'image/png',size:bytes.length};
  };
  incoming.identity.representativePhoto=await upload('photos','representative.png');
  incoming.identity.additionalPhotos=[await upload('photos','additional_1.png'),await upload('photos','additional_2.png')];
  const verificationDocument=await upload('verification','proof.png');
  await assert.rejects(getBytes(ref(outsider.storage,verificationDocument.path)),{code:'storage/unauthorized'});
  incoming.marketingAttributionInput={firstSource:'instagram',lastSource:'instagram',utm:{first:{source:'ig',medium:'paid',campaign:'safety_test'},last:{source:'ig',medium:'paid',campaign:'safety_test'}}};
  await manageDraft(request(uid,{action:'save',screenName:'review',form:{nickname:'가입 임시저장'}}));
  const data={applicationId,application:incoming,verificationDocument};
  assert.equal((await finalizeTwoWeeksApplicationSubmission.run(request(uid,data))).ok,true);
  assert.equal((await finalizeTwoWeeksApplicationSubmission.run(request(uid,data))).alreadyFinalized,true);
  assert.equal((await phoneClaim.get()).data().applicationId, applicationId);
  assert.equal((await ciClaim.get()).data().applicationId, applicationId);
  const saved=(await db.collection('twoweeksApplications').doc(applicationId).get()).data();
  assert.equal(saved.identity.verificationDocument,null);assert.equal(saved.companyMatching.status,'pending');assert.equal(saved.consents.profileDisclosureVersion,'private_org_v1');
  assert.equal(saved.basic.name,'신규 가입자');assert.equal(saved.basic.gender,'female');
  assert.ok(saved.marketingAttribution);assert.equal(saved.deposit.balance,0);
  assert.equal(saved.deposit.requiredBalance,10000);assert.equal(saved.deposit.waived,false);
  assert.equal(saved.billingEnrollment.version,'twoweeks_billing_2026_11_v1');
  await assert.rejects(updateDoc(doc(owner.db,'twoweeksApplications',applicationId),{billingEnrollment:{version:'legacy'}}),{code:'permission-denied'});
  await assert.rejects(validateTwoWeeksApplicationSubmission.run(request(uid,{identityVerificationId:verificationId,phone:'01077778888'})),error=>error.code==='already-exists'&&error.details?.duplicateKind==='phone');
  assert.equal((await db.collection('twoweeksRegistrationDrafts').doc(uid).get()).exists,false);
});
test('reports are linked to the actual pair, do not auto-sanction, and keep evidence private',async()=>{
  const data={applicationId:'male_safety_01',matchId,operationId:'report_operation_one',reason:'threat',description:'테스트 안전 신고',evidence:[{type:'image/png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9i0AAAAASUVORK5CYII='}]};
  await assert.rejects(submitReport(request(otherUid,data)),{code:'permission-denied'});
  const result=await submitReport(request(maleUid,data));reportId=result.reportId;assert.equal(result.ok,true);
  assert.equal((await submitReport(request(maleUid,data))).duplicate,true);
  const match=(await db.collection('twoweeksMatches').doc(matchId).get()).data();
  const target=(await db.collection('twoweeksApplications').doc(match.femaleApplicationId).get()).data();assert.ok(!target.safetyHold?.active);
  await assert.rejects(getDoc(doc(member.db,'twoweeksSafetyReports',reportId)),{code:'permission-denied'});
  await assert.rejects(listReports(request(maleUid,{})),{code:'permission-denied'});
  const reports=await listReports(request(adminUid,{}));assert.ok(reports.reports.some(r=>r.id===reportId&&r.urgent));
  const evidence=(await db.collection('twoweeksSafetyReports').doc(reportId).get()).data().evidence[0];
  await assert.rejects(getBytes(ref(member.storage,evidence.path)),{code:'storage/unauthorized'});
  await assert.rejects(uploadBytes(ref(member.storage,evidence.path),new Uint8Array([1]),{contentType:'image/png'}),{code:'storage/unauthorized'});
  assert.ok((await readEvidence(request(adminUid,{reportId,index:0}))).dataUrl.startsWith('data:image/png;base64,'));
  await assert.rejects(readEvidence(request(maleUid,{reportId,index:0})),{code:'permission-denied'});
  const [meta]=await admin.storage().bucket().file(evidence.path).getMetadata();assert.ok(!meta.metadata?.firebaseStorageDownloadTokens);
});
test('admin report action is audited and cannot cancel the active match or debit deposit',async()=>{
  const matchBefore=(await db.collection('twoweeksMatches').doc(matchId).get()).data();
  const changed=await manageReport(request(adminUid,{reportId,status:'held',actionNote:'증빙 확인',holdAction:'hold',holdDays:7,followUpRequired:true}));
  assert.equal(changed.activeMatchId,matchId);
  const target=(await db.collection('twoweeksApplications').doc(matchBefore.femaleApplicationId).get()).data();assert.match(unavailable(target),/보류/);assert.equal(target.deposit.balance,0);
  assert.deepEqual((await db.collection('twoweeksMatches').doc(matchId).get()).data(),matchBefore);
  const history=await reportHistory(request(adminUid,{reportId}));assert.ok(history.history.some(h=>h.action==='manage_report'));
  await assert.rejects(getDocs(collection(member.db,'twoweeksSafetyAudit')),{code:'permission-denied'});
  await manageReport(request(adminUid,{reportId,status:'resolved',actionNote:'검토 완료',holdAction:'release',holdDays:0,followUpRequired:false}));
  assert.equal((await db.collection('twoweeksApplications').doc(matchBefore.femaleApplicationId).get()).data().safetyHold.active,false);
});
test('external-benefit recall records cancellation without rewriting active match or deposit',async()=>{
  const match=(await db.collection('twoweeksMatches').doc(matchId).get()).data();const appId=match.femaleApplicationId;
  const before=(await db.collection('twoweeksApplications').doc(appId).get()).data();
  await db.collection('twoweeksApplications').doc(appId).update({billingBenefits:{externalFirstMeeting:{platform:'frip',status:'reserved',reservedMatchId:matchId,usedMatchId:'',paymentVerified:true,verifiedByUid:adminUid}}});
  const result=await manageBillingBenefit(request(adminUid,{applicationId:appId,action:'recall_external',operationId:'recall_operation_0001',memo:'외부 주문 취소 확인'}));assert.equal(result.ok,true);
  const after=(await db.collection('twoweeksApplications').doc(appId).get()).data();assert.deepEqual(after.deposit,before.deposit);assert.equal(after.billingBenefits.externalFirstMeeting.revokedForFuture,true);assert.equal(after.billingBenefits.externalFirstMeeting.status,'reserved');
});
test('migration strips old and alternative snapshots without changing match status and is idempotent',async()=>{
  await db.collection('twoweeksMatches').doc('legacy_private_match').set({maleApplicationId:'male_safety_01',femaleApplicationId:'female_safety_01',status:'confirmed',candidatePreviewByApplicationId:{male_safety_01:{id:'female_safety_01',basic:{nickname:'이름',introduction:'한국대학교를 다녔어요'},identity:{organizationName:'별도법인',schoolName:'한국대학교'}}}});
  await assert.rejects(getDoc(doc(member.db,'twoweeksMatches','legacy_private_match')),{code:'permission-denied'});
  const script=require('node:path').join(__dirname,'../scripts/migrateTwoWeeksSafety.js');
  const dry=JSON.parse(execFileSync(process.execPath,[script,'--project-id=demo-tw-safety'],{encoding:'utf8'}));assert.ok(dry.matchesNeedingUpdate>0);
  execFileSync(process.execPath,[script,'--project-id=demo-tw-safety','--apply'],{encoding:'utf8'});
  const legacy=(await db.collection('twoweeksMatches').doc('legacy_private_match').get()).data();assert.equal(legacy.status,'confirmed');assert.ok(!legacy.candidatePreviewByApplicationId);assert.ok(!JSON.stringify(legacy).includes('한국대학교'));
  const check=JSON.parse(execFileSync(process.execPath,[script,'--project-id=demo-tw-safety','--check'],{encoding:'utf8'}));assert.equal(check.matchesNeedingUpdate,0);
});
test('draft cleanup removes expired drafts and orphan signup uploads while preserving active members and drafts',async()=>{
  const now=Date.now();
  await db.collection('twoweeksRegistrationDrafts').doc('expired_cleanup').set({expiresAt:admin.firestore.Timestamp.fromMillis(now-1000)});
  await db.collection('twoweeksRegistrationDrafts').doc('active_cleanup').set({expiresAt:admin.firestore.Timestamp.fromMillis(now+30*86400000)});
  const orphan='twoweeksApplications/orphan_safety/owner/photos/orphan.png';
  await admin.storage().bucket().file(orphan).save(Buffer.from([1,2,3]),{metadata:{contentType:'image/png'}});
  const realNow=Date.now;
  try{Date.now=()=>now+8*86400000;await cleanupDrafts();}finally{Date.now=realNow;}
  assert.equal((await db.collection('twoweeksRegistrationDrafts').doc('expired_cleanup').get()).exists,false);
  assert.equal((await db.collection('twoweeksRegistrationDrafts').doc('active_cleanup').get()).exists,true);
  assert.equal((await admin.storage().bucket().file(orphan).exists())[0],false);
  assert.equal((await admin.storage().bucket().file('twoweeksApplications/new_signup_safety_001/new_signup_safety_owner/photos/representative.png').exists())[0],true);
});
test('report cleanup requires an approved retention policy and preserves follow-up cases before deleting eligible evidence and history',async()=>{
  const ref=db.collection('twoweeksSafetyReports').doc(reportId);
  const targetId=(await ref.get()).data().targetApplicationId;
  await ref.update({status:'closed',closedAtClient:new Date(Date.now()-91*86400000).toISOString(),retentionCompletedAtClient:new Date(Date.now()-91*86400000).toISOString(),followUpRequired:false});
  await cleanupSafetyData();assert.equal((await ref.get()).exists,true);
  await db.collection('twoweeksSettings').doc('safetyRetention').set({closedReportDays:90,approvedByUid:adminUid});
  await ref.update({followUpRequired:true});await cleanupSafetyData();assert.equal((await ref.get()).exists,true);
  await db.collection('twoweeksApplications').doc(targetId).update({safetyHold:{active:true,untilMs:0,sourceReportId:reportId}});
  await ref.update({followUpRequired:false});await cleanupSafetyData();assert.equal((await ref.get()).exists,false);
  assert.equal((await admin.storage().bucket().getFiles({prefix:`twoweeksSafetyEvidence/${reportId}/`}))[0].length,0);
  assert.equal((await db.collection('twoweeksSafetyAudit').where('reportId','==',reportId).get()).size,0);
  assert.equal((await db.collection('twoweeksApplications').doc(targetId).get()).data().safetyHold.active,true);
  await manageHold(request(adminUid,{applicationId:targetId,active:false,days:0,reason:'자료 파기 후 보류 해제 검토'}));
  assert.equal((await db.collection('twoweeksApplications').doc(targetId).get()).data().safetyHold.active,false);
});
test.after(async()=>{for(const c of clients){await terminate(c.firestore);await deleteApp(c.app);}await admin.app().delete();});

test('proof files, survey records, audited approval fields and dispatch state reject direct client access', async ()=>{
  const id='experience_rule_member',path='twoweeksTrustEvidence/'+id+'/evidence';
  await admin.storage().bucket().file(path).save(Buffer.from('private'),{metadata:{contentType:'application/pdf'}});
  for(const user of [member,outsider,operator]) {
    await assert.rejects(getBytes(ref(user.storage,path)),{code:'storage/unauthorized'});
    await assert.rejects(uploadBytes(ref(user.storage,path),new Uint8Array([1]),{contentType:'application/pdf'}),{code:'storage/unauthorized'});
  }
  const seed=app(maleUid,'male','가상','sample'),a=db.doc('twoweeksApplications/'+id);
  await a.set({...seed,status:'pending',reviewStatus:'pending'});
  for(const user of [member,operator])await assert.rejects(updateDoc(doc(user.db,'twoweeksApplications',id),{trustPass:{education:{status:'approved'}}}),{code:'permission-denied'});
  await assert.rejects(getDoc(doc(outsider.db,'twoweeksExitResponses','example')),{code:'permission-denied'});
  const approve={status:'approved',reviewStatus:'approved'};
  await updateDoc(doc(operator.db,'twoweeksApplications',id),approve);
  await a.update({status:'pending',reviewStatus:'pending','phoneIdentityVerification.verified':false});
  await assert.rejects(updateDoc(doc(operator.db,'twoweeksApplications',id),approve),{code:'permission-denied'});
  const m='experience_rule_dispatch';await db.doc('twoweeksMatches/'+m).set({proposalDispatch:'sending'});
  await assert.rejects(updateDoc(doc(operator.db,'twoweeksMatches',m),{proposalDispatch:'pending'}),{code:'permission-denied'});
});

test('member withdrawal still requires recent OTP and ignores a terminal match pointer', async () => {
  const {requestTwoWeeksWithdrawal} = require('../twoWeeksWithdrawal');
  const applicationId = 'member_withdrawal_stale';
  const matchId = 'closed_withdrawal_pointer';
  const appRef = db.doc(`twoweeksApplications/${applicationId}`);
  const matchRef = db.doc(`twoweeksMatches/${matchId}`);
  await Promise.all([
    appRef.set({...app(maleUid, 'male', '테스트 회사', 'test'), currentProposal:{matchId}}),
    matchRef.set({maleApplicationId:applicationId, femaleApplicationId:'female_safety_01', status:'completed'}),
  ]);
  const payload = request(maleUid, {applicationId, mode:'immediate', confirmed:true});
  await assert.rejects(requestTwoWeeksWithdrawal.run(payload), /본인 확인/);
  const sessionRef = db.doc(`twoweeksDashboardSessions/${maleUid}`);
  await sessionRef.set({
    applicationId, source:'otp', lastVerifiedAtClient:new Date().toISOString(),
    expiresAt:admin.firestore.Timestamp.fromMillis(Date.now() + 60_000),
  });
  const result = await requestTwoWeeksWithdrawal.run(payload);
  assert.equal(result.status, 'completed');
  assert.equal((await appRef.get()).data().currentProposal, undefined);
  assert.equal((await matchRef.get()).data().status, 'completed');
  assert.equal((await sessionRef.get()).exists, false);
});

test('admin withdrawal confirms the exact state and cleans linked records once', async () => {
  const {manageTwoWeeksAdminWithdrawal} = require('../twoWeeksWithdrawal');
  const applicationId = 'admin_withdrawal_pending';
  const appRef = db.doc(`twoweeksApplications/${applicationId}`);
  const matchId = 'proposal_withdrawal_cleanup';
  const matchRef = db.doc(`twoweeksMatches/${matchId}`);
  const otherId = 'counterpart_withdrawal_cleanup';
  const otherRef = db.doc(`twoweeksApplications/${otherId}`);
  const sessionRef = db.doc('twoweeksDashboardSessions/upcoming_withdrawal_session');
  const identityRef = db.doc('twoweeksIdentityClaims/phone_withdrawal_fixture');
  const privateRef = db.doc(`twoweeksApplicationPrivate/${applicationId}`);
  const file = admin.storage().bucket().file(`twoweeksApplications/${applicationId}/photos/photo.png`);
  await Promise.all([
    appRef.set({...app(otherUid,'female','비공개 회사','test'), status:'applied', reviewStatus:'reviewing',
      currentProposal:{matchId:'old_missing_match'}, profileTraits:{interests:['비공개']}, consents:{marketing:true}}),
    otherRef.set({...app('active_counterpart_withdrawal','male','상대 회사','other'), currentProposal:{matchId, status:'proposed'}}),
    sessionRef.set({applicationId, source:'otp', revoked:false}),
    privateRef.set({applicationId, verificationDocument:{path:file.name}}),
    identityRef.set({applicationId}),
    file.save(Buffer.from([1,2,3]), {metadata:{contentType:'image/png'}}),
  ]);
  const call = (action, fields = {}, operator = adminUid) => manageTwoWeeksAdminWithdrawal.run(request(operator,
    { applicationId, action, ...fields }));
  await assert.rejects(call('preview', {}, otherUid), {code:'permission-denied'});
  const before = await call('preview');
  assert.deepEqual(before.confirmation, {matchId:'',phase:'none',balance:0,refundAlreadyRequested:false,unresolvedReview:false});
  await assert.rejects(call('confirm', {confirmation:before.confirmation}), {code:'invalid-argument'});
  await matchRef.set({
    maleApplicationId:otherId, femaleApplicationId:applicationId, status:'proposed',
    candidatePreviews:{[otherId]:{identity:{organizationName:'비공개 회사'}}},
    proposalSms:{female:{phone:'01000001234'}},
  });
  await appRef.update({currentProposal:{matchId, status:'proposed'}});
  await assert.rejects(call('confirm', {confirmation:before.confirmation, confirmedMemberRequest:true}), {code:'aborted'});
  const preview = await call('preview');
  const input = {confirmation:preview.confirmation, confirmedMemberRequest:true};
  const result = await call('confirm', input);
  assert.equal(result.status, 'completed');
  assert.equal(result.cleanupPending, false);
  assert.equal(result.refundAmount, 0);
  const saved = (await appRef.get()).data();
  assert.equal(saved.status, 'withdrawn');
  assert.equal(saved.uid, '');
  assert.equal(saved.basic.introduction, undefined);
  assert.equal(saved.identity.educationLevel, undefined);
  assert.deepEqual(saved.consents, {});
  assert.equal(saved.profileTraits, undefined);
  assert.equal((await otherRef.get()).data().currentProposal.status, 'declined');
  const match = (await matchRef.get()).data();
  assert.equal(match.status, 'declined');
  assert.equal(match.candidatePreviews?.[otherId], undefined);
  assert.equal(match.proposalSms.female.phone, undefined);
  assert.equal((await sessionRef.get()).exists, false);
  assert.equal((await privateRef.get()).exists, false);
  assert.equal((await identityRef.get()).exists, false);
  assert.equal((await file.exists())[0], false);
  const audit = await db.doc(`twoweeksWithdrawalLogs/${applicationId}`).get();
  assert.equal(audit.data().processedByAdminUid, adminUid);
  assert.equal((await call('confirm', input)).alreadyCompleted, true);
});

test('admin withdrawal queues a balance refund or preserves a confirmed meeting for later withdrawal', async () => {
  const {manageTwoWeeksAdminWithdrawal} = require('../twoWeeksWithdrawal');
  const applicationId = 'admin_withdrawal_balance';
  const appRef = db.doc(`twoweeksApplications/${applicationId}`);
  const matchId = 'admin_withdrawal_confirmed_meeting';
  const matchRef = db.doc(`twoweeksMatches/${matchId}`);
  await appRef.set({...app(otherUid,'female','검증 회사','test'), deposit:{balance:10000, status:'confirmed'}});
  const call = (action, fields = {}) => manageTwoWeeksAdminWithdrawal.run(request(adminUid, {applicationId, action, ...fields}));
  const confirm = (preview, account = {}) => call('confirm', {confirmation:preview.confirmation, confirmedMemberRequest:true, ...account});
  const account = {bankName:'테스트은행', accountNumber:'123456789', accountHolder:'비공개 이름'};
  const preview = await call('preview');
  await assert.rejects(confirm(preview), /예치금 반환/);
  await assert.rejects(confirm(preview, {...account, accountHolder:'다른 예금주'}), /본인 명의/);

  await matchRef.set({maleApplicationId:'some_other_male', femaleApplicationId:applicationId, status:'confirmed'});
  await appRef.update({currentProposal:{matchId, status:'confirmed'}});
  const meeting = await call('preview');
  assert.equal(meeting.mode, 'after_current_match');
  assert.equal((await confirm(meeting, account)).status, 'scheduled_after_match');
  assert.equal((await matchRef.get()).data().status, 'confirmed');
  assert.equal((await appRef.get()).data().deposit.balance, 10000);

  await matchRef.update({status:'completed'});
  const afterMeeting = await call('preview');
  assert.equal(afterMeeting.mode, 'immediate');
  const result = await confirm(afterMeeting, account);
  assert.equal(result.refundStatus, 'requested');
  assert.equal(result.refundAmount, 10000);
  assert.equal((await appRef.get()).data().deposit.balance, 10000);
  assert.equal((await db.doc(`twoweeksDepositRefundPrivate/${applicationId}`).get()).data().accountNumber, '123456789');
});
