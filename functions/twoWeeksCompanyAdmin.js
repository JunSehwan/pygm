const admin = require('firebase-admin');
const crypto = require('node:crypto');
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {isAdminUid} = require('./twoWeeksCallerAuth');
const {normalizeCompanyName, isCompanyPlaceholder, companyInput, resolveCompany} = require('./twoWeeksCompanyPolicy');
if (!admin.apps.length) admin.initializeApp();
const aliasId = name => crypto.createHash('sha256').update(normalizeCompanyName(name)).digest('hex');
const text = (v,n=100) => String(v || '').trim().slice(0,n);
async function assertAdmin(request) {
  if (!request.auth?.uid || !await isAdminUid(request.auth.uid)) throw new HttpsError('permission-denied','관리자 권한이 필요합니다.');
}
async function getCompanyReview(request, db = admin.firestore()) {
  await assertAdmin(request);
  const applicationId = text(request.data?.applicationId);
  if (!applicationId || applicationId.includes('/')) throw new HttpsError('invalid-argument','회원을 선택해주세요.');
  const [appSnap, masters] = await Promise.all([db.collection('twoweeksApplications').doc(applicationId).get(), db.collection('twoweeksCompanies').limit(300).get()]);
  if (!appSnap.exists) throw new HttpsError('not-found','회원을 찾을 수 없습니다.');
  const app = appSnap.data();
  const input = companyInput(app);
  const alias = input ? await db.collection('twoweeksCompanyAliases').doc(aliasId(input)).get() : null;
  return {input, inputKey:normalizeCompanyName(input), review:app.companyMatching || {}, resolved:resolveCompany(app, alias?.data()),
    companies:masters.docs.map(d=>({id:d.id,...d.data()}))};
}
async function reviewCompany(request, db = admin.firestore()) {
  await assertAdmin(request);
  const {applicationId, action, companyId, standardName, aliases=[], memo='', legalEntity='', branch=''} = request.data || {};
  if (!/^[\w-]{1,100}$/.test(applicationId || '') || !['confirm','separate','pending','not_applicable'].includes(action)) throw new HttpsError('invalid-argument','회사 확인 항목을 확인해주세요.');
  if (action === 'confirm' && companyId && !/^[\w-]{1,100}$/.test(companyId)) throw new HttpsError('invalid-argument','표준 회사를 다시 선택해주세요.');
  if (!text(memo,500)) throw new HttpsError('invalid-argument','확인 근거를 입력해주세요.');
  const appRef = db.collection('twoweeksApplications').doc(applicationId);
  const masterRef = action === 'separate' || (action === 'confirm' && !companyId) ? db.collection('twoweeksCompanies').doc() :
    (companyId && /^[\w-]{1,100}$/.test(companyId) ? db.collection('twoweeksCompanies').doc(companyId) : null);
  return db.runTransaction(async tx => {
    const appSnap = await tx.get(appRef);
    if (!appSnap.exists) throw new HttpsError('not-found','회원을 찾을 수 없습니다.');
    const app = appSnap.data();
    const input = companyInput(app);
    const key = normalizeCompanyName(input);
    if (request.data.expectedInputKey !== key) throw new HttpsError('aborted','회사 입력이 바뀌었습니다. 다시 조회해주세요.');
    const before = app.companyMatching || {};
    const companySnap = masterRef ? await tx.get(masterRef) : null;
    if (action === 'confirm' && companyId && !companySnap?.exists) throw new HttpsError('not-found','선택한 회사가 없습니다. 다시 조회해주세요.');
    const name = text(standardName || companySnap?.data()?.standardName || input);
    if (masterRef && (!key || !name)) throw new HttpsError('invalid-argument','입력 회사명과 표준 회사명을 확인해주세요.');
    if (masterRef && isCompanyPlaceholder(normalizeCompanyName(name))) {
      throw new HttpsError('invalid-argument','확인한 법인명을 입력하거나 회사 해당 없음으로 검토해주세요.');
    }
    const aliasNames = [...new Set([input,...(Array.isArray(aliases)?aliases:[])].map(x=>text(x))
      .filter(value => normalizeCompanyName(value) && !isCompanyPlaceholder(normalizeCompanyName(value))))].slice(0,21);
    const aliasRefs = action === 'confirm' ? [...new Set(aliasNames.map(aliasId))].map(id=>db.collection('twoweeksCompanyAliases').doc(id)) : [];
    const oldAliases = await Promise.all(aliasRefs.map(ref=>tx.get(ref)));
    if (oldAliases.some(d=>d.exists && d.data().companyId !== masterRef.id)) throw new HttpsError('already-exists','다른 법인에 연결된 별칭입니다. 다른 회사로 구분 기능을 사용해주세요.');
    const at = new Date().toISOString();
    const status = ['confirm','separate'].includes(action)?'confirmed':action;
    const next = {status,inputKey:key,companyId:masterRef?.id || '',standardName:masterRef?name:'',aliases:masterRef?aliasNames:[],reviewedByUid:request.auth.uid,reviewedAtClient:at};
    if (masterRef) tx.set(masterRef,{standardName:name,aliases:[...new Set([...(companySnap?.data()?.aliases || []),...aliasNames])].slice(0,60),status:'confirmed',
      legalEntity:text(legalEntity),branch:text(branch),updatedByUid:request.auth.uid,updatedAtClient:at},{merge:true});
    for (const ref of aliasRefs) tx.set(ref,{companyId:masterRef.id,standardName:name,status:'confirmed',updatedByUid:request.auth.uid,updatedAtClient:at});
    tx.update(appRef,{companyMatching:next,updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    tx.create(db.collection('twoweeksCompanyAudit').doc(),{applicationId,action,before,after:next,memo:text(memo,500),adminUid:request.auth.uid,at});
    return {ok:true,review:next};
  });
}
module.exports = {aliasId,getCompanyReview,reviewCompany,
  getTwoWeeksCompanyReview:onCall({region:'asia-northeast3'}, request => getCompanyReview(request)),
  reviewTwoWeeksCompany:onCall({region:'asia-northeast3'}, request => reviewCompany(request))};
