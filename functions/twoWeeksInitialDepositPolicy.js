const { PRICES } = require("./twoWeeksBillingPolicy");

const FEMALE_FIRST_COHORT_ROUND_ID = "twoweeks_beta_1";
const FEMALE_FIRST_COHORT_POLICY_SOURCE = "female_default_2026";

function normalizeGender(value = "") {
  const clean = String(value || "").trim().toLowerCase();
  if (["female", "f", "woman", "여", "여성"].includes(clean)) return "female";
  if (["male", "m", "man", "남", "남성"].includes(clean)) return "male";
  return clean;
}

function shouldWaiveInitialDeposit() {
  return false; // No gender-wide waiver; only server-approved benefits may waive a meeting.
}

function buildInitialDeposit({ gender = "", incoming = {} } = {}) {
  const amount = PRICES[normalizeGender(gender)]?.deposit || PRICES.male.deposit;
  return {
    ...incoming,
    policy: "required",
    policySource: "standard_20261125",
    amount: amount,
    currency: "KRW",
    status: "pending",
    waived: false,
    balance: 0,
    requiredBalance: amount,
    topUpRequiredAmount: amount,
    totalDeposited: 0,
    totalDeducted: 0,
    participationEligible: false,
    history: [],
    policySnapshot: {
      amount, cancellationAfterMutualAcceptBeforeScheduleConfirmedDeduction:0,
      cancellationAfterScheduleConfirmedUntilDayBeforeDeduction:0,
      cancellationWithin24HoursDeduction:amount / 2, sameDayCancellationDeduction:amount / 2,
      noShowDeduction:amount, topUpRequiredBeforeNextMatching:true,
      matchingFailedCarryOverDefault:true,matchingFailedRefundOnRequest:true,normalParticipationRefundOrCarryOver:true,
    },
  };
}

module.exports = {
  FEMALE_FIRST_COHORT_POLICY_SOURCE,
  FEMALE_FIRST_COHORT_ROUND_ID,
  buildInitialDeposit,
  normalizeGender,
  shouldWaiveInitialDeposit,
};
