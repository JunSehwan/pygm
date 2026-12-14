// Pure QA-only eligibility helper shared with regression tests.
const { isReservedTwoWeeksTestPhone, normalizeTwoWeeksPhone } = require("./twoWeeksTestAuth");
function getPhone(row = {}) {
  const possibilities = [row.basic?.phoneNormalized, row.basic?.phone, row.phoneIdentityVerification?.phone]
    .map(normalizeTwoWeeksPhone).filter(Boolean);
  return possibilities.find(isReservedTwoWeeksTestPhone) || possibilities[0] || "";
}
// Dedicated 010-0000-0001..0004 are not real Korean subscriber numbers.
// A reset is destructive to active matching state. Require an explicit QA
// identity marker for BOTH matching-only and registration resets. A reserved
// phone number plus a generic "phoneVerified" flag is not proof of QA status.
// Legacy applications already tagged testMode=true remain eligible.
function classifyTestApplication(row = {}, mode = "matching") {
  const phone = getPhone(row);
  if (!isReservedTwoWeeksTestPhone(phone)) return { safe: false, reason: "예약 테스트번호가 아님" };
  // An ordinary identity must not be reset when just one stale/secondary phone
  // field happens to contain a reserved QA number.
  const knownPhones = [row.basic?.phoneNormalized, row.basic?.phone, row.phoneIdentityVerification?.phone]
    .map(normalizeTwoWeeksPhone).filter((number) => /^01\d{9}$/.test(number));
  if (knownPhones.some((number) => number !== phone)) {
    return { safe: false, reason: "신청서의 전화번호·인증 전화번호가 서로 일치하지 않음" };
  }
  if (row.isDummy === true || row.source === "twoweeks_admin_dummy") return { safe: false, reason: "관리자 더미 데이터" };
  const provider = String(row.phoneIdentityVerification?.provider || "").toUpperCase();
  if (["PORTONE", "PASS", "KCP", "NICE", "DANAL"].includes(provider)) {
    return { safe: false, reason: "실제 본인인증 기록이 있어 자동 초기화 불가" };
  }
  const marked = row.testMode === true || provider === "TEST_OTP" ||
    String(row.uid || "") === `twqa_${phone}` ||
    String(row.applicantAuthProvider || "").toLowerCase().includes("test");
  if (!marked) {
    return { safe: false, reason: "QA 계정 표시 없음 · 초기화 차단" };
  }
  const deposit = row.deposit || {};
  const hasMoney = [deposit.balance, deposit.totalDeposited, deposit.totalDeducted, deposit.refundAmount, deposit.totalRefunded]
    .some((amount) => Number(amount || 0) !== 0);
  const refundOrDeduction = [deposit.totalDeducted, deposit.refundAmount, deposit.totalRefunded]
    .some((amount) => Number(amount || 0) !== 0);
  if (deposit.refundRequest?.status || row.withdrawal?.status || row.status === "withdrawn" || refundOrDeduction) {
    return { safe: false, reason: "환급·탈퇴·차감 기록 존재 · 초기화 차단" };
  }
  // In matching-only mode a positively marked, reserved QA account may reset
  // its matches even with an old manually confirmed deposit. We NEVER alter
  // the balance/history; registration deletion remains blocked for any money.
  if (hasMoney && mode !== "matching") {
    return { safe: false, reason: "예치금 기록이 있어 가입정보 삭제 또는 미확인 계정 초기화 차단" };
  }
  return { safe: true, legacy: false, phone };
}
// A specific verified owner account may be CONNECTED to historical QA
// matches. It is not, and must never become, a test identity or deletion target.
// This check runs only on the privileged server and is tied to the current
// administrator UID. Phone never ships in the public admin JS bundle.
function isProtectedOwnerApplication(row = {}, adminUid = "") {
  const phone = getPhone(row);
  return Boolean(adminUid) && String(row.uid || "") === String(adminUid) &&
    phone === "01075781252" && row.testMode === false &&
    row.basic?.phoneVerified === true &&
    row.phoneIdentityVerification?.verified === true &&
    String(row.phoneIdentityVerification?.provider || "").toUpperCase() === "PORTONE";
}
function isArchivedOwnerMatch(match = {}) {
  return ["completed", "cancelled", "canceled", "declined", "expired"].includes(String(match.status || "").toLowerCase());
}
function isSafeTestApplication(row = {}, mode = "matching") {
  return classifyTestApplication(row, mode).safe;
}

module.exports = { getPhone, classifyTestApplication, isSafeTestApplication, isProtectedOwnerApplication, isArchivedOwnerMatch };
