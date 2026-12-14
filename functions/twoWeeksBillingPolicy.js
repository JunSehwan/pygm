// Agreed standard: matching fee 5,000; deposits male 20,000 / female 10,000.
// Existing invoices and historical matches retain their original snapshots.
// Each match must receive an immutable policy snapshot before invoicing.
const POLICY_VERSION = 'twoweeks_billing_2026_11_v1';
const PRICES = Object.freeze({ male: { fee: 5000, deposit: 20000 }, female: { fee: 5000, deposit: 10000 } });
const HOUR_24_MS = 86400000;

function money(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}
function dateMs(value) {
  if (value && typeof value.toMillis === 'function') return value.toMillis();
  if (value && typeof value.seconds === 'number') return value.seconds * 1000;
  const result = Date.parse(value || '');
  return Number.isFinite(result) ? result : 0;
}
function normalizeGender(value) {
  return ['female', '여성', '여', 'f', 'woman'].includes(String(value || '').toLowerCase()) ? 'female'
    : ['male', '남성', '남', 'm', 'man'].includes(String(value || '').toLowerCase()) ? 'male' : '';
}
function isPolicyActiveForApplication(config = {}, application = {}) {
  if (application.billingEnrollment?.version === POLICY_VERSION || config.matchPolicyVersion === POLICY_VERSION) return true;
  // Unmarked historical records retain their explicit legacy activation boundary.
  if (config.enabled !== true || config.version !== POLICY_VERSION) return false;
  const effectiveAt = dateMs(config.effectiveAtClient);
  // Client-supplied dates can be forged. Billing eligibility must use a
  // Firestore server-issued timestamp, or fail closed for ambiguous records.
  const joinedAt = dateMs(application.createdAt || application.submittedAt);
  return effectiveAt > 0 && joinedAt >= effectiveAt && joinedAt > 0;
}
function billingConfigForMatch(config = {}, match = {}) {
  return {...config, matchPolicyVersion: match.billingPolicyVersion || ''};
}
function legacyPolicy(application = {}) {
  const deposit = application.deposit || {};
  const waived = deposit.policy === 'waived' || deposit.status === 'waived' || deposit.waived === true;
  const oldRequired = money(deposit.requiredBalance || deposit.amount || (normalizeGender(application?.basic?.gender) === 'male' ? 20000 : 0));
  return {
    version: 'legacy', fee: 0, deposit: waived ? 0 : oldRequired,
    waived, immutable: false, reason: 'existing_membership_protected',
  };
}
function isAdminDepositWaived(application = {}) {
  const deposit = application.deposit || {};
  return deposit.policySource === 'admin_waiver' && deposit.waived === true;
}
function getLegacyMeetingDeposit(application = {}) {
  return isAdminDepositWaived(application) || normalizeGender(application.basic?.gender) === 'female'
    ? 0
    : PRICES.male.deposit;
}
function resolveBillingPolicy({ application = {}, config = {}, frozenSnapshot = null } = {}) {
  if (frozenSnapshot && typeof frozenSnapshot === 'object' && frozenSnapshot.version === POLICY_VERSION) {
    return { ...frozenSnapshot, immutable: true };
  }
  const gender = normalizeGender(application?.basic?.gender);
  if (!gender || !isPolicyActiveForApplication(config, application)) return legacyPolicy(application);
  const waived = isAdminDepositWaived(application);
  return { version: POLICY_VERSION, gender, fee: PRICES[gender].fee, deposit: waived ? 0 : PRICES[gender].deposit,
    waived, immutable: false, reason: 'new_member_after_activation' };
}
function getAvailableDeposit(application = {}) {
  const deposit = application.deposit || {};
  const balance = money(deposit.balance);
  // Pending refunds must not be treated as spendable; conservative hold.
  const request = deposit.refundRequest || {};
  const pendingRefund = ['requested', 'pending', 'reviewing', 'approved', 'processing'].includes(request.status) ||
    deposit.status === 'refund_requested';
  const hold = pendingRefund ? money(request.amount || request.requestedAmount || balance) : 0;
  // Old/new flows may mirror the same hold in two fields. Hold the larger
  // amount, never double subtract and never trust only the first truthy value.
  const pending = Math.max(money(deposit.pendingDeductionAmount),money(deposit.reviewHoldAmount));
  return Math.max(0, balance - hold - pending);
}
function isApprovedExternalBenefit(application = {}) {
  const external = application?.billingBenefits?.externalFirstMeeting || {};
  return external.revokedForFuture !== true && external.status === 'approved' && external.verifiedByUid &&
    external.paymentVerified === true && external.usedMatchId !== undefined && !external.usedMatchId &&
    external.refunded !== true;
}
function resolveMeetingBillingPolicy(application, config) {
  const policy = resolveBillingPolicy({application, config});
  const external = application.billingBenefits?.externalFirstMeeting || {};
  const approved = isApprovedExternalBenefit(application);
  const reserved = external.status === 'reserved' && external.reservedMatchId &&
    external.paymentVerified === true && external.verifiedByUid && !external.usedMatchId && external.refunded !== true;
  if (policy.version !== 'legacy' || (!approved && !reserved)) return policy;
  return {...policy, version: POLICY_VERSION, fee: PRICES.male.fee, deposit: 0, waived: true,
    gender: normalizeGender(application.basic?.gender), reason: 'external_first_meeting'};
}
function computeMeetingInvoice({ application = {}, policy, matchId = '', reservedFeeMatchId = '' } = {}) {
  const selected = policy || legacyPolicy(application);
  const benefits = application.billingBenefits || {};
  const externalBenefit = benefits.externalFirstMeeting || {};
  const externalReservedFor = String(externalBenefit.reservedMatchId || '');
  if (selected.version !== 'legacy' && externalReservedFor && externalReservedFor !== matchId) {
    throw new Error('EXTERNAL_BENEFIT_RESERVED_FOR_ANOTHER_MATCH');
  }
  const external = selected.version !== 'legacy' &&
    (isApprovedExternalBenefit(application) ||
      (externalBenefit.status === 'reserved' && externalReservedFor === matchId &&
      externalBenefit.paymentVerified === true && Boolean(externalBenefit.verifiedByUid) &&
      !externalBenefit.usedMatchId && externalBenefit.refunded !== true));
  const feeWaivers = benefits.feeWaivers || {};
  const feeWaiverCount = Math.max(0, Math.floor(Number(feeWaivers.available || 0)));
  const refund=benefits.feeRefundRequest || {};
  const refundHold=['requested','processing'].includes(refund.status) ? money(refund.amount) : 0;
  const unusedFee = Math.max(0,money(benefits.unusedFeeBalance)-refundHold);
  const reservedFor = String(benefits.reservedFeeMatchId || '');
  const requestedMatchId = String(matchId || reservedFeeMatchId || '');
  if (selected.version !== 'legacy' && reservedFor && reservedFor !== requestedMatchId) {
    // Charging again when a previous matching fee is reserved would create
    // competing claims on the same credit. Resolve the original match first.
    throw new Error('FEE_BENEFIT_RESERVED_FOR_ANOTHER_MATCH');
  }
  const canUseWaiver = feeWaiverCount > 0;
  const canUseCredit = unusedFee >= money(selected.fee);
  const feeSource = external ? 'external_paid' : canUseCredit ? 'prior_paid' : canUseWaiver ? 'admin_waiver' : 'new_payment';
  const feeDue = feeSource === 'new_payment' ? money(selected.fee) : 0;
  const depositRequired = external ? 0 : money(selected.deposit);
  const availableDeposit = getAvailableDeposit(application);
  const depositDue = Math.max(0, depositRequired - availableDeposit);
  return { policyVersion: selected.version, fee: money(selected.fee), feeDue, feeSource,
    depositRequired, depositAvailable: availableDeposit, depositDue,
    totalDue: feeDue + depositDue, externalFirstMeeting: external };
}
function cancellationAssessment({ meetingStartMs = 0, cancelledAtMs = 0, confirmed = false,
  responsibility = 'unreviewed', noShow = false, depositRequired = 0, depositWaived = false } = {}) {
  const rate = noShow ? 1 : !confirmed || !meetingStartMs || !cancelledAtMs || cancelledAtMs >= meetingStartMs ? 0
    : meetingStartMs - cancelledAtMs >= HOUR_24_MS ? 0 : 0.5;
  // No automated financial debit. Both parties' consent and responsibility
  // require manual review before applying any deduction.
  const potential = depositWaived ? 0 : Math.round(money(depositRequired) * rate);
  return { rate, potentialDeduction: potential, approvedDeduction: 0, status: 'admin_review',
    responsibility, depositWaived, reason: noShow ? 'no_show' : rate ? 'within_24h' : 'free_cancellation' };
}
module.exports = { POLICY_VERSION, PRICES, HOUR_24_MS, money, dateMs, isPolicyActiveForApplication,
  billingConfigForMatch, resolveBillingPolicy, resolveMeetingBillingPolicy, legacyPolicy, isAdminDepositWaived, getLegacyMeetingDeposit, getAvailableDeposit, isApprovedExternalBenefit,
  computeMeetingInvoice, cancellationAssessment };
