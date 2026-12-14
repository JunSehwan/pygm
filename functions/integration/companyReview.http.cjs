// Run with firebase emulators:exec --config firebase.safety-test.json --only auth,firestore,storage --project demo-tw-safety 'node --test functions/integration/companyReview.http.cjs'
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const express = require('express');
const admin = require('firebase-admin');

const project = process.env.GCLOUD_PROJECT;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
for (const address of [authHost, process.env.FIRESTORE_EMULATOR_HOST, process.env.FIREBASE_STORAGE_EMULATOR_HOST]) {
  if (!project?.startsWith('demo-') || !/^127\.0\.0\.1:\d+$/.test(address || '')) {
    throw new Error('This test requires local Auth, Firestore and Storage emulators and a demo project.');
  }
}
admin.initializeApp({projectId:project,storageBucket:project+'.appspot.com'});
const functions = require('../index');
const db = admin.firestore();
const runId = randomUUID();
const maleId = runId+'_m';
const femaleId = runId+'_f';
let server, origin, operator, member;

async function createLocalAccount() {
  const response = await fetch('http://'+authHost+'/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', {
    method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({returnSecureToken:true}),
  });
  assert.equal(response.status,200);
  return response.json();
}

async function call(name, data, account) {
  const response = await fetch(origin+'/'+name, {
    method:'POST', headers:{'content-type':'application/json', authorization:'Bearer '+account.idToken},
    body:JSON.stringify({data}),
  });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.error.message), {status:body.error.status, details:body.error.details});
  return body.result;
}

function application(gender, company, uid) {
  const phone = gender === 'male' ? '01011112222' : '01033334444';
  return {uid,roundId:runId,status:'approved',reviewStatus:'approved',matchingStatus:'not_started',nextRoundStatus:'ready',
    basic:{gender,nickname:'테스트회원',phoneNormalized:phone,phoneVerified:true,birthYear:1992,height:173,
      activityAreas:['강남구'],availableTimeSlots:['토요일 낮']},phoneIdentityVerification:{verified:true,phone},
    identity:{organizationName:company,jobCategory:'회사원',educationLevel:'4년제 대학 졸업',representativePhoto:{url:'https://example.test/profile.jpg'}},
    matchingPreferences:{marriagePlan:'within_2_years',childrenPlan:'discuss',smoking:'non_smoker',drinkingFrequency:'rarely'},
    deposit:{status:'pending',requestStage:'later',totalDeducted:0,balance:0}};
}

test.before(async () => {
  const app = express();
  app.use(express.json());
  // Exercise the exported Firebase HTTP handlers, including token verification,
  // JSON encoding and the SDK-supplied second argument. Do not call .run().
  for (const [name,handler] of Object.entries(functions)) {
    if (handler?.__endpoint?.callableTrigger) app.post('/'+name,handler);
  }
  server = await new Promise(resolve => { const socket = app.listen(0,'127.0.0.1',()=>resolve(socket)); });
  origin = 'http://127.0.0.1:'+server.address().port;
  [operator,member] = await Promise.all([createLocalAccount(),createLocalAccount()]);
  await db.doc('adminConfig/access').set({allowedUids:admin.firestore.FieldValue.arrayUnion(operator.localId)},{merge:true});
});
test.after(async () => {
  if (server) await new Promise(resolve=>server.close(resolve));
  // Other suites can run in the same emulator. Remove this run's pair and operation only.
  const matches = await db.collection('twoweeksMatches').where('roundId','==',runId).get();
  const cleanup = db.batch();
  for (const match of matches.docs) cleanup.delete(match.ref);
  for(const suffix of ['dispatch','course','course-v2']) cleanup.delete(db.doc('twoweeksMatches/'+runId+suffix));
  for (const id of [maleId,femaleId]) cleanup.delete(db.collection('twoweeksApplications').doc(id));
  cleanup.delete(db.collection('twoweeksSafeMatchOperations').doc(runId));
  if (operator) cleanup.set(db.doc('adminConfig/access'),{allowedUids:admin.firestore.FieldValue.arrayRemove(operator.localId)},{merge:true});
  await cleanup.commit();
  await admin.app().delete();
});

