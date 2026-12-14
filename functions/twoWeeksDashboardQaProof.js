const { HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { isAdminUid } = require("./twoWeeksCallerAuth");
const {
  isReservedTwoWeeksTestPhone,
  isAuthorizedTwoWeeksQaIdentity,
  normalizeTwoWeeksPhone,
} = require("./twoWeeksTestAuth");

// The QA app is signed into an isolated Firebase Auth instance so signing in
// does not replace the operator's main Auth session. This verified ID token is
// evidence of that independent sign-in; it is never trusted as a plain UID.
async function assertQaDashboardLookupAccess(request, phone) {
  const normalized = normalizeTwoWeeksPhone(phone);
  if (!isReservedTwoWeeksTestPhone(normalized)) return false;
  if (await isAdminUid(request?.auth?.uid)) return true;
  if (isAuthorizedTwoWeeksQaIdentity(request?.auth, normalized)) return true;

  const idToken = String(request?.data?.qaIdToken || "");
  if (idToken && idToken.length <= 8192) {
    let verified = null;
    try {
      verified = await admin.auth().verifyIdToken(idToken, true);
    } catch (_) {
      // An expired, revoked or forged QA proof must never grant access.
    }
    if (isAuthorizedTwoWeeksQaIdentity({ uid: verified?.uid, token: verified }, normalized)) {
      return true;
    }
  }
  throw new HttpsError(
    "permission-denied",
    "테스트 번호 조회는 관리자 로그인 또는 관리자 화면에서 승인한 QA 계정 인증이 필요합니다."
  );
}

module.exports = { assertQaDashboardLookupAccess };
