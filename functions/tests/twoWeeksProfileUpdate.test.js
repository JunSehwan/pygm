const test = require("node:test");
const assert = require("node:assert/strict");
const { __test } = require("../twoWeeksProfileUpdate");

test("제안·상호수락·일정확정·피드백 대기 매칭은 활성 상태다", () => {
  assert.equal(__test.matchIsActive({ status: "proposed" }), true);
  assert.equal(__test.matchIsActive({ status: "mutualAccepted", scheduleStatus: "waiting_counterpart" }), true);
  assert.equal(__test.matchIsActive({ status: "confirmed", scheduleStatus: "confirmed" }), true);
  assert.equal(__test.matchIsActive({ status: "completed", feedbackStatus: "waiting" }), true);
});

test("거절·만료·취소와 피드백 완료 매칭은 수정 잠금 대상이 아니다", () => {
  assert.equal(__test.matchIsActive({ status: "declined" }), false);
  assert.equal(__test.matchIsActive({ status: "proposed", proposalStatus: "proposal_expired" }), false);
  assert.equal(__test.matchIsActive({ status: "cancelled" }), false);
  assert.equal(__test.matchIsActive({ status: "completed", feedbackStatus: "completed" }), false);
});

test("선택 응답 누락은 빈 값으로 보존하고 잘못된 값은 여전히 거부한다", () => {
  const allowed = new Set(["non_smoker_only", "no_matter"]);
  assert.equal(__test.optionalEnum("", allowed, "선호"), "");
  assert.equal(__test.optionalEnum(undefined, allowed, "선호"), "");
  assert.equal(__test.optionalEnum("no_matter", allowed, "선호"), "no_matter");
  assert.equal(__test.optionalEnum("non_smoker_only", allowed, "선호"), "non_smoker_only");
  assert.throws(() => __test.optionalEnum("made_up", allowed, "선호"), /다시 선택/);
});