test('company lookup, review, match creation and reporting through authenticated HTTP', async () => {
  const companyA='가상파랑'+runId, companyB='가상초록'+runId;
  const male=db.collection('twoweeksApplications').doc(maleId);
  const female=db.collection('twoweeksApplications').doc(femaleId);
  await Promise.all([male.set(application('male',companyA,member.localId)),female.set(application('female',companyA,runId))]);
  const get = id => call('getTwoWeeksCompanyReview',{applicationId:id},operator);
  const decision = async (id,action,extra={}) => {
    const {inputKey} = await get(id);
    return call('reviewTwoWeeksCompany',{applicationId:id,action,expectedInputKey:inputKey,memo:'가상 회원 확인',...extra},operator);
  };
  const pair = {maleApplicationId:maleId,femaleApplicationId:femaleId,operationId:runId};
  const create = () => call('createTwoWeeksSafeMatch',pair,operator);
  assert.equal((await get(maleId)).input,companyA);
  await assert.rejects(call('getTwoWeeksCompanyReview',{applicationId:maleId},member),{status:'PERMISSION_DENIED'});
  await assert.rejects(call('reviewTwoWeeksCompany',{applicationId:maleId},member),{status:'PERMISSION_DENIED'});
  await decision(maleId,'confirm');
  assert.equal((await get(femaleId)).resolved.status,'confirmed');
  await assert.rejects(create(),e=>e.details?.code==='SAME_COMPANY');
  await female.update({'identity.organizationName':''});
  await assert.rejects(create(),e=>e.details?.code==='COMPANY_REVIEW_REQUIRED');
  await female.update({'identity.organizationName':companyB});
  await decision(femaleId,'separate');
  assert.notEqual((await get(maleId)).resolved.companyId,(await get(femaleId)).resolved.companyId);
  const {matchId} = await create();
  assert.equal((await create()).matchId, matchId);
  assert.equal((await db.doc('twoweeksMatches/'+matchId).get()).exists,true);
  assert.equal((await db.collection('twoweeksCompanyAudit').where('applicationId','==',femaleId).get()).size,1);

  const {reportId}=await call('submitTwoWeeksSafetyReport',{applicationId:maleId,matchId,operationId:runId,reason:'other',
    description:'로컬 테스트',evidence:[{type:'image/png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/0ZUAAAAASUVORK5CYII='}]},member);
  assert.ok((await call('listTwoWeeksSafetyReports',{},operator)).reports.some(item=>item.id===reportId));
  assert.match((await call('readTwoWeeksSafetyEvidence',{reportId,index:0},operator)).dataUrl,/^data:image\/png;base64,/);
  assert.equal((await call('manageTwoWeeksSafetyReport',{reportId,status:'reviewing',actionNote:'로컬 검토'},operator)).ok,true);
  assert.ok((await call('getTwoWeeksSafetyReportHistory',{reportId},operator)).history.length);
  assert.equal((await call('manageTwoWeeksSafetyHold',{applicationId:femaleId,active:true,days:1,reason:'로컬 검토'},operator)).ok,true);
  assert.equal((await female.get()).data().safetyHold.active,true);
  assert.equal((await db.doc('twoweeksMatches/'+matchId).get()).data().status,'proposed');
});
test('registration draft uses authenticated owner and persists across HTTP calls', async () => {
  const draft=(action,more={})=>call('manageTwoWeeksRegistrationDraft',{action,...more},member);
  await draft('save',{screenName:'basic',form:{nickname:'테스트'}});
  assert.equal((await draft('load')).draft.form.nickname,'테스트');
  await draft('delete');
  assert.equal((await draft('load')).draft,null);
});

