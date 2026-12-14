import { getFunctions, httpsCallable } from "firebase/functions";
import { auth } from "firebaseConfig";
import { getTwoWeeksQaServices } from "lib/twoWeeksQaSession";

export async function getFeedbackFunctionCandidates() {
  const candidates = [];
  try {
    const qa = getTwoWeeksQaServices();
    if (typeof qa.auth.authStateReady === "function") await qa.auth.authStateReady();
    const user = qa.auth.currentUser;
    if (user?.uid?.startsWith("twqa_")) {
      const verified = await user.getIdTokenResult();
      if (verified?.claims?.twoweeksQa === true && verified.claims.twoweeksQaPhone === user.uid.slice(5)) {
        candidates.push(qa.functions);
      }
    }
  } catch (error) {
    console.warn("[TwoWeeks] QA session could not be restored", error?.code || "");
  }
  if (typeof auth.authStateReady === "function") await auth.authStateReady();
  if (auth.currentUser) candidates.push(getFunctions(undefined, "asia-northeast3"));
  if (!candidates.length) throw new Error("신청현황에서 본인 인증을 완료한 뒤 링크를 다시 열어주세요.");
  return candidates;
}

export async function callFeedbackWithAvailableAuth(functionCandidates, name, payload) {
  let latestError;
  for (let i = 0; i < functionCandidates.length; i += 1) {
    const functions = functionCandidates[i];
    try {
      const callable = httpsCallable(functions, name);
      const result = await callable(payload);
      return { result, functions };
    } catch (error) {
      latestError = error;
      const denied = String(error?.code || "").includes("permission-denied") ||
        String(error?.code || "").includes("unauthenticated");
      if (!denied || i === functionCandidates.length - 1) throw error;
    }
  }
  throw latestError || new Error("피드백 정보에 접근할 수 없습니다.");
}
