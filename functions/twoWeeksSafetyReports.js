const admin=require('firebase-admin');
const crypto=require('node:crypto');
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {onSchedule}=require('firebase-functions/v2/scheduler');
const {assertApplicationOwner,isAdminUid}=require('./twoWeeksCallerAuth');
const {sendTwoWeeksAdminSms}=require('./twoWeeksAdminSms');
if (!admin.apps.length) admin.initializeApp();
const REGION='asia-northeast3';
const REASONS=['false_profile','inappropriate','privacy','threat','other'];
const STATUSES=['new','reviewing','held','resolved','closed'];
const clean=(v,n=1500)=>String(v || '').trim().slice(0,n);
const id=v=>/^[\w-]{1,160}$/.test(v || '');
function audit(db,uid,action,details={}) { return db.collection('twoweeksSafetyAudit').add({adminUid:uid,action,...details,at:new Date().toISOString(),createdAt:admin.firestore.FieldValue.serverTimestamp()}); }
async function requireAdmin(request) {
  if (!request.auth?.uid || !await isAdminUid(request.auth.uid)) throw new HttpsError('permission-denied','관리자 권한이 필요합니다.');
}
function decodeEvidence(item) {
  const type=clean(item.type,40),body=clean(item.base64,3*1024*1024);
  if (!['image/jpeg','image/png','image/webp'].includes(type) || !/^[A-Za-z0-9+/]+={0,2}$/.test(body)) throw new HttpsError('invalid-argument','증빙 이미지를 확인해주세요.');
  const bytes=Buffer.from(body,'base64');
  const valid=type==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:
    type==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
      bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
  if (!valid || bytes.length>2*1024*1024) throw new HttpsError('invalid-argument','증빙은 JPG·PNG·WEBP 이미지 1장당 2MB까지입니다.');
  return {type,bytes};
}
async function submitReport(request,db=admin.firestore(),bucket=admin.storage().bucket()) {
  const {applicationId,matchId,operationId,reason,description,evidence=[]}=request.data || {};
  if (![applicationId,matchId,operationId].every(id)||!REASONS.includes(reason)||!clean(description)||!Array.isArray(evidence)||evidence.length>3) throw new HttpsError('invalid-argument','신고 사유와 내용을 확인해주세요.');
  await assertApplicationOwner(request,applicationId,{allowAdmin:false,allowQaAdmin:true});
  const match=await db.collection('twoweeksMatches').doc(matchId).get();
  const participants=[match.data()?.maleApplicationId,match.data()?.femaleApplicationId];
  if (!match.exists||!participants.includes(applicationId)) throw new HttpsError('permission-denied','본인의 매칭에 대해서만 신고할 수 있습니다.');
  const reportId=crypto.createHash('sha256').update(`${applicationId}:${operationId}`).digest('hex');
  const ref=db.collection('twoweeksSafetyReports').doc(reportId);
  const limitRef=db.collection('twoweeksSecurityRateLimits').doc(`safety_${crypto.createHash('sha256').update(applicationId).digest('hex')}`);
  const signature=crypto.createHash('sha256').update(JSON.stringify({matchId,reason,description:clean(description)})).digest('hex');
  const decoded=evidence.map(decodeEvidence);
  const result=await db.runTransaction(async tx=>{
    const [old,lim]=await Promise.all([tx.get(ref),tx.get(limitRef)]);
    if(old.exists) {
      if(old.data().signature!==signature)throw new HttpsError('already-exists','신고 식별자가 이미 사용되었습니다.');
      return {ok:true,reportId,duplicate:true};
    }
    const now=Date.now(),windowStart=Number(lim.data()?.windowStart || 0),count=now-windowStart<3600000?Number(lim.data()?.count || 0):0;
    if(count>=5)throw new HttpsError('resource-exhausted','신고가 접수되어 있습니다. 추가 안전 문의는 고객센터로 연락해주세요.');
    tx.set(limitRef,{windowStart:count?windowStart:now,count:count+1});
    tx.create(ref,{reporterApplicationId:applicationId,targetApplicationId:participants.find(x=>x!==applicationId),matchId,
      reason,description:clean(description),urgent:reason==='threat',status:'new',assignedAdminUid:'',actionNote:'',followUpRequired:reason==='threat',
      operationId,signature,createdAtClient:new Date(now).toISOString(),updatedAtClient:new Date(now).toISOString(),
      evidenceState:decoded.length?'uploading':'none',evidence:[],createdAt:admin.firestore.FieldValue.serverTimestamp()});
    return {ok:true,reportId,duplicate:false};
  });
  if(result.duplicate)return result;
  const uploaded=[];
  try {
    for(let i=0;i<decoded.length;i++) {
      const path=`twoweeksSafetyEvidence/${reportId}/${i}`;
      await bucket.file(path).save(decoded[i].bytes,{resumable:false,metadata:{contentType:decoded[i].type,cacheControl:'private,no-store',metadata:{}}});
      uploaded.push({path,type:decoded[i].type,size:decoded[i].bytes.length});
    }
    await ref.update({evidence:uploaded,evidenceState:decoded.length?'ready':'none'});
  } catch {
    await ref.update({evidence:uploaded,evidenceState:'partial'});
    // The report remains received even when evidence upload fails.
    return {...result,evidenceIncomplete:true};
  }
  if(reason==='threat')await sendTwoWeeksAdminSms({message:'[투윅스] 안전상 우려 신고가 접수되었습니다. 관리자 신고 관리에서 확인해주세요.',subject:'투윅스 안전 신고'});
  return result;
}
async function listReports(request,db=admin.firestore()) {
  await requireAdmin(request);
  const before=clean(request.data?.before,40);
  let query=db.collection('twoweeksSafetyReports').orderBy('createdAtClient','desc').limit(50);
  if(before)query=query.startAfter(before);
  const snap=await query.get();
  await audit(db,request.auth.uid,'list_reports',{reportIds:snap.docs.map(d=>d.id)});
  return {reports:snap.docs.map(d=>{const {signature:_signature,operationId:_op,createdAt:_created,...value}=d.data();return{id:d.id,...value};}),nextCursor:snap.size===50?snap.docs[snap.size-1].data().createdAtClient:''};
}
async function readEvidence(request,db=admin.firestore(),bucket=admin.storage().bucket()) {
  await requireAdmin(request);
  const {reportId,index}=request.data || {};
  if(!id(reportId)||!Number.isInteger(index)||index<0||index>2)throw new HttpsError('invalid-argument','증빙 항목을 확인해주세요.');
  const report=await db.collection('twoweeksSafetyReports').doc(reportId).get();
  const file=report.data()?.evidence?.[index];
  if(!file || !file.path.startsWith(`twoweeksSafetyEvidence/${reportId}/`))throw new HttpsError('not-found','증빙을 찾을 수 없습니다.');
  await audit(db,request.auth.uid,'read_evidence',{reportId,index});
  const [data]=await bucket.file(file.path).download();
  return {dataUrl:`data:${file.type};base64,${data.toString('base64')}`};
}
async function manageReport(request,db=admin.firestore()) {
  await requireAdmin(request);
  const {reportId,status,actionNote,followUpRequired=false,holdAction='keep',holdDays=0}=request.data || {};
  if(!id(reportId)||!STATUSES.includes(status)||!clean(actionNote)||!['keep','hold','release'].includes(holdAction)||!Number.isInteger(holdDays)||holdDays<0||holdDays>365)throw new HttpsError('invalid-argument','처리 상태·조치 사유·보류 기간을 확인해주세요.');
  const reportRef=db.collection('twoweeksSafetyReports').doc(reportId);
  return db.runTransaction(async tx=>{
    const report=await tx.get(reportRef);
    if(!report.exists)throw new HttpsError('not-found','신고를 찾을 수 없습니다.');
    const targetRef=db.collection('twoweeksApplications').doc(report.data().targetApplicationId);
    const target=await tx.get(targetRef);
    if(!target.exists)throw new HttpsError('not-found','대상 회원을 찾을 수 없습니다.');
    const now=new Date().toISOString();
    const currentHold=target.data().safetyHold || {};
    const holdActive=currentHold.active===true&&(!currentHold.untilMs||currentHold.untilMs>Date.now());
    if(status==='held'&&(holdAction==='release'||(holdAction==='keep'&&!holdActive)))throw new HttpsError('failed-precondition','매칭 보류 상태를 저장하려면 신규 매칭 보류 조치를 선택해주세요.');
    if(holdAction==='hold'&&target.data().safetyHold?.active&&target.data().safetyHold.sourceReportId&&target.data().safetyHold.sourceReportId!==reportId)throw new HttpsError('failed-precondition','다른 신고에서 보류 중입니다. 기존 보류를 덮어쓰지 않고 해당 신고에서 함께 검토해주세요.');
    if(holdAction==='release'&&target.data().safetyHold?.sourceReportId&&target.data().safetyHold.sourceReportId!==reportId)throw new HttpsError('failed-precondition','다른 신고로 설정된 보류입니다. 해당 신고에서 해제해주세요.');
    const completed=['resolved','closed'].includes(status)&&followUpRequired!==true;
    const wasCompleted=['resolved','closed'].includes(report.data().status)&&report.data().followUpRequired!==true;
    const retentionCompletedAtClient=completed?(wasCompleted&&report.data().retentionCompletedAtClient?report.data().retentionCompletedAtClient:now):'';
    const patch={status,retentionCompletedAtClient,actionNote:clean(actionNote),followUpRequired:followUpRequired===true,assignedAdminUid:request.auth.uid,updatedAtClient:now,
      ...(status==='closed'?{closedAtClient:now}:{closedAtClient:''})};
    tx.update(reportRef,patch);
    if(holdAction!=='keep')tx.update(targetRef,{safetyHold:{active:holdAction==='hold',untilMs:holdAction==='hold'&&holdDays?Date.now()+holdDays*86400000:0,
      sourceReportId:reportId,changedByUid:request.auth.uid,changedAtClient:now},updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    tx.create(db.collection('twoweeksSafetyAudit').doc(),{action:'manage_report',reportId,adminUid:request.auth.uid,at:now,
      before:{status:report.data().status,hold:target.data().safetyHold || {}},after:{...patch,holdAction,holdDays}});
    return {ok:true,activeMatchId:target.data().currentProposal?.matchId || ''};
  });
}
async function manageHold(request,db=admin.firestore()) {
  await requireAdmin(request);
  const {applicationId,active,days=0,reason}=request.data || {};
  if(!id(applicationId)||typeof active!=='boolean'||!Number.isInteger(days)||days<0||days>365||!clean(reason,500))throw new HttpsError('invalid-argument','보류 사유와 기간을 확인해주세요.');
  const ref=db.collection('twoweeksApplications').doc(applicationId);
  return db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists)throw new HttpsError('not-found','회원을 찾을 수 없습니다.');
    const before=snap.data().safetyHold || {};
    if(before.active&&(!before.untilMs||before.untilMs>Date.now())&&before.sourceReportId) {
      const linked=await tx.get(db.collection('twoweeksSafetyReports').doc(before.sourceReportId));
      if(linked.exists)throw new HttpsError('failed-precondition','신고에 연결된 보류는 신고 관리에서 변경해주세요.');
      // A retention-expired report must not make an ongoing hold impossible
      // to release. The administrator still supplies a reason and audit record.
    }
    const now=new Date().toISOString();
    const next={active,untilMs:active&&days?Date.now()+days*86400000:0,changedAtClient:now,changedByUid:request.auth.uid};
    tx.update(ref,{safetyHold:next,updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    tx.create(db.collection('twoweeksSafetyAudit').doc(),{applicationId,action:'manual_hold',before,after:next,reason:clean(reason,500),adminUid:request.auth.uid,at:now});
    return{ok:true,activeMatchId:snap.data().currentProposal?.matchId || ''};
  });
}
async function reportHistory(request,db=admin.firestore()) {
  await requireAdmin(request);
  const reportId=String(request.data?.reportId || '');
  if(!id(reportId))throw new HttpsError('invalid-argument','신고를 선택해주세요.');
  const rows=await db.collection('twoweeksSafetyAudit').where('reportId','==',reportId).limit(100).get();
  await audit(db,request.auth.uid,'read_history',{reportId});
  return{history:rows.docs.map(d=>{const {createdAt:_at,...data}=d.data();return data;}).sort((a,b)=>String(b.at).localeCompare(String(a.at)))};
}
async function cleanupSafetyData() {
  // No default retention is invented: an approved, separately recorded policy is required.
  const db=admin.firestore();
  const config=await db.collection('twoweeksSettings').doc('safetyRetention').get();
  const days=Number(config.data()?.closedReportDays || 0);
  if(!config.data()?.approvedByUid||![90,180,365].includes(days))return;
  const cutoff=new Date(Date.now()-days*86400000).toISOString();
  const reports=await db.collection('twoweeksSafetyReports').where('retentionCompletedAtClient','>', '').where('retentionCompletedAtClient','<=',cutoff).limit(100).get();
  for(const d of reports.docs) {
    if(d.data().legalHold===true||d.data().followUpRequired===true)continue;
    await admin.storage().bucket().deleteFiles({prefix:`twoweeksSafetyEvidence/${d.id}/`});
    const logs=await db.collection('twoweeksSafetyAudit').where('reportId','==',d.id).get();
    for(const log of logs.docs)await log.ref.delete();
    // Minimal action history remains separate; remove the report and its content.
    await d.ref.delete();
  }
}
module.exports={REASONS,STATUSES,decodeEvidence,submitReport,listReports,readEvidence,manageReport,manageHold,reportHistory,cleanupSafetyData,
  submitTwoWeeksSafetyReport:onCall({region:REGION,memory:'256MiB',timeoutSeconds:60}, request => submitReport(request)),
  listTwoWeeksSafetyReports:onCall({region:REGION}, request => listReports(request)),
  readTwoWeeksSafetyEvidence:onCall({region:REGION}, request => readEvidence(request)),
  manageTwoWeeksSafetyReport:onCall({region:REGION}, request => manageReport(request)),
  manageTwoWeeksSafetyHold:onCall({region:REGION}, request => manageHold(request)),
  getTwoWeeksSafetyReportHistory:onCall({region:REGION}, request => reportHistory(request)),
  cleanupTwoWeeksSafetyData:onSchedule({region:REGION,schedule:'every day 04:15',timeZone:'Asia/Seoul'},cleanupSafetyData)};
