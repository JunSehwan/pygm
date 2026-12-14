// Shared, server-only helpers for immutable, match-scoped billing.
// They never activate billing themselves. Client input never determines price.
const {POLICY_VERSION, resolveMeetingBillingPolicy, getLegacyMeetingDeposit, computeMeetingInvoice, money} = require('./twoWeeksBillingPolicy');
const {getBalance} = require('./twoWeeksDepositPolicy');

const isPaidMember = (snapshot = {}) => snapshot.policyVersion === POLICY_VERSION;

function hasPriorCompletedMeeting(application) {
  const lastMatchId = application.lastCompletedMatchId;
  const {lastConsumedFeeMatchId, lastReleasedUnmetMatchId} = application.billingBenefits || {};
  if (lastConsumedFeeMatchId) return true;
  return Boolean(lastMatchId && lastMatchId !== application.lastReviewedNoShowMatchId &&
    lastMatchId !== lastReleasedUnmetMatchId);
}

function prepareMemberBilling(application, config, matchId) {
  const policy = resolveMeetingBillingPolicy(application, config);
  const legacyDeposit = getLegacyMeetingDeposit(application);
  if (policy.version === 'legacy') return {
    policy, quote: null,
    snapshot: {policyVersion:'legacy',gender:String(application.basic?.gender || ''),
      depositRequired:legacyDeposit,depositWaived:legacyDeposit === 0,fee:0},
  };
  if (application.withdrawal?.status === 'completed' || application.status !== 'approved') {
    throw new Error('BILLING_APPLICATION_NOT_ELIGIBLE');
  }
  // A pending manual refund must settle before reserving another paid meeting.
  // Otherwise a new invoice could bill again against funds under review.
  const feeRefundStatus=application.billingBenefits?.feeRefundRequest?.status;
  if (['requested','processing'].includes(feeRefundStatus)) {
    throw new Error('PENDING_FEE_REFUND_REVIEW');
  }
  if (['requested','pending','reviewing','approved','processing'].includes(application.deposit?.refundRequest?.status) ||
      application.deposit?.status === 'refund_requested') {
    throw new Error('PENDING_DEPOSIT_REFUND_REVIEW');
  }
  if (hasPriorCompletedMeeting(application) && application.billingBenefits?.externalFirstMeeting?.status === 'approved') {
    // Never silently grant a first-meeting benefit after a prior completed meeting.
    throw new Error('EXTERNAL_FIRST_MEETING_REVIEW_REQUIRED');
  }
  const quote = computeMeetingInvoice({application,policy,matchId});
  return {policy,quote,snapshot:{policyVersion:POLICY_VERSION,gender:policy.gender,
    depositRequired:quote.depositRequired,depositWaived:quote.depositRequired === 0,
    fee:quote.fee,feeSource:quote.feeSource,feeDue:quote.feeDue,depositDue:quote.depositDue,
    ...(policy.reason === 'external_first_meeting' ? {externalOnly: true} : {})}};
}
function prepareBillingPair(male, female, config, matchId) {
  const people = [male, female];
  const prepared = people.map(a=>prepareMemberBilling(a,config,matchId));
  if (!prepared.some(p=>p.quote)) return null;
  return {version:POLICY_VERSION, createdBy:'respondTwoWeeksProposal',
    members:Object.fromEntries(people.map((a,i)=>[a.id,prepared[i].snapshot])),
    prepared};
}
function reservationFields(application, quote, matchId) {
  if (!quote || !matchId) return {};
  const external = application.billingBenefits?.externalFirstMeeting || {};
  const fields = {
    'billingBenefits.reservedFeeMatchId':matchId,
    'billingBenefits.reservedFeeSource':quote.feeSource,
  };
  if (quote.feeSource === 'external_paid') {
    fields['billingBenefits.externalFirstMeeting'] = {...external,status:'reserved',reservedMatchId:matchId};
  }
  return fields;
}
function releaseReservationFields(application, matchId, field) {
  const benefits=application.billingBenefits || {};
  const result={};
  if (benefits.reservedFeeMatchId === matchId) {
    result['billingBenefits.reservedFeeMatchId']=field.delete();
    result['billingBenefits.reservedFeeSource']=field.delete();
  }
  if (application.lastCompletedMatchId === matchId) {
    result['billingBenefits.lastReleasedUnmetMatchId']=matchId;
  }
  const ext=benefits.externalFirstMeeting || {};
  if (ext.reservedMatchId === matchId && ext.status === 'reserved' && !ext.usedMatchId) {
    result['billingBenefits.externalFirstMeeting']={...ext,status:ext.revokedForFuture?'revoked':'approved',reservedMatchId:'',...(ext.revokedForFuture?{paymentVerified:false,refunded:true}:{})};
  }
  return result;
}
function finalizeMeetingFee(application, matchId, snapshot, field, now) {
  if (!isPaidMember(snapshot)) return {};
  const b=application.billingBenefits || {};
  if (b.lastConsumedFeeMatchId === matchId) return {};
  if (b.reservedFeeMatchId !== matchId || b.reservedFeeSource !== snapshot.feeSource) {
    throw new Error('FEE_RESERVATION_MISMATCH');
  }
  const source=snapshot.feeSource;
  const rows=Array.isArray(b.feeHistory)?b.feeHistory:[];
  const id=`fee_used_${matchId}_${application.id}`;
  if (rows.some(row=>row.id===id)) throw new Error('FEE_ALREADY_CONSUMED');
  const result={
    'billingBenefits.lastConsumedFeeMatchId':matchId,
    'billingBenefits.lastPaidPolicyVersion':POLICY_VERSION,
    'billingBenefits.reservedFeeMatchId':field.delete(),
    'billingBenefits.reservedFeeSource':field.delete(),
    'billingBenefits.feeHistory':[...rows,{id,type:'consumed',matchId,amount:money(snapshot.fee),source,atClient:now}],
  };
  if (source==='external_paid') {
    const ext=b.externalFirstMeeting || {};
    if (ext.reservedMatchId !== matchId || ext.status!=='reserved' || ext.usedMatchId) throw new Error('EXTERNAL_FEE_RESERVATION_MISMATCH');
    result['billingBenefits.externalFirstMeeting']={...ext,status:'used',usedMatchId:matchId,reservedMatchId:'',usedAtClient:now};
  } else if (source==='admin_waiver') {
    const waivers=b.feeWaivers || {};
    if (!Number.isSafeInteger(Number(waivers.available)) || Number(waivers.available)<1) throw new Error('FEE_WAIVER_NOT_AVAILABLE');
    result['billingBenefits.feeWaivers']={...waivers,available:Number(waivers.available)-1,used:Number(waivers.used || 0)+1};
  } else if (source==='prior_paid' || source==='new_payment') {
    const credit=Number(b.unusedFeeBalance || 0);
    if (!Number.isSafeInteger(credit) || credit < snapshot.fee) throw new Error('PAID_FEE_CREDIT_MISSING');
    result['billingBenefits.unusedFeeBalance']=credit-snapshot.fee;
  } else throw new Error('UNKNOWN_FEE_SOURCE');
  return result;
}
function paymentApprovalFields(application, member, matchId, adminUid, timestamp) {
  if (!isPaidMember(member)) return {};
  if (!Number.isSafeInteger(member.feeDue) || !Number.isSafeInteger(member.depositDue)) throw new Error('INVALID_MEMBER_INVOICE');
  const depositDue=member.depositDue, feeDue=member.feeDue;
  if (depositDue > 0 && (!Number.isSafeInteger(member.depositRequired) || member.depositRequired < depositDue || member.depositRequired > 20000)) {
    throw new Error('INVALID_MEMBER_DEPOSIT_TARGET');
  }
  const before=getBalance(application.deposit || {});
  const after=before+depositDue;
  const benefits=application.billingBenefits || {};
  const credit=Number(benefits.unusedFeeBalance || 0);
  if (!Number.isSafeInteger(credit) || credit<0) throw new Error('INVALID_FEE_BALANCE');
  const fields={};
  if (depositDue) {
    const history=Array.isArray(application.deposit?.history)?application.deposit.history:[];
    const id=`meeting_deposit_${matchId}_${application.id}`;
    if (history.some(row=>row.id===id)) throw new Error('DUPLICATE_DEPOSIT_PAYMENT');
    fields['deposit.status']='confirmed';
    fields['deposit.policy']='required';
    fields['deposit.waived']=false;
    fields['deposit.requiredBalance']=member.depositRequired;
    fields['deposit.amount']=member.depositRequired;
    fields['deposit.balance']=after;
    fields['deposit.topUpRequiredAmount']=Math.max(0,member.depositRequired-after);
    fields['deposit.participationEligible']=after>=member.depositRequired;
    fields['deposit.totalDeposited']=Number(application.deposit?.totalDeposited||0)+depositDue;
    fields['deposit.history']=[...history,{id,type:before?'top_up':'initial_deposit',matchId,amount:depositDue,
      balanceAfter:after,adminUid,reason:'meeting_after_mutual_accept',createdAtClient:timestamp}];
  }
  if (feeDue) {
    const history=Array.isArray(benefits.feeHistory)?benefits.feeHistory:[];
    const id=`meeting_fee_${matchId}_${application.id}`;
    if (history.some(row=>row.id===id)) throw new Error('DUPLICATE_MEETING_FEE_PAYMENT');
    fields['billingBenefits.unusedFeeBalance']=credit+feeDue;
    fields['billingBenefits.feeHistory']=[...history,{id,type:'bank_payment',matchId,amount:feeDue,
      adminUid,createdAtClient:timestamp}];
  }
  return fields;
}
module.exports={isPaidMember,hasPriorCompletedMeeting,prepareMemberBilling,prepareBillingPair,reservationFields,
  releaseReservationFields,finalizeMeetingFee,paymentApprovalFields};
