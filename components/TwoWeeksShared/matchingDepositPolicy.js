import {isDepositParticipationEligible} from "./depositPolicy";
// Registration is free of deposit. Missing a FIRST payment is not a sanction.
// Do not release a member with a top-up debt from cancellation or no-show.
export function isMatchingDepositEligible(deposit = {}, application = {}) {
  // New paid-policy members pay the shortage AFTER the next mutual acceptance.
  if (application?.billingBenefits?.lastPaidPolicyVersion === "twoweeks_billing_2026_11_v1" &&
      !["refund_requested", "refunded"].includes(deposit?.status) &&
      !["requested", "pending", "processing", "approved"].includes(deposit?.refundRequest?.status) &&
      !Number(deposit?.reviewHoldAmount || 0)) return true;
  if (isDepositParticipationEligible(deposit)) return true;
  const status = String(deposit.status || "pending");
  // A previous deduction is collected only after the NEXT mutual acceptance,
  // not while the user is browsing/being matched. Sanctions remain separate.
  if (status === "topup_required" && Number(deposit.topUpRequiredAmount || 0) > 0 &&
      !["refund_requested", "refunded"].includes(status)) return true;
  return ["pending", "unrequested", "not_requested"].includes(status) &&
    ["later", "not_requested", ""].includes(String(deposit.requestStage || "")) &&
    !deposit.noShowResolution && Number(deposit.totalDeducted || 0) === 0;
}
