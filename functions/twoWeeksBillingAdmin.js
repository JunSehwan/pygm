// Operator-approved benefits for the future paid meeting policy.
// This callable does NOT activate billing or change a member's deposit policy.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const crypto = require('node:crypto');
const { isAdminUid } = require('./twoWeeksCallerAuth');
const { hasPriorCompletedMeeting } = require('./twoWeeksBillingLifecycle');

if (!admin.apps.length) admin.initializeApp();

const ACTIONS = new Set(['grant_fee_waivers', 'approve_frip', 'approve_external', 'revoke_external', 'recall_external']);
const ACTIVE_EXTERNAL = new Set(['approved', 'reserved', 'used']);
const ACTIVE_MEMBER_MATCH = new Set(['proposed', 'accepted', 'mutualAccepted', 'confirmed', 'schedule_action', 'schedule_wait', 'feedback_requested']);
const ISO = () => new Date().toISOString();
const validId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{10,100}$/.test(value);
const clean = (v, max = 80) => String(v || '').trim().slice(0, max);
const orderKey = (platform, orderId) => crypto.createHash('sha256').update(`${platform}:${orderId}`).digest('hex');
function assertActionRequest(data = {}) {
  const action = clean(data.action, 50);
  const applicationId = clean(data.applicationId, 120);
  const operationId = clean(data.operationId, 120);
  if (!ACTIONS.has(action) || !validId(applicationId) || !validId(operationId)) {
    throw new HttpsError('invalid-argument', '회원·작업 식별정보가 올바르지 않습니다.');
  }
  const count = Number(data.count);
  if (action === 'grant_fee_waivers' && (!Number.isInteger(count) || count < 1 || count > 3 ||
      !['event', 'compensation', 'special', 'other'].includes(data.reason))) {
    throw new HttpsError('invalid-argument', '지급 횟수(1~3회)와 사유를 확인해주세요.');
  }
  if (action === 'approve_external') {
    if (!/^[A-Za-z0-9_-]{2,30}$/.test(clean(data.platform, 31)) ||
        !/^[A-Za-z0-9_-]{4,80}$/.test(clean(data.orderId, 81))) {
      // Reliable order reference is mandatory: prevents reuse across members.
      throw new HttpsError('invalid-argument', '외부 플랫폼 코드와 주문번호를 입력해주세요.');
    }
  }
  return {action, applicationId, operationId, count,
    reason: clean(data.reason, 30), platform: action === 'approve_frip' ? 'frip' : clean(data.platform, 30),
    orderId: action === 'approve_frip' ? '' : clean(data.orderId, 80), memo:clean(data.memo,300)};
}
function buildActionPatch({ app, input, adminUid, timestamp }) {
  if (app.status === 'withdrawn' || app.withdrawal?.status === 'completed') {
    throw new HttpsError('failed-precondition', '탈퇴한 회원의 혜택은 변경할 수 없습니다.');
  }
  if (['grant_fee_waivers','approve_external','approve_frip'].includes(input.action) && (!['approved'].includes(app.status) || app.reviewStatus !== 'approved')) {
    throw new HttpsError('failed-precondition', '승인된 회원만 혜택을 지급할 수 있습니다.');
  }
  const old = app.billingBenefits || {};
  const existing = old.externalFirstMeeting || {};
  if (input.action === 'recall_external') {
    if (!input.memo) throw new HttpsError('invalid-argument','외부 결제 취소 확인 근거를 입력해주세요.');
    if (!existing.platform || !['approved','reserved','used','revoked'].includes(existing.status)) throw new HttpsError('failed-precondition','회수할 외부 결제 혜택이 없습니다.');
    if (existing.revokedForFuture === true) throw new HttpsError('already-exists','이미 회수 요청이 기록된 혜택입니다.');
    const idle = existing.status === 'approved' && !existing.usedMatchId && !existing.reservedMatchId && !app.currentProposal?.matchId;
    return {patch:{'billingBenefits.externalFirstMeeting':{...existing,
      ...(idle?{status:'revoked',paymentVerified:false,refunded:true}:{}),
      revokedForFuture:true,revocationRequested:true,revocationMemo:input.memo,revokedByUid:adminUid,revokedAtClient:timestamp}},
      message:idle?'외부 혜택을 회수했습니다.':'혜택 회수 검토를 기록했습니다. 진행 중인 만남·금전 기록은 유지되며 향후 혜택 재사용은 제한됩니다.'};
  }
  if (input.action === 'grant_fee_waivers') {
    const prior = old.feeWaivers || {};
    const available = Number(prior.available || 0);
    if (!Number.isSafeInteger(available) || available < 0 || available + input.count > 1000000) {
      throw new HttpsError('failed-precondition', '면제권 잔여 수량을 확인해주세요.');
    }
    return {patch: {'billingBenefits.feeWaivers': {
      ...prior, available: available + input.count,
      granted: Number(prior.granted || 0) + input.count,
      lastGrantedAtClient: timestamp,
      lastGrantedByUid: adminUid,
      lastGrantReason: input.reason,
    }}, message: `${input.count}회 면제 혜택 지급`};
  }
  if (input.action === 'approve_external' || input.action === 'approve_frip') {
    if (hasPriorCompletedMeeting(app)) throw new HttpsError('failed-precondition', '이미 만남을 완료한 회원에게 첫 만남 혜택을 지급할 수 없습니다.');
    if (ACTIVE_EXTERNAL.has(existing.status) || existing.usedMatchId || existing.reservedMatchId) {
      throw new HttpsError('already-exists', '이미 승인 또는 사용 중인 외부 플랫폼 혜택입니다.');
    }
    if (existing.refunded === true && input.orderId && existing.orderId === input.orderId) {
      throw new HttpsError('failed-precondition', '환불 처리된 주문은 다시 승인할 수 없습니다.');
    }
    if (app.currentProposal?.matchId && ACTIVE_MEMBER_MATCH.has(app.matchingStatus)) {
      throw new HttpsError('failed-precondition', '진행 중인 소개가 종료된 후 첫 만남 혜택을 승인해주세요.');
    }
    return {patch: {'billingBenefits.externalFirstMeeting': {
      status: 'approved', platform: input.action === 'approve_frip' ? 'frip' : input.platform,
      orderId: input.action === 'approve_frip' ? '' : input.orderId,
      paymentVerified: true, paidAmount: 5000,
      verifiedByUid: adminUid, verifiedAtClient: timestamp, refunded: false,
      usedMatchId: '', reservedMatchId: '',
      feeSource: 'external_paid', depositWaived: true,
    }}, message: input.action === 'approve_frip' ? '프립 첫 만남 혜택 적용' : '외부 결제 확인 및 첫 만남 혜택 승인'};
  }
  if (existing.status !== 'approved' || existing.usedMatchId || existing.reservedMatchId) {
    throw new HttpsError('failed-precondition', '미사용 승인 상태의 혜택만 해제할 수 있습니다.');
  }
  if (app.currentProposal?.matchId && ACTIVE_MEMBER_MATCH.has(app.matchingStatus)) {
    throw new HttpsError('failed-precondition', '진행 중인 소개가 있어 외부 혜택 해제는 보류해야 합니다.');
  }
  return {patch: {'billingBenefits.externalFirstMeeting': {
    ...existing, status: 'revoked', paymentVerified: false, refunded: true,
    revokedByUid: adminUid, revokedAtClient: timestamp,
  }}, message: '외부 결제 취소·환불에 따른 혜택 해제'};
}
async function manageBillingBenefit(request, db = admin.firestore(), authorizeAdmin = isAdminUid) {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', '관리자 인증이 필요합니다.');
  if (!await authorizeAdmin(request.auth.uid)) throw new HttpsError('permission-denied', '관리자만 혜택을 처리할 수 있습니다.');
  const input = assertActionRequest(request.data);
  const appRef = db.collection('twoweeksApplications').doc(input.applicationId);
  const opRef = db.collection('twoweeksBillingAdminOperations').doc(input.operationId);
  const timestamp = ISO();
  const signature = crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const externalIndexRef = input.action === 'approve_external' ?
    db.collection('twoweeksExternalPaidOrders').doc(orderKey(input.platform, input.orderId)) : null;
  return db.runTransaction(async (tx) => {
    const reads = [tx.get(opRef), tx.get(appRef)];
    if (externalIndexRef) reads.push(tx.get(externalIndexRef));
    const [opSnap, appSnap, indexSnap] = await Promise.all(reads);
    if (opSnap.exists) {
      const previous = opSnap.data() || {};
      if (previous.action !== input.action || previous.applicationId !== input.applicationId ||
          previous.signature !== signature || previous.adminUid !== request.auth.uid) throw new HttpsError('already-exists', '중복된 작업 식별자입니다.');
      return {ok:true, alreadyProcessed:true, message:previous.message};
    }
    if (!appSnap.exists) throw new HttpsError('not-found', '해당 회원을 찾을 수 없습니다.');
    if (indexSnap?.exists) throw new HttpsError('already-exists', '이미 처리된 외부 주문번호입니다. 주문을 확인해주세요.');
    const currentExternal = appSnap.data()?.billingBenefits?.externalFirstMeeting || {};
    const revokeRef = ['revoke_external','recall_external'].includes(input.action) && currentExternal.platform && currentExternal.orderId
      ? db.collection('twoweeksExternalPaidOrders').doc(orderKey(currentExternal.platform, currentExternal.orderId)) : null;
    const revokeSnap = revokeRef ? await tx.get(revokeRef) : null;
    if (revokeSnap?.exists && revokeSnap.data()?.applicationId !== input.applicationId) {
      throw new HttpsError('failed-precondition','외부 주문의 연결 회원이 다릅니다.');
    }
    const { patch, message } = buildActionPatch({app:appSnap.data(), input, adminUid:request.auth.uid, timestamp});
    tx.update(appRef, {...patch, 'billingBenefits.lastAdminActionAtClient':timestamp,
      'billingBenefits.lastAdminActionByUid':request.auth.uid,
      updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    tx.create(opRef, {action:input.action, applicationId:input.applicationId, adminUid:request.auth.uid,
      count:input.action === 'grant_fee_waivers' ? input.count : 0,
      memo:input.memo, reason:input.reason, platform:input.platform, orderId:input.orderId, signature,
      message, createdAtClient:timestamp, createdAt:admin.firestore.FieldValue.serverTimestamp()});
    if (revokeSnap?.exists) tx.update(revokeRef, {status:'revoked', revokedAtClient:timestamp, revokedByUid:request.auth.uid});
    if (externalIndexRef) tx.create(externalIndexRef, {applicationId:input.applicationId,
      platform:input.platform, orderId:input.orderId, status:'approved',
      approvedByUid:request.auth.uid, approvedAtClient:timestamp});
    return {ok:true, alreadyProcessed:false, message};
  });
}
const manageTwoWeeksBillingBenefit = onCall({region:'asia-northeast3',timeoutSeconds:60}, request=>manageBillingBenefit(request));
module.exports = {manageTwoWeeksBillingBenefit, manageBillingBenefit, assertActionRequest, buildActionPatch, orderKey};
