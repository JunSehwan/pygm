// New standard pricing for landing disclosure only. Actual billing is server-controlled by policy version and effective date.
export const MATCHING_FEE = 5000;
export const DEPOSIT_MALE = 20000;
export const DEPOSIT_FEMALE = 10000;
export const FRIP_FEE = 5000;
export const REFUND_DAYS = null; // 확인 필요: existing ledger policy currently maintains balance after meeting.
export const COMPARISON_MATCHING_FEE_RANGE = [39000, 49000];
export const COMPARISON_MEAL_FEE_RANGE = [50000, 60000];
export const CAFE_DRINK_ESTIMATE = 5000;
export const WON = (value) => `${Number(value).toLocaleString('ko-KR')}원`;
export const FUTURE_ESTIMATED_COST = CAFE_DRINK_ESTIMATE + MATCHING_FEE;