test('unreviewed distinct employers need no registration; overlap and missing data require pair acknowledgement', async () => {
  const {companyPairDecision,normalizeCompanyName}=require('../twoWeeksCompanyPolicy');
  const mastersBefore=(await db.collection('twoweeksCompanies').get()).size;
  for (const [suffix,companyA,companyB,warning] of [
    ['different','파란연구소','초록컴퍼니',''],
    ['similar','별빛테크','별빛시스템','COMPANY_NAME_SIMILAR'],
    ['missing','','프리랜서','COMPANY_REVIEW_REQUIRED'],
  ]) {
    const m=runId+'_'+suffix+'_m', f=runId+'_'+suffix+'_f';
    const first={...application('male',companyA,member.localId),id:m};
    const second={...application('female',companyB,runId),id:f};
    first.companyMatching={status:'pending',inputKey:normalizeCompanyName(companyA)};
    second.companyMatching={status:'pending',inputKey:normalizeCompanyName(companyB)};
    await Promise.all([db.doc('twoweeksApplications/'+m).set(first),db.doc('twoweeksApplications/'+f).set(second)]);
    const payload={maleApplicationId:m,femaleApplicationId:f,operationId:runId+'_'+suffix};
    const decision=companyPairDecision(first,second);
    assert.equal(decision.blocked,false);
    assert.equal(decision.code,warning);
    if (warning) {
      await assert.rejects(call('createTwoWeeksSafeMatch',payload,operator),error=>error.details?.code===warning);
      await assert.rejects(call('createTwoWeeksSafeMatch',{...payload,companyConfirmationKey:'outdated'},operator),error=>error.details?.code===warning);
      payload.companyConfirmationKey=decision.confirmationKey;
    }
    const created=await call('createTwoWeeksSafeMatch',payload,operator);
    const audit=await db.collection('twoweeksCompanyAudit').where('matchId','==',created.matchId).get();
    assert.equal(audit.size,warning?1:0);
    assert.equal((await db.doc('twoweeksApplications/'+m).get()).data().companyMatching.status,'pending');
    const match=(await db.doc('twoweeksMatches/'+created.matchId).get()).data();
    assert.ok(!JSON.stringify(match).includes('confirmationKey'));
    assert.equal(match.status,'proposed');
  }
  assert.equal((await db.collection('twoweeksCompanies').get()).size,mastersBefore);
});
test('a confirmation cannot override an exact match, confirmed alias, or changed pair input', async () => {
  const {companyPairDecision}=require('../twoWeeksCompanyPolicy');
  const m=runId+'_stale_m', f=runId+'_stale_f';
  const first={...application('male','별빛테크',member.localId),id:m};
  const second={...application('female','별빛시스템',runId),id:f};
  await Promise.all([db.doc('twoweeksApplications/'+m).set(first),db.doc('twoweeksApplications/'+f).set(second)]);
  const payload={maleApplicationId:m,femaleApplicationId:f,operationId:runId+'_stale',companyConfirmationKey:companyPairDecision(first,second).confirmationKey};
  await db.doc('twoweeksApplications/'+f).update({'identity.organizationName':'별빛연구소'});
  await assert.rejects(call('createTwoWeeksSafeMatch',payload,operator),error=>error.details?.code==='COMPANY_NAME_SIMILAR');
  await db.doc('twoweeksApplications/'+f).update({'identity.organizationName':'별빛테크(주)'});
  await assert.rejects(call('createTwoWeeksSafeMatch',payload,operator),error=>error.details?.code==='SAME_COMPANY');
  await db.doc('twoweeksApplications/'+m).update({'identity.organizationName':'NAVER'});
  await db.doc('twoweeksApplications/'+f).update({'identity.organizationName':'네이버(주)'});
  await assert.rejects(call('createTwoWeeksSafeMatch',payload,operator),error=>error.details?.code==='SAME_COMPANY');
});

