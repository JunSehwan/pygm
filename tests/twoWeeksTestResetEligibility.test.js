const assert = require("node:assert/strict");
const { classifyTestApplication, getPhone } = require("../functions/twoWeeksTestResetEligibility");
const sample = (phone, more = {}) => ({ basic: { phone, phoneVerified: true }, ...more });
for (let i = 1; i <= 4; i++) {
  const phone = `0100000000${i}`;
  assert.equal(getPhone(sample(`010-0000-000${i}`)), phone);
  assert.equal(classifyTestApplication(sample(phone, { testMode: true, phoneIdentityVerification: { provider: "TEST_OTP" } }), "registration").safe, true);
  assert.equal(classifyTestApplication(sample(phone), "matching").safe, false, "unmarked reserved number is NOT proof of QA");
  assert.equal(classifyTestApplication(sample(phone), "registration").safe, false, "legacy full deletion blocked");
  assert.equal(classifyTestApplication(sample(phone, { phoneIdentityVerification: { provider: "PORTONE" } }), "matching").safe, false, "real identity blocked");
  assert.equal(classifyTestApplication(sample(phone, { isDummy: true }), "matching").safe, false, "dummy blocked");
}
assert.equal(classifyTestApplication(sample("01012345678", { testMode: true }), "matching").safe, false);
assert.equal(classifyTestApplication(sample("01000000001",{deposit:{balance:30000}}),"matching").safe,false, "unverified legacy money protected");
assert.equal(classifyTestApplication({basic:{phone:"010-0000-0001",phoneVerified:false}},"matching").safe,false);
assert.equal(getPhone({basic:{phoneNormalized:"invalid",phone:"010-0000-0003"}}), "01000000003");
// Conflicting identity values cannot put a real application into the reset set.
assert.equal(classifyTestApplication({basic:{phoneNormalized:"01011112222",phone:"01000000001"},testMode:true},"matching").safe,false);
assert.equal(classifyTestApplication({basic:{phone:"01000000001"},phoneIdentityVerification:{phone:"01011112222",provider:"TEST_OTP"},testMode:true},"matching").safe,false);
assert.equal(classifyTestApplication({basic:{phone:"01000000001"},uid:"twqa_01000000001"},"matching").safe,true);
assert.equal(classifyTestApplication({basic:{phone:"01000000001",phoneVerified:true},testMode:false,uid:"real-user"},"matching").safe,false);
assert.equal(classifyTestApplication({basic:{phone:"01000000001"},testMode:true},"matching").safe,true);
// 2026-08 old QA data: testMode=true, firebase_auth, 30k manually confirmed,
// unverified phone and shared admin UID. Must be eligible for matching-only.
for (const n of [1,2,3]) {
  const row = {
    applicantAuthProvider: "firebase_auth",
    uid: "shared_admin_uid",
    testMode: true,
    basic: {phone: `010-0000-000${n}`, phoneNormalized: `0100000000${n}`, phoneVerified: false},
    deposit: {status: "confirmed", amount: 30000, balance: 30000, totalDeposited: 30000,
      history: [{type:"initial_deposit", amount:30000, method:"manual_bank_transfer"}]},
    matchingStatus: n === 3 ? "completed" : "not_started",
  };
  assert.equal(classifyTestApplication(row, "matching").safe, true, `old QA 000${n} matching reset`);
  assert.equal(classifyTestApplication(row, "registration").safe, false, `old QA 000${n} registration protects money`);
}

assert.equal(classifyTestApplication(sample("01000000002", { testMode:true, phoneIdentityVerification: { provider: "TEST_OTP" }, deposit:{balance:30000}}),"matching").safe,true, "authorized QA can reset matching while preserving balance");
assert.equal(classifyTestApplication(sample("01000000002", { testMode:true, phoneIdentityVerification: { provider: "TEST_OTP" }, deposit:{balance:30000}}),"registration").safe,false, "even authorized QA may not delete funded registration");
assert.equal(classifyTestApplication(sample("01000000002", { testMode:true, phoneIdentityVerification: { provider: "TEST_OTP" }, deposit:{totalDeducted:20000}}),"matching").safe,false, "no penalty ledger deletion");
console.log("Legacy QA reset eligibility tests: PASS");
