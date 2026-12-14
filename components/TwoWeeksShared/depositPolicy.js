export const TWOWEEKS_DEPOSIT_AMOUNT = 20000;
export const TWOWEEKS_DEPOSIT_PRESET_AMOUNTS = [0, 10000, 20000];
export const TWOWEEKS_DEPOSIT_BANK = {
  bankName: "신한은행",
  accountNumber: "110-650-812563",
  accountHolder: "전세환",
};

// User-facing cancellation amounts are fixed caps, not percentages of the original deposit.
// Existing 30,000-won ledger balances are retained; new male standard is 20,000 won.
export const TWOWEEKS_DEPOSIT_DEDUCTION_POLICY = {
  afterMutualAcceptBeforeScheduleConfirmed: { amount: 0, label: "최종 일정·장소 확정 전 취소" },
  afterScheduleConfirmedUntilDayBefore: { amount: 0, label: "만남 시작 24시간 전까지 취소·일정 변경" },
  sameDayCancel: { amount: 10000, label: "만남 시작 24시간 이내 일방 취소" },
  noShow: { amount: 20000, label: "관리자 확인 후 무단 노쇼" },
};

export function normalizeDepositAmount(value, fallback = TWOWEEKS_DEPOSIT_AMOUNT) {
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric >= 0) return Math.round(numeric);

  const safeFallback = Number(fallback);
  return Number.isFinite(safeFallback) && safeFallback > 0
    ? Math.round(safeFallback)
    : TWOWEEKS_DEPOSIT_AMOUNT;
}

export function isDepositWaived(deposit = {}) {
  return deposit?.policy === "waived" || deposit?.status === "waived" || deposit?.waived === true;
}

export function getDepositRequiredBalance(deposit = {}) {
  if (isDepositWaived(deposit)) return 0;
  const explicit = Number(deposit?.requiredBalance);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;

  const amount = Number(deposit?.amount);
  if (Number.isFinite(amount) && amount > 0) return amount;

  return TWOWEEKS_DEPOSIT_AMOUNT;
}

export function getDepositDeductionPolicy(depositOrAmount = {}) {
  const requiredBalance = typeof depositOrAmount === "number"
    ? normalizeDepositAmount(depositOrAmount, 0)
    : getDepositRequiredBalance(depositOrAmount);

  return Object.fromEntries(
    Object.entries(TWOWEEKS_DEPOSIT_DEDUCTION_POLICY).map(([key, policy]) => [
      key,
      {
        ...policy,
        amount: key === "sameDayCancel" && requiredBalance === 10000 ? 5000
          : Math.min(requiredBalance, Math.max(0, Number(policy.amount || 0))),
      },
    ])
  );
}

export function getDepositPolicySnapshot(depositOrAmount = {}) {
  const requiredBalance = typeof depositOrAmount === "number"
    ? normalizeDepositAmount(depositOrAmount, 0)
    : getDepositRequiredBalance(depositOrAmount);
  const policy = getDepositDeductionPolicy(requiredBalance);

  return {
    amount: requiredBalance,
    cancellationAfterMutualAcceptBeforeScheduleConfirmedDeduction:
      policy.afterMutualAcceptBeforeScheduleConfirmed.amount,
    cancellationAfterScheduleConfirmedUntilDayBeforeDeduction:
      policy.afterScheduleConfirmedUntilDayBefore.amount,
    cancellationWithin24HoursDeduction: policy.sameDayCancel.amount,
    sameDayCancellationDeduction: policy.sameDayCancel.amount,
    noShowDeduction: policy.noShow.amount,
    topUpRequiredBeforeNextMatching: requiredBalance > 0,
    matchingFailedCarryOverDefault: true,
    matchingFailedRefundOnRequest: true,
    normalParticipationRefundOrCarryOver: true,
  };
}

export function getDepositBalance(deposit = {}) {
  const explicit = Number(deposit?.balance);
  if (Number.isFinite(explicit) && explicit >= 0) return explicit;

  const required = getDepositRequiredBalance(deposit);
  const topUpRequired = Number(deposit?.topUpRequiredAmount);
  if (Number.isFinite(topUpRequired) && topUpRequired > 0) {
    return Math.max(0, required - topUpRequired);
  }

  if (deposit?.status === "confirmed") return required;
  return 0;
}

export function getDepositTopUpRequiredAmount(deposit = {}) {
  if (isDepositWaived(deposit)) return 0;
  if (["refund_requested", "refunded"].includes(String(deposit?.status || ""))) return 0;

  const required = getDepositRequiredBalance(deposit);
  const balance = getDepositBalance(deposit);
  return Math.max(0, required - balance);
}

export function isDepositParticipationEligible(deposit = {}) {
  if (isDepositWaived(deposit)) return true;
  if (deposit?.status !== "confirmed") return false;
  return getDepositTopUpRequiredAmount(deposit) === 0;
}

export function getDepositHistory(deposit = {}) {
  return Array.isArray(deposit?.history) ? deposit.history : [];
}

export function formatWon(value = 0) {
  const number = Number(value || 0);
  return `${(Number.isFinite(number) ? number : 0).toLocaleString()}원`;
}
