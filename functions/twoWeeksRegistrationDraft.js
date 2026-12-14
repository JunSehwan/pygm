const admin=require('firebase-admin');
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {onSchedule}=require('firebase-functions/v2/scheduler');
if(!admin.apps.length)admin.initializeApp();
const TTL=7*86400000;
const TEXT_FIELDS=['name','gender','nickname','birthYear','phone','height','introduction','maritalStatus','preferredArea','marriagePlan','childrenPlan','religion','religionPreference','smoking','smokingPreference','drinkingFrequency','jobCategory','companyScale','organizationName','educationLevel','schoolName','mbti','mbtiDraft','preferredAgeMin','preferredAgeMax','preferredDrinking','additionalPreference','selfReportedSource','selfReportedSourceDetail','referrerName','referrerPhoneLast4'];
const ARRAY_FIELDS=['activityAreas','availableTimeSlots','interests','preferredStyles','preferredJobCategories','charmTypes','strictPreferences','idealPriorities','idealImpressions'];
function sanitizeDraft(form={}) {
  const result={selectionDefaultsVersion:2,hasReferrer:form.hasReferrer===true};
  for(const key of TEXT_FIELDS)result[key]=String(form[key] || '').trim().slice(0,key==='introduction'?500:300);
  for(const key of ARRAY_FIELDS)result[key]=Array.isArray(form[key])?form[key].slice(0,12).map(v=>String(v).slice(0,60)):[];
  // Required consent must be confirmed at final submission; the separate religious
  // data consent is retained only with its own evidence and can be revoked.
  result.consents={religionSensitive:form.consents?.religionSensitive===true,marketing:form.consents?.marketing===true};
  if(!result.consents.religionSensitive){result.religion='';result.religionPreference='';}
  result.phoneVerified=false;result.phoneVerificationSkipped=false;result.identityVerifiedData=null;
  const proof=form.identityVerifiedData || {};
  if(/^[\w-]{1,100}$/.test(proof.identityVerificationId || ''))result.identityVerificationId=proof.identityVerificationId;
  return result;
}
async function manageDraft(request,db=admin.firestore()) {
  const uid=request.auth?.uid;
  if(!uid)throw new HttpsError('unauthenticated','작성 내용을 저장하려면 인증 세션이 필요합니다.');
  const action=request.data?.action;
  const ref=db.collection('twoweeksRegistrationDrafts').doc(uid);
  if(action==='delete'){await ref.delete();return{ok:true};}
  if(action==='load') {
    const snap=await ref.get();
    if(!snap.exists)return{draft:null};
    const data=snap.data();
    if(data.expiresAt.toMillis()<=Date.now()){await ref.delete();return{draft:null};}
    const form={...data.form};
    const proofId=form.identityVerificationId;delete form.identityVerificationId;
    if(proofId) {
      const proofSnap=await db.collection('twoweeksIdentityVerifications').doc(proofId).get();
      const proof=proofSnap.data() || {};
      if(proof.ownerUid===uid&&proof.verified===true&&proof.expiresAt?.toMillis()>Date.now()) {
        form.phoneVerified=true;
        form.identityVerifiedData={verified:true,provider:proof.provider || 'PORTONE',identityVerificationId:proofId,
          phone:proof.phone || '',name:proof.name || '',birth:proof.birth || '',gender:proof.gender || ''};
      }
    }
    return{draft:{form,screenName:data.screenName,flowVersion:data.flowVersion,updatedAt:data.updatedAtMs,ownerUid:uid,resumeAfterReverify:data.resumeAfterReverify===true}};
  }
  if(action!=='save')throw new HttpsError('invalid-argument','작성본 요청을 확인해주세요.');
  const form=sanitizeDraft(request.data.form);
  const now=Date.now();
  await db.runTransaction(async tx=>{
    const old=await tx.get(ref);
    if(now-Number(old.data()?.updatedAtMs || 0)<500)return;
    tx.set(ref,{ownerUid:uid,form,screenName:String(request.data.screenName || 'meeting').slice(0,40),flowVersion:String(request.data.flowVersion || '').slice(0,40),
      resumeAfterReverify:request.data.resumeAfterReverify===true,religionConsent:form.consents.religionSensitive?{version:"religion_optional_v1",ownerUid:uid,recordedAtMs:now}:null,updatedAtMs:now,expiresAt:admin.firestore.Timestamp.fromMillis(now+TTL)});
  });
  return{ok:true};
}
async function cleanupDrafts() {
  const db=admin.firestore();
  const snap=await db.collection('twoweeksRegistrationDrafts').where('expiresAt','<=',admin.firestore.Timestamp.now()).limit(400).get();
  if(!snap.empty){const batch=db.batch();snap.docs.forEach(d=>batch.delete(d.ref));await batch.commit();}
  // Only abandoned signup objects older than the draft TTL are eligible.
  // A durable cursor prevents existing member photos from starving later pages.
  const stateRef=db.collection('twoweeksCleanupState').doc('orphanSignupUploads');
  const state=await stateRef.get();
  const [files,next]=await admin.storage().bucket().getFiles({prefix:'twoweeksApplications/',maxResults:200,autoPaginate:false,
    ...(state.data()?.pageToken?{pageToken:state.data().pageToken}:{})});
  const exists=new Map();
  for(const file of files) {
    const parts=file.name.split('/');
    if(parts.length!==5||!['photos','verification'].includes(parts[3]))continue;
    const created=Date.parse(file.metadata?.timeCreated || '');
    if(!Number.isFinite(created)||Date.now()-created<TTL)continue;
    const applicationId=parts[1];
    if(!exists.has(applicationId))exists.set(applicationId,(await db.collection('twoweeksApplications').doc(applicationId).get()).exists);
    if(!exists.get(applicationId))await file.delete({ignoreNotFound:true});
  }
  await stateRef.set({pageToken:next?.pageToken || '',updatedAtMs:Date.now()});
}
module.exports={TTL,sanitizeDraft,manageDraft,cleanupDrafts,
  manageTwoWeeksRegistrationDraft:onCall({region:'asia-northeast3'}, request => manageDraft(request)),
  cleanupTwoWeeksRegistrationDrafts:onSchedule({region:'asia-northeast3',schedule:'every 24 hours'},cleanupDrafts)};
