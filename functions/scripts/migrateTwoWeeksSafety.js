// Read-only by default. Uses Application Default Credentials; never embeds keys.
const admin=require('firebase-admin');
const {normalizeCompanyName}=require('../twoWeeksCompanyPolicy');
const {sanitizePublicCandidate,redactText}=require('../twoWeeksPublicProfilePolicy');
const args=process.argv.slice(2),value=name=>(args.find(a=>a.startsWith(`${name}=`)) || '').slice(name.length+1);
const projectId=value('--project-id'),apply=args.includes('--apply'),check=args.includes('--check');
if(!projectId)throw new Error('Specify --project-id=YOUR_PROJECT_ID. No database was changed.');
if(apply&&!projectId.startsWith('demo-')&&value('--confirm-project')!==projectId)throw new Error('For writes, repeat the exact project as --confirm-project=YOUR_PROJECT_ID.');
admin.initializeApp({projectId});
const db=admin.firestore();
function canonical(value) {
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}
async function pageCollection(name,visit) {
  let last=null,count=0;
  for(;;) {
    let q=db.collection(name).orderBy(admin.firestore.FieldPath.documentId()).limit(100);
    if(last)q=q.startAfter(last);
    const snap=await q.get();
    if(snap.empty)break;
    for(const doc of snap.docs){await visit(doc);count++;}
    last=snap.docs[snap.docs.length-1];
  }
  return count;
}
async function migrateMatch(tx,ref,stats) {
  const snap=tx?await tx.get(ref):await ref.get();if(!snap.exists)return;
  const match=snap.data();
  const ids=[match.maleApplicationId,match.femaleApplicationId].filter(Boolean);
  const apps=[];
  for(const id of ids){const r=db.collection('twoweeksApplications').doc(id),d=tx?await tx.get(r):await r.get();if(d.exists)apps.push({id:d.id,...d.data()});}
  const previews={};
  for(const [viewerId,old] of Object.entries(match.candidatePreviews || match.candidatePreviewByApplicationId || {})) {
    if(!ids.includes(viewerId)||!old||typeof old!=='object')continue;
    const source=apps.find(a=>a.id===old.id)||apps.find(a=>a.id!==viewerId);
    const input=source?{...old,basic:{...old.basic,introduction:source.basic?.introduction || ''}}:{...old,basic:{...old.basic,nickname:'회원',introduction:''}};
    previews[viewerId]=sanitizePublicCandidate(input,source?[source]:[old]);
  }
  function scrub(v){if(typeof v==='string')return redactText(v,apps);if(Array.isArray(v))return v.map(scrub);if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,scrub(x)]));return v;}
  const patch={privacyPolicyVersion:'private_org_v1',candidatePreviews:previews,
    maleName:redactText(apps.find(a=>a.id===match.maleApplicationId)?.basic?.nickname || '남성 회원',apps),
    femaleName:redactText(apps.find(a=>a.id===match.femaleApplicationId)?.basic?.nickname || '여성 회원',apps),
    operatorRecommendationNote:apps.length===2?redactText(match.operatorRecommendationNote || '',apps):'',
    publicMatchingReasons:scrub(match.publicMatchingReasons || [])};
  if(match.matchingCompatibility)patch.matchingCompatibility=scrub(match.matchingCompatibility);
  const changed=Object.entries(patch).some(([k,v])=>JSON.stringify(canonical(match[k]))!==JSON.stringify(canonical(v)));
  if(changed||match.candidatePreviewByApplicationId){stats.matchesNeedingUpdate++;if(tx)tx.update(ref,{...patch,candidatePreviewByApplicationId:admin.firestore.FieldValue.delete()});}
}
async function main() {
  const days=Number(value('--closed-report-days')),policyDate=value('--policy-date'),approvedBy=value('--approved-by');
  if(days||policyDate||approvedBy) {
    if(![90,180,365].includes(days)||!/^\d{4}-\d{2}-\d{2}$/.test(policyDate)||!Number.isFinite(Date.parse(policyDate))||!approvedBy)throw new Error('Specify approved retention, effective date and administrator before applying any changes.');
    if(apply){const {isAdminUid}=require('../twoWeeksCallerAuth');if(!await isAdminUid(approvedBy))throw new Error('Policy approver is not a configured administrator.');}
  }
  const stats={mode:apply?'apply':check?'check':'dry_run',projectId,applications:0,companyReviewPending:0,matches:0,matchesNeedingUpdate:0,publicReviewsNeedingReview:0};
  stats.applications=await pageCollection('twoweeksApplications',async d=>{
    const app=d.data();if(app.status==='withdrawn')return;
    if(!app.companyMatching){stats.companyReviewPending++;if(apply)await d.ref.update({companyMatching:{status:'pending',inputKey:normalizeCompanyName(app.identity?.organizationName || '')}});}
  });
  stats.matches=await pageCollection('twoweeksMatches',async d=>{if(apply)await db.runTransaction(tx=>migrateMatch(tx,d.ref,stats));else await migrateMatch(null,d.ref,stats);});
  // Static/legacy reviews are preserved, but are not labelled privacy-reviewed
  // until an operator republishes them from the source-linked private review.
  for(const collection of ['twoweeksPublicReviews','twoweeksPublicSuccessStories'])await pageCollection(collection,async d=>{if(d.data().privacyPolicyVersion!=='private_org_v1')stats.publicReviewsNeedingReview++;});
  if(apply&&days) {
    if(![90,180,365].includes(days)||!/^\d{4}-\d{2}-\d{2}$/.test(policyDate)||!approvedBy)throw new Error('Retention requires 90/180/365 days, --policy-date=YYYY-MM-DD and --approved-by=ADMIN_UID.');
    const {isAdminUid}=require('../twoWeeksCallerAuth');if(!await isAdminUid(approvedBy))throw new Error('Policy approver is not a configured administrator.');
    await db.collection('twoweeksSettings').doc('safetyRetention').set({closedReportDays:days,policyDate,approvedByUid:approvedBy,approvedAtClient:new Date().toISOString()});
  }
  console.log(JSON.stringify(stats,null,2));
  if(check&&stats.matchesNeedingUpdate)process.exitCode=2;
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
