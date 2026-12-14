// Dedicated Firebase app keeps a tester signed in WITHOUT replacing the operator's main session.
// QA is server-authorized; this module does not grant admin privileges to the test account.
import { getApp, getApps, initializeApp } from "firebase/app";
import { browserSessionPersistence, getAuth, setPersistence, signInWithCustomToken } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import { connectAuthEmulator } from "firebase/auth";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";
import { auth, db, storage } from "firebaseConfig";
import { normalizeTestPhone, isReservedTwoWeeksTestPhone } from "components/TwoWeeksShared/testAuth";

const QA_APP_NAME = "two-weeks-qa-isolated";
let emulatorsConnected = false;

export function getTwoWeeksQaServices() {
  const qaApp = getApps().find((item) => item.name === QA_APP_NAME) ||
    initializeApp(getApp().options, QA_APP_NAME);
  const qaAuth = getAuth(qaApp);
  const qaDb = getFirestore(qaApp);
  const qaStorage = getStorage(qaApp);
  const qaFunctions = getFunctions(qaApp, "asia-northeast3");
  if (!emulatorsConnected && typeof window !== "undefined" &&
      process.env.NODE_ENV === "development" &&
      process.env.NEXT_PUBLIC_TWOWEEKS_USE_EMULATORS === "true") {
    connectAuthEmulator(qaAuth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(qaDb, "127.0.0.1", 8080);
    connectStorageEmulator(qaStorage, "127.0.0.1", 9199);
    connectFunctionsEmulator(qaFunctions, "127.0.0.1", 5001);
    emulatorsConnected = true;
  }
  return { auth: qaAuth, db: qaDb, storage: qaStorage, functions: qaFunctions };
}

export async function signInTwoWeeksQa(customToken, phone) {
  const cleanPhone = normalizeTestPhone(phone);
  if (!isReservedTwoWeeksTestPhone(cleanPhone) || !customToken) {
    throw new Error("QA 인증정보가 올바르지 않습니다.");
  }
  const { auth: qaAuth } = getTwoWeeksQaServices();
  await setPersistence(qaAuth, browserSessionPersistence);
  const signed = await signInWithCustomToken(qaAuth, customToken);
  if (signed.user.uid !== `twqa_${cleanPhone}`) {
    throw new Error("QA 계정의 전화번호와 인증 계정이 일치하지 않습니다.");
  }
  const claims = (await signed.user.getIdTokenResult()).claims || {};
  if (claims.twoweeksQa !== true || claims.twoweeksQaPhone !== cleanPhone) {
    throw new Error("QA 계정 권한을 확인하지 못했습니다.");
  }
  return signed.user;
}

export async function getTwoWeeksRegistrationServices(phone = "", identity = {}) {
  const cleanPhone = normalizeTestPhone(phone);
  const wantsQa = isReservedTwoWeeksTestPhone(cleanPhone) && identity?.provider === "TEST_OTP";
  if (wantsQa) {
    const qa = getTwoWeeksQaServices();
    if (typeof qa.auth.authStateReady === "function") await qa.auth.authStateReady();
    if (qa.auth.currentUser?.uid === `twqa_${cleanPhone}`) return qa;
    // In the standalone Firebase emulator, allow its isolated anonymous flow as before.
    if (!(process.env.NODE_ENV === "development" &&
      process.env.NEXT_PUBLIC_TWOWEEKS_USE_EMULATORS === "true" &&
      process.env.NEXT_PUBLIC_TWOWEEKS_ENABLE_TEST_AUTH === "true")) {
      throw new Error("테스트 계정 인증이 만료됐습니다. 관리자 화면에서 테스트 가입을 다시 시작해주세요.");
    }
  }
  return { auth, db, storage, functions: getFunctions(getApp(), "asia-northeast3") };
}