test('legacy reserved test application matches through the admin HTTP endpoint and ordinary unverified flags cannot bypass it', async () => {
  const m=runId+'_legacy_qa_m',f=runId+'_legacy_qa_f';
  const legacy=application('male','파란연구소','old-anonymous-qa-owner');
  legacy.basic={...legacy.basic,phoneNormalized:'010-0000-0001',phoneVerified:false};
  legacy.phoneIdentityVerification={provider:'TEST_OTP'};
  legacy.testMode=true;
  await Promise.all([db.doc('twoweeksApplications/'+m).set(legacy),
    db.doc('twoweeksApplications/'+f).set(application('female','초록컴퍼니',member.localId))]);
  const payload={maleApplicationId:m,femaleApplicationId:f,operationId:runId+'_legacy_qa'};
  await assert.rejects(call('createTwoWeeksSafeMatch',payload,member),{status:'PERMISSION_DENIED'});
  // A test flag on an ordinary phone must still fail.
  await db.doc('twoweeksApplications/'+m).update({'basic.phoneNormalized':'01055551111'});
  await assert.rejects(call('createTwoWeeksSafeMatch',payload,operator),error=>error.message.includes('본인인증 필요'));
  await db.doc('twoweeksApplications/'+m).update({'basic.phoneNormalized':'010-0000-0001'});
  const result=await call('createTwoWeeksSafeMatch',payload,operator);
  assert.equal((await db.doc('twoweeksMatches/'+result.matchId).get()).data().status,'proposed');
});

