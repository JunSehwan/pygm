const TWO_WEEKS_TEST_PHONES = new Set([
  "01000000001",
  "01000000002",
  "01000000003",
  "01000000004",
  "01000000005",
  "01000000006",
  "01000000007",
  "01000000008",
  "01000000009",
]);

function normalizeTwoWeeksPhone(value = "") {
  let digits = String(value || "").replace(/[^0-9]/g, "");

  if (digits.startsWith("8210") && digits.length >= 12) {
    digits = `0${digits.slice(2)}`;
  }

  if (digits.startsWith("82010") && digits.length >= 13) {
    digits = digits.slice(2);
  }

  if (digits.startsWith("82") && digits.length >= 11 && !digits.startsWith("820")) {
    digits = `0${digits.slice(2)}`;
  }

  return digits;
}

function isReservedTwoWeeksTestPhone(value = "") {
  return TWO_WEEKS_TEST_PHONES.has(normalizeTwoWeeksPhone(value));
}

// Firebase signed custom-token claims are issued only after an authenticated
// admin authorizes this exact QA number. An arbitrary anonymous user cannot
// impersonate these accounts by merely knowing the number.
function isAuthorizedTwoWeeksQaIdentity(requestAuth, phone = "") {
  const normalized = normalizeTwoWeeksPhone(phone);
  return isReservedTwoWeeksTestPhone(normalized) &&
    requestAuth?.token?.twoweeksQa === true &&
    requestAuth?.token?.twoweeksQaPhone === normalized &&
    requestAuth?.uid === `twqa_${normalized}`;
}

// Matching is invoked by an administrator. Legacy QA applications may predate
// the isolated twqa_ UID, but still require a reserved number and a test marker.
function isTwoWeeksMatchingTestApplication(application = {}) {
  const identity = application.phoneIdentityVerification || {};
  const phones = [application.basic?.phoneNormalized, application.basic?.phone, identity.phone]
    .map(normalizeTwoWeeksPhone).filter(Boolean);
  const phone = phones[0] || "";
  if (!isReservedTwoWeeksTestPhone(phone) || phones.some(value => value !== phone)) return false;
  const provider = String(identity.provider || "").toUpperCase();
  if (provider && provider !== "TEST_OTP") return false;
  const realIdentityKey = [identity.ci, identity.di].some(value => value && !String(value).startsWith("TEST_"));
  if (realIdentityKey) return false;
  return application.testMode === true || provider === "TEST_OTP" ||
    String(application.uid || "") === `twqa_${phone}` ||
    String(application.applicantAuthProvider || "").toLowerCase().includes("test");
}

function hasTwoWeeksMatchingIdentity(application = {}) {
  if (isTwoWeeksMatchingTestApplication(application)) return true;
  const basic = application.basic || {};
  const identity = application.phoneIdentityVerification || {};
  const phone = normalizeTwoWeeksPhone(basic.phoneNormalized || basic.phone || "");
  if (isReservedTwoWeeksTestPhone(phone) || String(identity.provider || "").toUpperCase() === "TEST_OTP") return false;
  return identity.verified === true && basic.phoneVerified === true && basic.phoneVerificationSkipped !== true &&
    Boolean(phone) && phone === normalizeTwoWeeksPhone(identity.phone || "");
}

function isTwoWeeksTestPhone(value = "") {
  // Never allow a public deployment setting to enable fixed-code fake identities.
  // The emulator has an isolated Firestore/Auth/Storage backend.
  const enabled = process.env.FUNCTIONS_EMULATOR === "true";
  return enabled && isReservedTwoWeeksTestPhone(value);
}

module.exports = {
  TWO_WEEKS_TEST_PHONES,
  isTwoWeeksMatchingTestApplication,
  hasTwoWeeksMatchingIdentity,
  isReservedTwoWeeksTestPhone,
  isAuthorizedTwoWeeksQaIdentity,
  normalizeTwoWeeksPhone,
  isTwoWeeksTestPhone,
};
