// Read-only billing review for administrators.
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const {isAdminUid} = require('./twoWeeksCallerAuth');
const {POLICY_VERSION, PRICES, resolveMeetingBillingPolicy, isPolicyActiveForApplication,
  isAdminDepositWaived, getLegacyMeetingDeposit, computeMeetingInvoice, billingConfigForMatch} = require('./twoWeeksBillingPolicy');
const {getBalance} = require('./twoWeeksDepositPolicy');

if (!admin.apps.length) admin.initializeApp();

const validApplicationId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{10,120}$/.test(value);
function simulateMemberQuote(application = {}, matchId = '') {
  const gender = String(application?.basic?.gender || '').trim().toLowerCase();
  const selected = gender === 'male' ? 'male' : gender === 'female' ? 'female' : '';
  if (!selected) throw new HttpsError('failed-precondition', '회원의 성별을 확인해야 금액을 검토할 수 있습니다.');
  const futurePolicy = {version: POLICY_VERSION, fee: PRICES[selected].fee,
    deposit: isAdminDepositWaived(application) ? 0 : PRICES[selected].deposit, gender: selected};
  return computeMeetingInvoice({application, policy:futurePolicy, matchId});
}
async function previewMeetingBilling(request, db = admin.firestore(), authorize = isAdminUid) {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', '관리자 인증이 필요합니다.');
  if (!await authorize(request.auth.uid)) throw new HttpsError('permission-denied', '관리자만 금액을 조회할 수 있습니다.');
  const applicationId = request.data?.applicationId;
  if (!validApplicationId(applicationId)) throw new HttpsError('invalid-argument', '신청서 ID를 확인해주세요.');
  const applicationSnap = await db.collection('twoweeksApplications').doc(applicationId).get();
  if (!applicationSnap.exists) throw new HttpsError('not-found', '해당 신청서를 찾지 못했습니다.');
  const application = applicationSnap.data() || {};
  const matchId = String(application.currentProposal?.matchId || '');
  const [configSnap, matchSnap] = await Promise.all([
    db.collection('twoweeksSettings').doc('billingPolicy').get(),
    matchId ? db.collection('twoweeksMatches').doc(matchId).get() : null,
  ]);
  const savedConfig = configSnap.exists ? configSnap.data() || {} : {};
  const match = matchSnap?.exists ? matchSnap.data() : null;
  const config = billingConfigForMatch(savedConfig,match || {billingPolicyVersion:POLICY_VERSION});
  const gate = match?.paymentGate?.members?.[applicationId];
  const activeInvoice = gate && ['mutualAccepted', 'confirmed'].includes(match.status)
    ? {totalDue: gate.amountDue, feeDue: gate.feeDue || 0, depositDue: gate.depositDue || 0, status: gate.status}
    : null;
  let current = null;
  let simulation = null;
  let warning = '';
  try {
    const policy = resolveMeetingBillingPolicy(application, config);
    if (policy.version === 'legacy') {
      const depositDue = Math.max(0, getLegacyMeetingDeposit(application) - getBalance(application.deposit || {}));
      current = {feeDue: 0, depositDue, totalDue: depositDue};
    } else {
      current = computeMeetingInvoice({application, policy, matchId});
    }
    simulation = simulateMemberQuote(application, matchId);
  } catch (error) {
    warning = ['EXTERNAL_BENEFIT_RESERVED_FOR_ANOTHER_MATCH', 'FEE_BENEFIT_RESERVED_FOR_ANOTHER_MATCH'].includes(error.message)
      ? '다른 만남에 예약된 혜택이 있어 확인이 필요합니다.' : '추가 검토가 필요한 상태입니다.';
  }
  return {ok: true, applicationId, billingEnabled: isPolicyActiveForApplication(config, application),
    activeInvoice, current, simulation, warning};
}
const previewTwoWeeksMeetingBilling = onCall({region:'asia-northeast3',timeoutSeconds:30},request=>previewMeetingBilling(request));
module.exports={previewTwoWeeksMeetingBilling,previewMeetingBilling,simulateMemberQuote,validApplicationId};