test('experience: stories, reviewed evidence, role separation, deletion and course ownership', async () => {
  const id=runId+'_experience', ref=db.doc('twoweeksApplications/'+id);
  await ref.set(application('male','가상산업',member.localId));
  const act=(action,fields={},user=member)=>call('manageTwoWeeksMemberExperience',{applicationId:id,action,...fields},user);
  const state=async()=>(await ref.get()).data();
  const profile={types:['웃음 버튼'],stories:{'웃음 버튼':'함께 웃어요'},priorities:['성격','연령']};
  await act('story',{profile});
  const revision=(await state()).communityProfile.revision;
  await assert.rejects(act('reviewStory',{revision,status:'approved'}),{status:'PERMISSION_DENIED'});
  await act('reviewStory',{revision,status:'approved'},operator);
  assert.deepEqual(require('../twoWeeksMemberExperience').publicExtras(await state()).stories,profile.stories);
  await assert.rejects(act('story',{profile,revision:'stale'}),{status:'ABORTED'});
  await act('story',{revision,profile:{...profile,stories:{}}});
  assert.deepEqual(require('../twoWeeksMemberExperience').publicExtras(await state()).stories,{});
  await act('dismiss'); assert.equal((await state()).experienceHint.dismissed,true);
  const course={formatVersion:2,name:'공원 산책',type:'서점·독서',venue:'중앙공원 입구',address:'서울 공원길',description:'산책로 한 바퀴'};
  await assert.rejects(act('course',{course:{...course,venue:'자택'}}),{status:'INVALID_ARGUMENT'});
  await assert.rejects(act('course',{course:{...course,description:'가'.repeat(101)}}),{status:'INVALID_ARGUMENT'});
  await act('course',{course});
  const c=(await state()).dateCourse;
  assert.equal(c.status,'pending');
  assert.equal(c.cost,undefined);
  await act('reviewCourse',{revision:c.revision,status:'approved'},operator);
  assert.equal(require('../twoWeeksDateCourses').makeCourseOption({...await state(),id}).ownerId,id);
  await act('course',{revision:c.revision,course:{...course,description:'산책하고 책을 구경해요'}});
  const revised=(await state()).dateCourse;
  assert.notEqual(revised.revision,c.revision);
  assert.equal(revised.status,'pending');
  assert.equal(revised.description,'산책하고 책을 구경해요');
  await assert.rejects(act('removeCourse',{revision:c.revision}),{status:'ABORTED'});
  await act('removeCourse',{revision:revised.revision});
  assert.equal((await state()).dateCourse,null);
  const type='education',file={type:'application/pdf',base64:Buffer.from('%PDF-1.4\nlocal fixture').toString('base64')};
  await act('submitProof',{type,consent:true,file});
  const proofRef=db.doc('twoweeksTrustRequests/'+id+'~'+type), p=(await proofRef.get()).data();
  assert.ok((await admin.storage().bucket().file(p.path).exists())[0]);
  await assert.rejects(act('readProof',{type,revision:p.revision}),{status:'PERMISSION_DENIED'});
  await assert.rejects(act('reviewProof',{type,revision:p.revision,status:'approved',checked:true},operator),{status:'INVALID_ARGUMENT'});
  assert.equal((await act('readProof',{type,revision:p.revision},operator)).base64,file.base64);
  await act('reviewProof',{type,revision:p.revision,status:'approved',checked:true},operator);
  assert.ok(!(await admin.storage().bucket().file(p.path).exists())[0]);
  assert.ok(require('../twoWeeksMemberExperience').visibleBadges(await state()).some(x=>x.key===type));
  const accepted=(await state()).trustPass[type];
  await act('reviewProof',{type,revision:accepted.revision,status:'revoked',reason:'검토 취소'},operator);
  assert.ok(!require('../twoWeeksMemberExperience').visibleBadges(await state()).some(x=>x.key===type));
  assert.ok((await act('history',{},operator)).items.some(x=>x.action==='readProof'));
});
test('experience: exit reason idempotency, 30-day quota, admin-only report and deadline',async()=>{
  const input={surface:'landing',reason:'나중에 가입하려고요',visitor:randomUUID(),eventId:randomUUID(),stage:'landing',device:'mobile',test:true,comment:'테스트 의견'};
  const send=(p)=>call('recordTwoWeeksExitSurvey',p,member);
  assert.ok((await send(input)).saved); assert.ok((await send(input)).duplicate);
  const latestReason = '나중에 가입할게요';
  assert.ok((await send({...input,reason:latestReason,eventId:randomUUID()})).saved);
  await assert.rejects(send({...input,reason:'알 수 없는 사유',eventId:randomUUID()}),{status:'INVALID_ARGUMENT'});
  assert.ok((await send({...input,surface:'register',reason:'본인인증이 부담되거나 어려워요',visitor:randomUUID(),eventId:randomUUID(),stage:'identity'})).saved);
  assert.ok((await send({...input,surface:'register',reason:'기타 의견',visitor:randomUUID(),eventId:randomUUID(),stage:'availability',comment:'문의 010-1234-5678'})).saved);
  assert.ok((await send({...input,eventId:randomUUID()})).limited);
  const date=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const range={from:date,to:date,includeTest:true};
  await assert.rejects(call('manageTwoWeeksExitSurvey',range,member),{status:'PERMISSION_DENIED'});
  const overview=await call('manageTwoWeeksExitSurvey',range,operator);
  assert.ok(overview.tests>=4);
  assert.equal(overview.groups[JSON.stringify(['landing',latestReason,'landing','mobile'])],2);
  assert.equal(overview.groups[JSON.stringify(['landing',input.reason,'landing','mobile'])],undefined);
  assert.equal(overview.groups[JSON.stringify(['register','본인인증이 부담되거나 어려워요','identity','mobile'])],1);
  assert.ok(overview.comments.some((row)=>row.comment==='문의 [비공개]'));
  assert.ok((await db.collection('twoweeksExitResponses').where('reason','==',input.reason).get()).size>=1);
  const withoutTests=await call('manageTwoWeeksExitSurvey',{...range,includeTest:false},operator);
  assert.equal(withoutTests.groups[JSON.stringify(['landing',latestReason,'landing','mobile'])],undefined);
  await assert.rejects(call('manageTwoWeeksExitSurvey',{action:'deadline',endDate:'2026-02-31'},operator),{status:'INVALID_ARGUMENT'});
  assert.ok((await call('manageTwoWeeksExitSurvey',{action:'deadline',endDate:'2026-12-20'},operator)).ok);
});
test('experience: recall and dispatch are mutually exclusive and keep money and newer proposals intact',async()=>{
  const m=runId+'dispatch',ids=[m+'m',m+'f'],ref=db.doc('twoweeksMatches/'+m);
  const apps=ids.map(id=>db.doc('twoweeksApplications/'+id));
  const seed=async()=>{await ref.set({maleApplicationId:ids[0],femaleApplicationId:ids[1],status:'proposed',proposalStatus:'proposed',scheduleStatus:'not_started',proposalDispatch:'pending'});
    await Promise.all(apps.map(r=>r.set({basic:{phone:'01012341234'},currentProposal:{matchId:m,response:'pending'},matchingStatus:'proposed',deposit:{balance:20000}})));};
  const act=(action,fields={})=>call('controlTwoWeeksProposalDispatch',{matchId:m,action,...fields},operator);
  await seed();assert.ok((await act('recall')).recalled);assert.equal((await act('claim')).claimed,false);
  assert.equal((await apps[0].get()).data().deposit.balance,20000);assert.equal((await ref.get()).data().status,'cancelled');
  await seed();assert.ok((await act('claim')).claimed);assert.equal((await act('claim')).claimed,false);
  await assert.rejects(act('recall'),{status:'FAILED_PRECONDITION'});
  await apps[0].update({currentProposal:{matchId:'newer'}});
  await act('finish',{results:{male:{status:'sent'},female:{status:'skipped'}}});
  assert.deepEqual((await apps[0].get()).data().currentProposal,{matchId:'newer'});
  assert.equal((await ref.get()).data().proposalSms.female.status,'unknown');
});
test('experience: both members approve the course terms, retain three cafe alternatives and preserve billing',async()=>{
  const matchId=runId+'course',ids=[matchId+'a',matchId+'b'],guest=await createLocalAccount();
  const refs=ids.map(id=>db.doc('twoweeksApplications/'+id)),now=new Date().toISOString();
  const source={ownerId:ids[0],revision:'v1',status:'approved',name:'공원 산책',type:'산책',venue:'공원',address:'서울 공원길',description:'공원 한 바퀴',cost:5000,reservation:true,duration:30};
  await Promise.all(refs.map((r,i)=>r.set({...application(i?'female':'male','가상회사'+i,i?guest.localId:member.localId),currentProposal:{matchId},...(i?{}:{dateCourse:source})})));
  const billing={phase:'before_schedule',status:'cleared'};
  const schedulePolicy=require('../twoWeeksSchedulePolicy').buildSchedulePolicy(Date.now());
  const ref=db.doc('twoweeksMatches/'+matchId), schedule={status:'ready',openedAtClient:now,dueAtClient:new Date(Date.now()+86400000).toISOString()};
  await ref.set({maleApplicationId:ids[0],femaleApplicationId:ids[1],status:'mutualAccepted',scheduleStatus:'ready',schedule,mutualAcceptedAtClient:now,schedulePolicy,paymentGate:billing});
  await Promise.all(ids.map((id,i)=>db.doc('twoweeksProposalResponses/'+id+'_'+ids[1-i]).set({matchId,response:'accepted'})));
  const opts=await call('getTwoWeeksDateCourseOptions',{applicationId:ids[0],matchId},member);
  const course=opts.options[0].id;
  const cafes=[0,1,2].map(i=>matchId+'c'+i);
  await Promise.all(cafes.map(id=>db.doc('twoweeksCafeCandidates/'+id).set({status:'active',name:'카페',area:'강남구'})));
  const times=schedulePolicy.timeOptions.slice(0,3).map(t=>t.id);
  const first={matchId,viewerApplicationId:ids[0],candidateApplicationId:ids[1],timeIds:times,placeIds:[...cafes,course],mode:'first'};
  const final={matchId,viewerApplicationId:ids[1],candidateApplicationId:ids[0],timeId:times[0],placeId:course,mode:'final'};
  const {recordTwoWeeksSchedule}=require('../twoWeeksScheduleSubmission');
  const run=(data,user)=>recordTwoWeeksSchedule({data,auth:{uid:user.localId,token:{}}},db);
  await assert.rejects(run(first,member),{code:'failed-precondition'});
  const proposed=await run({...first,consentedCourseIds:[course]},member);assert.equal(proposed.placeChoices.length,4);
  await assert.rejects(run(final,guest),{code:'failed-precondition'});
  await refs[0].update({'dateCourse.status':'disabled'});
  await assert.rejects(run({...final,consentedCourseIds:[course]},guest),{code:'failed-precondition'});
  await refs[0].update({'dateCourse.status':'approved'});
  const confirmed=await run({...final,consentedCourseIds:[course]},guest);
  assert.equal(confirmed.finalMeeting.finalPlaceChoice.cost,5000);
  await refs[0].update({'dateCourse.cost':10000});
  const after=(await ref.get()).data();
  assert.equal(after.finalMeeting.finalPlaceChoice.cost,5000);assert.deepEqual(after.paymentGate,billing);
  assert.deepEqual((await refs[0].get()).data().deposit,application('male','x','y').deposit);
});

