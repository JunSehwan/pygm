const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildInitialDeposit,
  shouldWaiveInitialDeposit,
} = require("../twoWeeksInitialDepositPolicy");

test("신규 여성은 회차와 무관하게 보증금 1만원으로 생성한다", () => {
  assert.equal(shouldWaiveInitialDeposit({ gender: "female", roundId: "twoweeks_beta_1" }), false);
  const deposit = buildInitialDeposit({ gender: "female", roundId: "twoweeks_beta_1" });
  assert.equal(deposit.policy, "required");
  assert.equal(deposit.status, "pending");
  assert.equal(deposit.participationEligible, false);
  assert.equal(deposit.requiredBalance, 10000);
});

test("신규 남성은 2만원을 일정 조율 전 요청한다", () => {
  const deposit = buildInitialDeposit({ gender: "male", roundId: "twoweeks_beta_1" });
  assert.equal(deposit.policy, "required");
  assert.equal(deposit.status, "pending");
  assert.equal(deposit.requiredBalance, 20000);
  assert.equal(deposit.participationEligible, false);
});

test("다음 회차 여성도 표준 보증금 1만원이다", () => {
  const deposit = buildInitialDeposit({ gender: "female", roundId: "future_round" });
  assert.equal(deposit.policy, "required");
});
