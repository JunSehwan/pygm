const admin=require('firebase-admin');
const {onDocumentUpdated}=require('firebase-functions/v2/firestore');
const {preview}=require('./twoWeeksSafeMatch');
if(!admin.apps.length)admin.initializeApp();
async function syncPrivatePreviews(event,db=admin.firestore()) {
  const before=event.data?.before?.data(),after=event.data?.after?.data();
  if(!after||!before||after.status!=='approved'||after.reviewStatus!=='approved')return;
  const key=app=>JSON.stringify({basic:app.basic,identity:app.identity,profileTraits:app.profileTraits,preferences:app.matchingPreferences,religionConsent:app.consents?.religionSensitive,company:app.companyMatching,review:app.reviewStatus});
  if(key(before)===key(after))return;
  const applicationId=event.params.applicationId;
  const results=await Promise.all(['maleApplicationId','femaleApplicationId'].map(field=>db.collection('twoweeksMatches').where(field,'==',applicationId).get()));
  for(const matchSnap of results.flatMap(r=>r.docs)) {
    await db.runTransaction(async tx=>{
      const [current,application]=await Promise.all([tx.get(matchSnap.ref),tx.get(db.collection('twoweeksApplications').doc(applicationId))]);
      const match=current.data(),app=application.data();
      if(!match||!app||match.privacyPolicyVersion!=='private_org_v1'||app.status!=='approved'||app.reviewStatus!=='approved')return;
      if(['completed','cancelled','canceled','declined','expired','withdrawn'].includes(match.status))return;
      const viewer=match.maleApplicationId===applicationId?match.femaleApplicationId:match.maleApplicationId;
      if(!viewer)return;
      tx.update(matchSnap.ref,{[`candidatePreviews.${viewer}`]:preview({...app,id:applicationId})});
    });
  }
}
module.exports={syncPrivatePreviews,syncTwoWeeksPrivateProfilePreviews:onDocumentUpdated({document:'twoweeksApplications/{applicationId}',region:'asia-northeast3'},syncPrivatePreviews)};