test('date course revision: proposal options, withdrawal recovery and final meeting details', async () => {
  const matchId = runId + 'course-v2';
  const ids = [matchId + 'a', matchId + 'b'];
  const guest = await createLocalAccount();
  const refs = ids.map(id => db.doc('twoweeksApplications/' + id));
  const source = (i, rev) => ({
    formatVersion: 2, ownerId: ids[i], revision: rev, status: 'approved',
    name: i ? '커피와 책' : '산책과 사진', type: i ? '서점·독서' : '사진',
    venue: i ? '서점 입구에서 봐요' : '공원 정문에서 봐요',
    address: i ? '서울 서점길' : '서울 공원길', description: '공개 장소에서 만나 함께 둘러봐요',
  });
  await Promise.all(refs.map((ref, i) => ref.set({
    ...application(i ? 'female' : 'male', '가상회사' + i, i ? guest.localId : member.localId),
    currentProposal: { matchId }, dateCourse: source(i, 'v1'),
  })));
  const billing = { phase: 'before_schedule', status: 'cleared' };
  const schedulePolicy = require('../twoWeeksSchedulePolicy').buildSchedulePolicy(Date.now());
  const now = new Date().toISOString();
  const ref = db.doc('twoweeksMatches/' + matchId);
  await ref.set({
    maleApplicationId: ids[0], femaleApplicationId: ids[1], status: 'mutualAccepted',
    scheduleStatus: 'ready', schedule: { status: 'ready', openedAtClient: now, dueAtClient: new Date(Date.now() + 86400000).toISOString() },
    mutualAcceptedAtClient: now, schedulePolicy, paymentGate: billing,
  });
  await Promise.all(ids.map((id, i) => db.doc('twoweeksProposalResponses/' + id + '_' + ids[1-i]).set({ matchId, response: 'accepted' })));
  const optionsFor = (i) => call('getTwoWeeksDateCourseOptions', { applicationId: ids[i], matchId }, i ? guest : member);
  const { options } = await optionsFor(0);
  assert.deepEqual(options.map(option => option.ownerId), ids);
  assert.equal(options[0].cafeMapUrl, 'https://map.naver.com/p/search/' + encodeURIComponent(source(0, 'v1').address));
  const courseIds = options.map(option => option.id);
  const cafes = [0, 1, 2].map(i => matchId + 'c' + i);
  await Promise.all(cafes.map(id => db.doc('twoweeksCafeCandidates/' + id).set({ status: 'active', name: '공개 카페', area: '강남구' })));
  const timeIds = schedulePolicy.timeOptions.slice(0, 3).map(time => time.id);
  const { recordTwoWeeksSchedule } = require('../twoWeeksScheduleSubmission');
  const run = (data, user) => recordTwoWeeksSchedule({ data, auth: { uid: user.localId, token: {} } }, db);
  const first = { mode: 'first', matchId, viewerApplicationId: ids[0], candidateApplicationId: ids[1], timeIds, placeIds: [...cafes, ...courseIds], consentedCourseIds: courseIds };
  const proposed = await run(first, member);
  assert.equal(proposed.placeChoices.length, 5);

  await refs[0].update({ dateCourse: null });
  assert.deepEqual((await optionsFor(1)).options.map(option => option.id), [courseIds[1]]);
  const final = { mode: 'final', matchId, viewerApplicationId: ids[1], candidateApplicationId: ids[0], timeId: timeIds[0] };
  await assert.rejects(run({ ...final, placeId: courseIds[0], consentedCourseIds: courseIds }, guest), { code: 'failed-precondition' });
  const confirmed = await run({ ...final, placeId: courseIds[1], consentedCourseIds: [courseIds[1]] }, guest);
  assert.equal(confirmed.finalMeeting.meetingPoint, source(1, 'v1').venue);
  assert.equal(confirmed.finalMeeting.finalPlaceChoice.cost, undefined);
  assert.equal(confirmed.finalMeeting.paymentNote, '');
  assert.match(confirmed.finalMeeting.meetingGuide, /두 분이 직접/);
  await refs[1].update({ dateCourse: source(1, 'v2') });
  const after = (await ref.get()).data();
  assert.equal(after.finalMeeting.finalPlaceChoice.revision, 'v1');
  assert.deepEqual(after.paymentGate, billing);
});

test('experience: final validation checks both QA participants, explicit requirements and a recalled pair',async()=>{
  const ids=[runId+'_pool_m',runId+'_pool_f'],refs=ids.map(id=>db.doc('twoweeksApplications/'+id));
  await Promise.all(refs.map((r,i)=>r.set(application(i?'female':'male',i?'파란연구소':'보라기획',i?runId:member.localId))));
  const propose=(mode)=>call('createTwoWeeksSafeMatch',{maleApplicationId:ids[0],femaleApplicationId:ids[1],mode,dispatchProtocol:1,operationId:randomUUID()},operator);
  for(const r of refs){await r.update({isTest:true});await assert.rejects(propose('automatic'),/테스트 계정/);await r.update({isTest:false});}
  await refs[0].update({communityProfile:{required:['비흡연']}});await refs[1].update({'matchingPreferences.smoking':'smoker'});
  await assert.rejects(propose('automatic'),/필수조건/);await assert.rejects(propose('manual'),/필수조건/);
  await refs[1].update({'matchingPreferences.smoking':'non_smoker'});
  const first=await propose('automatic');
  await call('controlTwoWeeksProposalDispatch',{action:'recall',matchId:first.matchId},operator);
  const next=await propose('manual');assert.notEqual(next.matchId,first.matchId);
  assert.equal((await db.doc('twoweeksMatches/'+first.matchId).get()).data().proposalDispatch,'recalled');
  assert.equal((await refs[0].get()).data().currentProposal.matchId,next.matchId);
});
test('experience: stored distinct manner votes, duplicated trigger delivery, open report, correction and release',async()=>{
  const {rebuild,recalculate}=require('../twoWeeksManners');
  const target=runId+'_manner',targetRef=db.doc('twoweeksApplications/'+target);
  await targetRef.set(application('female','에이',member.localId));
  const matchIds=[],raters=[];
  for(let i=0;i<5;i++){
    const rater=runId+'_r'+i,m=runId+'_rated'+i;matchIds.push(m);raters.push(rater);
    await db.doc('twoweeksApplications/'+rater).set(application('male','비',runId));
    await db.doc('twoweeksMatches/'+m).set({roundId:runId,maleApplicationId:rater,femaleApplicationId:target,status:'confirmed',finalMeeting:{placeName:'카페'},feedbackStatus:'completed'});
    await db.doc('twoweeksFeedbackPrivate/'+m).set({feedbacks:{[rater]:{meetingResult:'met',mannerScore:i<3?5:4},[target]:{meetingResult:'met'}}});
    await rebuild(db,m);
  }
  await rebuild(db,matchIds[0]);const summary=async()=>(await targetRef.get()).data().trustPass.manners;
  assert.deepEqual(await summary(),{count:5,sum:23,status:'approved'});
  const report=db.doc('twoweeksSafetyReports/'+runId+'_severe');await report.set({targetApplicationId:target,reason:'threat',urgent:true,status:'new'});
  await recalculate(db,target);assert.equal((await summary()).status,'held');
  await report.update({status:'closed'});await recalculate(db,target);assert.equal((await summary()).status,'approved');
  await call('manageTwoWeeksMemberExperience',{action:'correctRating',applicationId:target,matchId:matchIds[0],score:null,reason:'로컬 정정'},operator);
  assert.equal((await summary()).count,4);assert.equal((await summary()).status,'unverified');
});
