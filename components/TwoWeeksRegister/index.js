import { registrationSubmissionErrorMessage } from "./registrationUploadPolicy.mjs";
import { WICKY_POSES } from "../TwoWeeksShared/visualBrand";
import { useCallback, useEffect, useRef, useState } from "react";
import useTwoWeeksDashboardSessionHint from "../../hooks/useTwoWeeksDashboardSessionHint";
import { useRouter } from "next/router";
import Head from "next/head";
import { onAuthStateChanged, signInAnonymously } from "firebase/auth";
import { getFunctions, httpsCallable } from "firebase/functions";
import { auth } from "firebaseConfig";
import { getTwoWeeksQaServices, signInTwoWeeksQa } from "lib/twoWeeksQaSession";
import RegisterLayout from "./RegisterLayout";
import ReviewPendingCompletePage from "./ReviewPendingCompletePage";
import DashboardConfirmModal from "./DashboardConfirmModal";
import ExitSurvey,{requestSurveyExit} from "../TwoWeeksShared/ExitSurvey";
import ConversationalRegisterFlow, { REGISTER_SCREENS } from "./ConversationalRegisterFlow";
import { INITIAL_FORM, TWOWEEKS_DASHBOARD_PATH } from "./constants";
import { focusFirstError, formatPhone, normalizePhone, validateStep1, validateStep2, validateStep3 } from "./helpers";
import { existingRegistrationReason } from "./registrationIdentityPolicy.mjs";
import { createTwoWeeksApplication, checkExistingTwoWeeksApplication, isTwoWeeksReverificationError } from "./twoweeksApplicationService";
import { buildTwoWeeksTestIdentityData, isReservedTwoWeeksTestPhone, isTwoWeeksTestPhone } from "../TwoWeeksShared/testAuth";
import { requestPortoneIdentityVerification } from "lib/portoneIdentity";
import {
  clearPendingIdentityVerification,
  createIdentityVerificationId,
  prepareIdentityVerificationPending,
  verifyIdentityResultWithServer,
} from "lib/identityVerificationClient";
import { clearTwoWeeksDraft, loadTwoWeeksDraft, readTwoWeeksDraft, writeTwoWeeksDraft } from "./registrationDraftClient";
import {
  birthYearFromIdentityBirth,
  buildIdentityData,
  normalizeGender,
  TWOWEEKS_IDENTITY_SOURCE,
} from "./identityVerification";
import { trackTwoWeeksEvent as trackRawTwoWeeksEvent } from "lib/gtag";
import { REGISTER_FLOW_VERSION, SCREEN_FIELDS, normalizeRegisterScreen, registerNavigationScreen, resolveRegisterEntry, nextRegisterScreen } from "./registrationFlowModel.mjs";
import { captureTwoWeeksUtm } from "lib/twoWeeksUtmAttribution.mjs";
import { getRegistrationAttribution, normalizeAttributionSource, normalizeCampaignCode, captureTwoWeeksAttribution, captureTwoWeeksInvite, clearTwoWeeksInvite } from "lib/twoWeeksAttribution";

// 본인인증 앱 전환·인증 수단 선택 시간을 고려한 투윅스 전용 대기시간.
// PortOne/KG이니시스 자체 인증 유효시간을 변경하는 값은 아닙니다.
const TWOWEEKS_PORTONE_WAIT_MS = 5 * 60 * 1000;

const SCREEN_EVENTS = { meeting: "region_completed", profile: "photo_completed", occupation: "job_completed", values: "values_completed" };
function trackTwoWeeksEvent(action, params = {}) {
  const draftPhone = readTwoWeeksDraft()?.form?.phone || "";
  const qa = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("qa");
  return trackRawTwoWeeksEvent(action, { flow_version: REGISTER_FLOW_VERSION,
    traffic_type: qa || isReservedTwoWeeksTestPhone(draftPhone) || params.verification_type === "test" ? "test" : "external", ...params });
}

function queryValue(value) {
  return String((Array.isArray(value) ? value[0] : value) || "");
}

function identityReturnId(query) {
  return queryValue(query?.idv || query?.identityVerificationId || query?.identity_verification_id || query?.id);
}

function getSignupEventContext(form = {}) {
  const attribution = getRegistrationAttribution();
  return {
    gender: form.gender || "unknown",
    source: attribution.lastSource && attribution.lastSource !== "direct" ? attribution.lastSource : normalizeAttributionSource(attribution.utm?.last?.source) || "direct",
    campaign: attribution.lastCampaign || attribution.firstCampaign || normalizeCampaignCode(attribution.utm?.last?.campaign),
    has_referrer: form.hasReferrer === true,
  };
}

function SubmitOverlay({ visible, progress, message, tone = "loading", onDismiss }) {
  if (!visible) return null;

  const isError = tone === "error";
  const isSuccess = tone === "success";

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 px-5 backdrop-blur-sm">
      <div className="w-full max-w-[360px] rounded-[14px] border border-[#deded9] bg-white p-7 text-center shadow-[0_20px_60px_rgba(15,42,67,0.18)]">
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full text-2xl font-black ${
            isError ? "bg-red-50 text-red-500" : isSuccess ? "bg-emerald-50 text-emerald-500" : "bg-[#f5f5f1] text-white"
          }`}
        >
          {isError ? "!" : isSuccess ? "✓" : (
            <img src={WICKY_POSES.search} alt="윅키" className="tw-submit-pulse h-14 w-14 object-contain" draggable={false} />
          )}
        </div>

        <div className="mt-5 whitespace-pre-line text-lg font-black tracking-[-0.03em] text-slate-950">{message || "업로드 중입니다."}</div>

        {!isError ? (
          <div className="mt-5">
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-[#191919] transition-all duration-500 ease-out" style={{ width: `${Math.max(0, Math.min(progress || 0, 100))}%` }} />
            </div>
            <div className="mt-2 text-xs font-semibold text-slate-500">{progress || 0}%</div>
          </div>
        ) : null}

        {isError ? (
          <button type="button" onClick={onDismiss} className="mt-6 h-12 w-full rounded-[10px] bg-[#191919] text-sm font-bold text-white">
            닫고 다시 시도하기
          </button>
        ) : isSuccess ? null : (
          <p className="mt-4 break-keep text-xs leading-6 text-slate-500">
            {progress >= 85 ? "신청서를 확인하고 있어요. 잠시만 기다려주세요." : "사진과 인증 자료를 안전하게 저장하고 있어요."}
          </p>
        )}
        <style jsx>{`
          .tw-submit-pulse { animation: tw-logo-breathe 1.9s ease-in-out infinite; }
          @keyframes tw-logo-breathe { 0%,100%{transform:scale(0.94);opacity:0.84} 50%{transform:scale(1.12);opacity:1} }
          @media (prefers-reduced-motion:reduce) { .tw-submit-pulse{animation:none} }
        `}</style>
      </div>
    </div>
  );
}

function IdentityProcessingOverlay({ message }) {
  if (!message) return null;

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/55 px-5 backdrop-blur-sm">
      <div className="w-full max-w-[360px] rounded-[14px] border border-[#deded9] bg-white p-7 text-center shadow-[0_20px_60px_rgba(15,42,67,0.18)]">
        <div className="mx-auto flex h-[76px] w-[76px] items-center justify-center rounded-[20px] bg-[#f5f5f1]">
          <img src={WICKY_POSES.phone} alt="윅키" draggable={false}
            className="tw-idv-logo h-14 w-14 object-contain" />
        </div>
        <div className="mt-5 whitespace-pre-line text-lg font-black tracking-[-0.03em] text-slate-950">
          {message}
        </div>
        <div className="mx-auto mt-4 h-1 w-24 overflow-hidden rounded-full bg-[#f5f5f1]">
          <span className="tw-idv-progress block h-full w-[40%] rounded-full bg-[#191919]" />
        </div>
        <style jsx>{`
          .tw-idv-logo{animation:tw-idv-pulse 2s ease-in-out infinite}
          .tw-idv-progress{animation:tw-idv-slide 1.8s ease-in-out infinite alternate}
          @keyframes tw-idv-pulse{0%,100%{transform:scale(.94);opacity:.86}50%{transform:scale(1.07);opacity:1}}
          @keyframes tw-idv-slide{0%{transform:translateX(0)}100%{transform:translateX(150%)}}
          @media(prefers-reduced-motion:reduce){.tw-idv-logo,.tw-idv-progress{animation:none}}
        `}</style>
      </div>
    </div>
  );
}

function mergeDraftForm(draftForm = {}, currentForm = INITIAL_FORM) {
  // 이전 버전에서 아직 선택하지 않은 지역·시간은 새 기본값(전체 선택)으로 보완.
  // 최신 버전에서 사용자가 일부 또는 전부 해제한 선택은 그대로 보존합니다.
  const oldDraft = !draftForm.selectionDefaultsVersion;
  const activityAreas = Array.isArray(draftForm.activityAreas) && (draftForm.activityAreas.length || !oldDraft)
    ? draftForm.activityAreas : [...currentForm.activityAreas];
  const availableTimeSlots = Array.isArray(draftForm.availableTimeSlots) && (draftForm.availableTimeSlots.length || !oldDraft)
    ? draftForm.availableTimeSlots : [...currentForm.availableTimeSlots];
  const preferredArea = activityAreas.includes(draftForm.preferredArea) ? draftForm.preferredArea
    : activityAreas.includes(currentForm.preferredArea) ? currentForm.preferredArea : (activityAreas[0] || "");
  return {
    ...currentForm,
    ...draftForm,
    selectionDefaultsVersion: 2,
    activityAreas,
    availableTimeSlots,
    preferredArea,
    representativePhoto: currentForm.representativePhoto,
    additionalPhotos: currentForm.additionalPhotos,
    verificationDocument: currentForm.verificationDocument,
    consents: {
      ...currentForm.consents,
      ...(draftForm.consents || {}),
    },
  };
}

async function ensureIdentityAuth(phone = "", isQa = false) {
  const effectiveAuth = isQa ? getTwoWeeksQaServices().auth : auth;
  if (typeof effectiveAuth.authStateReady === "function") await effectiveAuth.authStateReady();
  if (effectiveAuth.currentUser) return effectiveAuth.currentUser;
  if (isQa) throw new Error("QA 계정 인증이 필요합니다.");
  const credential = await signInAnonymously(effectiveAuth);
  return credential.user;
}

export default function TwoWeeksRegister() {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const hasExistingApplicationSession = useTwoWeeksDashboardSessionHint();
  const processingIdvRef = useRef("");
  const identityAuthTransitionRef = useRef(false);
  const choiceTrackedRef = useRef(false);
  const returnToReviewRef = useRef(false);
  const appliedStageRef = useRef("");
  const restoredFormRef = useRef(null);
  const trackedStepsRef = useRef(new Set());
  const submitLockRef = useRef(false);
  const resumeAfterReverifyRef = useRef(false);
  // SSR과 브라우저의 첫 렌더링은 반드시 동일해야 한다.
  // 로컬 저장 임시작성본은 hydration 이후에만 복원한다.
  const [screenIndex, setScreenIndex] = useState(0);
  const [form, setForm] = useState(INITIAL_FORM);
  const [draftReady, setDraftReady] = useState(false);
  const [draftNotice, setDraftNotice] = useState("");
  const [resumeScreen, setResumeScreen] = useState("");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [savedApplicationComplete, setSavedApplicationComplete] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [submitMessage, setSubmitMessage] = useState("");
  const [submitTone, setSubmitTone] = useState("loading");
  const [identityLoading, setIdentityLoading] = useState(false);
  const [identityMessage, setIdentityMessage] = useState("");
  const [identityError, setIdentityError] = useState("");
  const [existingApplicationNotice, setExistingApplicationNotice] = useState(false);
  // 동일인(CI)으로 차단된 경우와 휴대폰 번호 중복을 구분해 잘못된 조회 안내를 막습니다.
  const getExistingApplicationReason = (message = "") => existingRegistrationReason({code:"already-exists",message});
  const [dashboardPromptOpen, setDashboardPromptOpen] = useState(false);

  const screen = REGISTER_SCREENS[screenIndex] || "meeting";
  const resumeTarget = screen === "meeting" && resumeScreen ? registerNavigationScreen(form, resumeScreen) : "meeting";
  const showCompletePage = savedApplicationComplete || (router.isReady && router.query?.stage === "complete");

  const routeExistingApplication = useCallback(async (reason = "phone") => {
    setExistingApplicationNotice(reason);
    setIdentityError("");
    setErrors({});
    setScreenIndex(REGISTER_SCREENS.indexOf("identity"));
    setForm(prev => ({...prev,phoneVerified:false,identityVerifiedData:null}));
    await clearTwoWeeksDraft();
    // Changed-number/CI-only cases require operator account recovery, not access to another number.
    if (reason === "identity") return false;
    try { return await routerRef.current.replace(TWOWEEKS_DASHBOARD_PATH) !== false; }
    catch { return false; } // Keep the existing-application navigation panel available on failure.
  }, []);

  useEffect(() => {
    if (router.isReady) {
      captureTwoWeeksInvite(window.location.search);
      captureTwoWeeksAttribution(window.location.search);
      captureTwoWeeksUtm(window.location.search);
    }
  }, [router.isReady]);

  useEffect(() => {
    if (!router.isReady) return;
    const qaPhone = new URLSearchParams(window.location.search).get("qa") || "";
    const qa = isReservedTwoWeeksTestPhone(qaPhone);
    const draftAuth = qa ? getTwoWeeksQaServices().auth : auth;
    let active = true;
    const unsubscribe = onAuthStateChanged(draftAuth, async (user) => {
      if (user?.isAnonymous && identityAuthTransitionRef.current) {
        identityAuthTransitionRef.current = false;
        setDraftReady(true);
        return;
      }
      setDraftReady(false);
      const draft = await loadTwoWeeksDraft();
      if (!active || draftAuth.currentUser?.uid !== user?.uid) return;
      const next = draft?.form ? mergeDraftForm(draft.form, INITIAL_FORM) : {...INITIAL_FORM, ...(qa ? {phone:formatPhone(qaPhone)} : {})};
      const query = routerRef.current.query;
      const stage = normalizeRegisterScreen(queryValue(query?.stage));
      const identityReturn = Boolean(identityReturnId(query));
      appliedStageRef.current = stage;
      if (identityReturn) resumeAfterReverifyRef.current = draft?.resumeAfterReverify === true;
      if (next.phoneVerified && next.identityVerifiedData?.verified) {
        try {
          const check = await checkExistingTwoWeeksApplication({verifiedIdentity:next.identityVerifiedData,phone:next.phone});
          if (!active || draftAuth.currentUser?.uid !== user?.uid) return;
          if (check.existing) { setDraftReady(true); await routeExistingApplication(check.reason); return; }
        } catch {
          next.phoneVerified = false;
          setIdentityError("가입 상태를 확인하지 못했어요. 본인인증을 다시 진행해주세요.");
        }
      }
      const entry = resolveRegisterEntry({ draft, form: next, stage, qa, identityReturn });
      restoredFormRef.current = next;
      setForm(next);
      setResumeScreen(entry.resumeScreen);
      setDraftNotice(draft?.ownerUid ? "작성한 입력값을 불러왔어요. 사진·인증자료는 다시 첨부해주세요." : "");
      setScreenIndex(REGISTER_SCREENS.indexOf(entry.screen));
      setDraftReady(true);
    });
    return () => { active = false; unsubscribe(); };
  }, [router.isReady, routeExistingApplication]);

  useEffect(() => {
    if (!draftReady || trackedStepsRef.current.has(screen)) return;
    trackedStepsRef.current.add(screen);
    trackTwoWeeksEvent("twoweeks_register_step_view", {
      step: screenIndex + 1,
      step_name: screen,
      ...getSignupEventContext(form),
    });
  }, [draftReady, screen, screenIndex, form]);

  useEffect(() => {
    // 복원이 끝나기 전에 최초의 빈 폼으로 기존 임시작성본을 덮어쓰지 않는다.
    if (!draftReady || savedApplicationComplete || showCompletePage) return;
    if (screen === "meeting" && form === restoredFormRef.current) return;
    const draftScreen = screen === "meeting" && resumeScreen ? resumeScreen : screen;
    const timer = setTimeout(() => writeTwoWeeksDraft({
      form, screenIndex: REGISTER_SCREENS.indexOf(draftScreen), screenName: draftScreen,
      flowVersion: REGISTER_FLOW_VERSION, resumeAfterReverify: resumeAfterReverifyRef.current,
    }), 800);
    return () => clearTimeout(timer);
  }, [draftReady, form, screen, resumeScreen, savedApplicationComplete, showCompletePage]);

  useEffect(() => {
    if (!draftReady || !router.isReady || identityReturnId(router.query)) return;
    const stage = normalizeRegisterScreen(queryValue(router.query?.stage));
    if (stage === appliedStageRef.current) return;
    appliedStageRef.current = stage;
    const qa = isReservedTwoWeeksTestPhone(queryValue(router.query?.qa));
    const target = registerNavigationScreen(form, stage || (qa ? "identity" : "meeting"), { qa });
    setScreenIndex(REGISTER_SCREENS.indexOf(target));
  }, [draftReady, router.isReady, router.query, form]);

  useEffect(() => {
    if (!draftReady) return;
    if (!trackedStepsRef.current.has("flow_entered")) {
      trackedStepsRef.current.add("flow_entered");
      trackTwoWeeksEvent("twoweeks_register_entered");
      trackTwoWeeksEvent("signup_started", { ...getSignupEventContext(form), stage: "entry" });
    }
    if (["availability", "identity"].includes(screen) && !trackedStepsRef.current.has(`condition_${screen}`)) {
      trackedStepsRef.current.add(`condition_${screen}`);
      trackTwoWeeksEvent("twoweeks_condition_card_view", { stage: screen });
    }
  }, [draftReady, screen, form]);

  const setChoiceForm = (update) => {
    setForm(update);
    if (["meeting", "availability"].includes(screen) && !choiceTrackedRef.current) {
      choiceTrackedRef.current = true;
      trackTwoWeeksEvent("twoweeks_first_choice", { stage: screen });
    }
  };

  const openIdentityReverification = (message) => {
    // 임시로 입력한 프로필/사진 File 객체는 동일 탭에서 유지합니다.
    // 인증 결과만 무효화하고 신규 신청서 저장은 다시 인증을 통과해야만 진행합니다.
    const identityIndex = REGISTER_SCREENS.indexOf("identity");
    resumeAfterReverifyRef.current = true;
    setForm((prev) => ({
      ...prev,
      phoneVerified: false,
      phoneVerificationSkipped: false,
      identityVerifiedData: null,
    }));
    setIdentityError("");
    setExistingApplicationNotice(false);
    setErrors({});
    setScreenIndex(identityIndex);
    setSubmitTone("loading");
    setSubmitMessage("");
    setUploadProgress(0);
    setSubmitting(false);
    submitLockRef.current = false;
    if (router.isReady) {
      router.replace({ pathname: "/2weeks/register", query: { ...router.query, stage: "identity" } }, undefined,
        { shallow: true, scroll: false }).catch(() => {});
    }
    // 안내는 브라우저 alert가 아닌 본인인증 단계의 짧은 안내로 보여줍니다.
    setIdentityError(message || "본인인증 시간이 지나 다시 인증해야 해요. 작성한 내용은 유지했어요.");
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const resumeAfterReverification = () => {
    if (!resumeAfterReverifyRef.current) return;
    resumeAfterReverifyRef.current = false;
    // PortOne 모바일 리디렉션으로 페이지가 새로 열렸다면 File 객체는 복원되지 않습니다.
    // 그런 경우엔 사진부터 재첨부하게 하고, 기존 텍스트 작성값은 유지합니다.
    const hasFiles = Boolean(form.representativePhoto) &&
      (form.additionalPhotos || []).filter(Boolean).length >= 2 && Boolean(form.verificationDocument);
    const target = hasFiles ? "review" : "profile";
    setScreenIndex(REGISTER_SCREENS.indexOf(target));
    if (router.isReady) {
      router.replace({ pathname: "/2weeks/register", query: { ...router.query, stage: target } }, undefined,
        { shallow: true, scroll: false }).catch(() => {});
    }
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const scrollToTop = () => {
    if (typeof window === "undefined") return;
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const handleErrors = (nextErrors) => {
    setErrors(nextErrors);
    focusFirstError();
  };

  const applyVerifiedIdentity = useCallback((verifiedPayload, fallbackPhone = "") => {
    const nextIdentityData = buildIdentityData(verifiedPayload, fallbackPhone);

    if (!nextIdentityData?.verified) {
      const message = nextIdentityData?.message || "본인인증 결과가 유효하지 않습니다.";
      setIdentityError(message);
      setErrors((prev) => ({ ...prev, phoneVerify: message }));
      return false;
    }

    const verifiedPhone = normalizePhone(nextIdentityData.phone || fallbackPhone || "");
    const isQaIdentity = nextIdentityData.provider === "TEST_OTP";
    const verifiedGender = normalizeGender(nextIdentityData.gender || "");
    const verifiedBirthYear = birthYearFromIdentityBirth(nextIdentityData.birth || "");

    setForm((prev) => ({
      ...prev,
      name: isQaIdentity ? "" : (nextIdentityData.name || prev.name),
      gender: isQaIdentity ? "" : (verifiedGender || prev.gender),
      birthYear: isQaIdentity ? "" : (verifiedBirthYear || prev.birthYear),
      phone: verifiedPhone ? formatPhone(verifiedPhone) : prev.phone,
      phoneVerified: true,
      phoneVerificationSkipped: false,
      identityVerifiedData: nextIdentityData,
    }));

    setIdentityError("");
    setErrors((prev) => {
      const next = { ...prev };
      delete next.phoneVerify;
      delete next.phone;
      delete next.name;
      delete next.gender;
      delete next.birthYear;
      return next;
    });

    trackTwoWeeksEvent("twoweeks_identity_result", { outcome: "verified", verification_type: isTwoWeeksTestPhone(verifiedPhone) ? "test" : "portone" });
    trackTwoWeeksEvent("twoweeks_identity_verified", {
      verification_type: isTwoWeeksTestPhone(verifiedPhone) ? "test" : "portone",
    });
    trackTwoWeeksEvent("identity_verified", {
      gender: verifiedGender || "unknown",
      verification_type: isTwoWeeksTestPhone(verifiedPhone) ? "test" : "portone",
    });

    return true;
  }, []);

  const handleIdentityVerify = useCallback(async () => {
    const enteredPhone = normalizePhone(form.phone);
    trackTwoWeeksEvent("twoweeks_identity_click", { stage: "identity" });

    if (enteredPhone.length < 10 || enteredPhone.length > 11) {
      handleErrors({ phone: "휴대폰 번호를 정확히 입력해주세요." });
      return;
    }

    // 일반 개발 서버에서도 격리된 QA 계정으로 실제 Firebase에 등록 가능합니다.
    // 이 함수는 로그인된 관리자만 호출할 수 있고, 계정 전환 후 서버가 인증 토큰의
    // 지정 테스트 번호를 다시 검증합니다. 익명 로그인은 이 단계에 필요하지 않습니다.
    let adminTestAuthorized = false;
    if (isReservedTwoWeeksTestPhone(enteredPhone) && !isTwoWeeksTestPhone(enteredPhone)) {
      try {
        // Firebase 로그인 복원이 끝나기 전에 익명 사용자로 오판하지 않습니다.
        if (typeof auth.authStateReady === "function") await auth.authStateReady();
        const qaAuth = getTwoWeeksQaServices().auth;
        if (typeof qaAuth.authStateReady === "function") await qaAuth.authStateReady();
        // 관리자 계정은 기본 앱에 그대로 유지하고 QA 전용 앱에서만 인증합니다.
        const qaCurrent = qaAuth.currentUser;
        const current = auth.currentUser;
        if (qaCurrent?.uid === `twqa_${enteredPhone}`) {
          const tokenInfo = await qaCurrent.getIdTokenResult();
          adminTestAuthorized = tokenInfo?.claims?.twoweeksQa === true &&
            tokenInfo?.claims?.twoweeksQaPhone === enteredPhone;
        }
        if (!adminTestAuthorized) {
          if (!current || current.isAnonymous) {
            throw new Error("관리자 계정으로 먼저 로그인해주세요.");
          }
          const callable = httpsCallable(getFunctions(undefined, "asia-northeast3"), "authorizeTwoWeeksAdminTestSignup");
          const result = await callable({ phone: enteredPhone });
          const token = String(result?.data?.customToken || "");
          if (result?.data?.ok !== true || result?.data?.phone !== enteredPhone || !token) {
            throw new Error("관리자 테스트 인증 권한을 확인하지 못했습니다.");
          }
          await signInTwoWeeksQa(token, enteredPhone);
          adminTestAuthorized = true;
        }
      } catch (authError) {
        console.warn("[TwoWeeksRegister] QA authorization:", authError?.code || authError?.message || "unknown");
        const code = String(authError?.code || "");
        const serverMessage = String(authError?.message || "").replace(/^FirebaseError:\s*/i, "");
        const reason = code === "functions/not-found"
          ? "테스트 가입용 서버 함수가 배포되지 않았습니다."
          : code === "functions/permission-denied" || code === "functions/unauthenticated"
            ? "현재 계정이 서버에서 투윅스 관리자로 인정되지 않았습니다."
            : code === "functions/failed-precondition"
              ? serverMessage
              : code === "functions/internal"
              ? "서버에서 QA 계정 토큰을 발급하지 못했습니다. Functions 서버 로그에서 createCustomToken 오류와 서비스 계정 권한을 확인해주세요."
              : code === "auth/network-request-failed" || code === "functions/unavailable"
                ? "Firebase 인증 서버 통신에 실패했습니다."
                : code === "auth/invalid-custom-token" || code === "auth/custom-token-mismatch"
                  ? "Firebase 프로젝트와 테스트 계정 발급 프로젝트가 일치하지 않습니다."
                  : serverMessage || "관리자 로그인 상태에서 인증을 진행할 수 없습니다.";
        const message = `테스트 본인인증 실패${code ? ` [${code}]` : ""}: ${reason} 관리자 페이지의 ‘테스트 회원가입 시작’ 버튼에서 다시 진행해주세요.`;
        setIdentityError(message);
        handleErrors({ phoneVerify: message });
        return;
      }
    }

    try {
      setExistingApplicationNotice(false);
      if (!adminTestAuthorized && !auth.currentUser) identityAuthTransitionRef.current = true;
      await ensureIdentityAuth(enteredPhone, adminTestAuthorized);
    } catch (error) {
      identityAuthTransitionRef.current = false;
      console.error("[TwoWeeksRegister] anonymous auth error:", error);
      handleErrors({ phoneVerify: "본인인증을 준비하지 못했습니다. 잠시 후 다시 시도해주세요." });
      return;
    }

    if (isTwoWeeksTestPhone(enteredPhone) || adminTestAuthorized) {
      try {
        setIdentityLoading(true);
        setIdentityError("");
        setIdentityMessage("인증 정보를 적용하고 있어요.");

        const testIdentity = {
          ...buildTwoWeeksTestIdentityData({
            phone: enteredPhone,
            // TEST_OTP authenticates the reserved phone only, NOT real-world identity fields.
            name: "",
            gender: "",
            birthYear: "",
          }),
          identityVerificationId: `test_${enteredPhone}`,
        };

        const check = await checkExistingTwoWeeksApplication({verifiedIdentity:testIdentity,phone:enteredPhone});
        if (check.existing) { await routeExistingApplication(check.reason); return; }
        const ok = applyVerifiedIdentity(testIdentity, enteredPhone);

        if (ok) {
          resumeAfterReverification();
          clearPendingIdentityVerification();
          writeTwoWeeksDraft({
            form: {
              ...form,
              phone: formatPhone(enteredPhone),
              name: "",
              gender: "",
              birthYear: "",
              phoneVerified: true,
              phoneVerificationSkipped: false,
              identityVerifiedData: testIdentity,
            },
            identityVerifiedData: testIdentity,
            screenIndex,
            screenName: screen,
          });
        }
      } catch (error) {
        const message = error?.message || "인증 처리 중 오류가 발생했습니다.";
        setIdentityError(message);
        setErrors((prev) => ({ ...prev, phoneVerify: message }));
      } finally {
        setIdentityLoading(false);
        setIdentityMessage("");
      }

      return;
    }

    try {
      setIdentityLoading(true);
      setIdentityError("");
      setIdentityMessage("본인인증 창을 준비하고 있어요.");

      const identityVerificationId = createIdentityVerificationId("twoweeks");
      const redirectUrl = `${window.location.origin}/2weeks/register?idv=${encodeURIComponent(identityVerificationId)}`;

      await writeTwoWeeksDraft({
        form,
        screenIndex,
        screenName: screen,
        pendingIdentityVerificationId: identityVerificationId,
        pendingIdentityStartedAt: Date.now(),
        resumeAfterReverify: resumeAfterReverifyRef.current,
        requestedPhone: enteredPhone,
      });

      prepareIdentityVerificationPending({
        source: TWOWEEKS_IDENTITY_SOURCE,
        returnUrl: redirectUrl,
        requestedPhone: enteredPhone,
        requestedCarrier: "",
        identityVerificationId,
      });

      setIdentityMessage("본인인증을 진행 중이에요.\n인증창을 닫지 말고 기다려주세요.");

      const sdkResult = await requestPortoneIdentityVerification({
        phone: enteredPhone,
        source: TWOWEEKS_IDENTITY_SOURCE,
        identityVerificationId,
        redirectUrl,
        timeoutMs: TWOWEEKS_PORTONE_WAIT_MS,
      });

      if (!sdkResult?.ok) {
        trackTwoWeeksEvent("twoweeks_identity_result", { outcome: sdkResult?.code === "IDV_TIMEOUT_OR_CLOSED" ? "interruption_unknown" : "not_completed" });
        const message = sdkResult?.code === "IDV_TIMEOUT_OR_CLOSED"
          ? "간편인증 결과를 5분 동안 받지 못했어요. 인증창을 닫고 다시 시도해주세요."
          : sdkResult?.message || "본인인증이 완료되지 않았습니다. 다시 진행해주세요.";
        setIdentityError(message);
        setErrors((prev) => ({ ...prev, phoneVerify: message }));
        clearPendingIdentityVerification();
        return;
      }

      setIdentityMessage("본인인증 결과를 확인하고 있어요.\n잠시만 기다려주세요.");

      const verifiedId = sdkResult.identityVerificationId || identityVerificationId;
      const verified = await verifyIdentityResultWithServer({
        identityVerificationId: verifiedId,
        requestedPhone: enteredPhone,
        source: TWOWEEKS_IDENTITY_SOURCE,
      });

      if (verified?.existingApplication) {
        await routeExistingApplication(verified.reason || "phone");
        setIdentityError("");
        setErrors((prev) => {
          const next = { ...prev };
          delete next.phoneVerify;
          delete next.phone;
          return next;
        });
        clearPendingIdentityVerification();
        return;
      }

      if (!verified?.verified) {
        trackTwoWeeksEvent("twoweeks_identity_result", { outcome: "server_rejected" });
        const message = verified?.message || "본인인증 검증에 실패했습니다.";
        setIdentityError(message);
        setErrors((prev) => ({ ...prev, phoneVerify: message }));
        clearPendingIdentityVerification();
        return;
      }

      setIdentityMessage("인증 정보를 적용하고 있어요.\n거의 완료됐어요.");
      const existingCheck = await checkExistingTwoWeeksApplication({verifiedIdentity:{...verified,identityVerificationId:verifiedId},phone:verified.phone || enteredPhone});
      if (existingCheck.existing) { await routeExistingApplication(existingCheck.reason); return; }
      const ok = applyVerifiedIdentity(
        { ...verified, identityVerificationId: verifiedId },
        enteredPhone
      );

      if (ok) {
        clearPendingIdentityVerification();
        writeTwoWeeksDraft({
          form: {
            ...form,
            phoneVerified: true,
            phoneVerificationSkipped: false,
            identityVerifiedData: { ...verified, identityVerificationId: verifiedId },
          },
          identityVerifiedData: verified,
          screenIndex,
          screenName: screen,
        });
        resumeAfterReverification();
      }
    } catch (error) {
      const code = String(error?.code || "").toLowerCase();
      const message = String(error?.message || "").replace(/^FirebaseError:\s*/i, "").trim();
      const existing = code.includes("already-exists") || message.includes("이미 가입") || message.includes("기존 신청") || message.includes("등록된 신청");

      if (existing) {
        setScreenIndex(REGISTER_SCREENS.indexOf("identity"));
        await routeExistingApplication(existingRegistrationReason(error) || getExistingApplicationReason(message));
        setIdentityError("");
        setErrors((prev) => {
          const next = { ...prev };
          delete next.phoneVerify;
          return next;
        });
      } else {
        trackTwoWeeksEvent("twoweeks_identity_result", { outcome: code.includes("cancel") ? "cancelled" : code.includes("timeout") ? "timeout" : "failed_or_interrupted" });
        console.error("[TwoWeeksRegister] identity verify error:", error);
        setIdentityError(message || "본인인증 중 오류가 발생했습니다.");
        setErrors((prev) => ({ ...prev, phoneVerify: message || "본인인증 중 오류가 발생했습니다." }));
      }
      clearPendingIdentityVerification();
    } finally {
      setIdentityLoading(false);
      setIdentityMessage("");
    }
  // Reverification uses the current File objects and form snapshot.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyVerifiedIdentity, form, router, screenIndex, screen]);

  useEffect(() => {
    if (!draftReady || !router.isReady) return;

    const identityVerificationId = identityReturnId(router.query);

    if (!identityVerificationId) return;
    if (processingIdvRef.current === identityVerificationId) return;

    processingIdvRef.current = identityVerificationId;

    const draft = readTwoWeeksDraft();
    const requestedPhone = normalizePhone(draft?.requestedPhone || draft?.form?.phone || form.phone || "");

    if (draft?.form) {
      setForm((prev) => mergeDraftForm(draft.form, prev));
    }

    (async () => {
      let redirectedToDashboard = false;
      try {
        setIdentityLoading(true);
        setIdentityMessage("본인인증 결과를 확인하고 있어요.\n잠시만 기다려주세요.");
        setIdentityError("");

        if (!auth.currentUser) identityAuthTransitionRef.current = true;
        try {
          await ensureIdentityAuth();
        } catch (error) {
          identityAuthTransitionRef.current = false;
          throw error;
        }
        const verified = await verifyIdentityResultWithServer({
          identityVerificationId,
          requestedPhone,
          source: TWOWEEKS_IDENTITY_SOURCE,
        });

        if (verified?.existingApplication) {
          redirectedToDashboard = await routeExistingApplication(verified.reason || "phone");
          setIdentityError("");
          setErrors((prev) => {
            const next = { ...prev };
            delete next.phoneVerify;
            delete next.phone;
            return next;
          });
          clearPendingIdentityVerification();
          return;
        }

        if (!verified?.verified) {
        trackTwoWeeksEvent("twoweeks_identity_result", { outcome: "server_rejected" });
          const message = verified?.message || "본인인증 검증에 실패했습니다.";
          setIdentityError(message);
          setErrors((prev) => ({ ...prev, phoneVerify: message }));
          clearPendingIdentityVerification();
          return;
        }

        setIdentityMessage("인증 정보를 적용하고 있어요.\n거의 완료됐어요.");
        const existingCheck = await checkExistingTwoWeeksApplication({verifiedIdentity:{...verified,identityVerificationId},phone:verified.phone || requestedPhone});
        if (existingCheck.existing) { redirectedToDashboard = await routeExistingApplication(existingCheck.reason); return; }
        const ok = applyVerifiedIdentity(
          { ...verified, identityVerificationId },
          requestedPhone
        );

        if (ok) {
          clearPendingIdentityVerification();
          // 재인증 중 PortOne이 페이지를 다시 연 경우 이미지 File은 저장소에서 복원 불가합니다.
          // 최초 인증에서는 기존 진행 흐름을 유지합니다.
          if (draft?.resumeAfterReverify === true) {
            resumeAfterReverifyRef.current = false;
            setScreenIndex(REGISTER_SCREENS.indexOf("profile"));
          }
        }
      } catch (error) {
        const code = String(error?.code || "").toLowerCase();
        const message = String(error?.message || "").replace(/^FirebaseError:\s*/i, "").trim();
        const existing = code.includes("already-exists") || message.includes("이미 가입") || message.includes("기존 신청") || message.includes("등록된 신청");

        if (existing) {
          setScreenIndex(REGISTER_SCREENS.indexOf("identity"));
          redirectedToDashboard = await routeExistingApplication(existingRegistrationReason(error) || getExistingApplicationReason(message));
          setIdentityError("");
          setErrors((prev) => {
            const next = { ...prev };
            delete next.phoneVerify;
            return next;
          });
        } else {
          console.error("[TwoWeeksRegister] idv redirect verify error:", error);
          setIdentityError(message || "본인인증 결과 처리 중 오류가 발생했습니다.");
          setErrors((prev) => ({ ...prev, phoneVerify: message || "본인인증 결과 처리 중 오류가 발생했습니다." }));
        }
      } finally {
        setIdentityLoading(false);
        setIdentityMessage("");
        if (!redirectedToDashboard) {
          router.replace("/2weeks/register", undefined, { shallow: true });
        }
      }
    })();
    // form은 fallback 용도라 의존성에서 제외
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftReady, router.isReady, router.query, applyVerifiedIdentity]);

  const resetExistingApplicationNotice = () => {
    setExistingApplicationNotice(false);
    setIdentityError("");
    setErrors((prev) => {
      const next = { ...prev };
      delete next.phone;
      delete next.phoneVerify;
      return next;
    });
    setForm((prev) => ({
      ...prev,
      phone: "",
      phoneVerified: false,
      phoneVerificationSkipped: false,
      identityVerifiedData: null,
    }));
  };

  const goNext = async () => {
    if (identityLoading || existingApplicationNotice) return;
    if (screen === "identity" && form.phoneVerified) {
      setIdentityLoading(true);
      try {
        const check = await checkExistingTwoWeeksApplication({verifiedIdentity:form.identityVerifiedData,phone:form.phone});
        if (check.existing) { await routeExistingApplication(check.reason); return; }
      } catch (error) {
        if (isTwoWeeksReverificationError(error)) openIdentityReverification(error.message);
        else setIdentityError("가입 상태를 확인하지 못했어요. 잠시 후 다시 시도해주세요.");
        return;
      } finally { setIdentityLoading(false); }
    }
    const allErrors = { ...validateStep1(form), ...validateStep2(form), ...validateStep3(form) };
    const nextErrors = (SCREEN_FIELDS[screen] || []).reduce((result, key) => {
      if (allErrors[key]) result[key] = allErrors[key];
      return result;
    }, {});

    if (Object.keys(nextErrors).length) {
      handleErrors(nextErrors);
      return;
    }

    if (SCREEN_EVENTS[screen]) {
      trackTwoWeeksEvent(SCREEN_EVENTS[screen], { ...getSignupEventContext(form), stage: screen });
    }
    if (screen === "availability") {
      trackTwoWeeksEvent("schedule_completed", { ...getSignupEventContext(form), stage: screen });
    }
    const nextScreen = returnToReviewRef.current ? "review" : nextRegisterScreen(screen, form);
    returnToReviewRef.current = false;
    const nextIndex = REGISTER_SCREENS.indexOf(nextScreen);
    setErrors({});
    setScreenIndex(nextIndex);
    if (screen === "meeting" || screen === "availability") {
      setResumeScreen("");
      void writeTwoWeeksDraft({ form, screenIndex: nextIndex, screenName: nextScreen, flowVersion: REGISTER_FLOW_VERSION });
    }
    if (router.isReady && !router.query?.idv) {
      router.push({ pathname: "/2weeks/register", query: { ...router.query, stage: REGISTER_SCREENS[nextIndex] } }, undefined, { shallow: true, scroll: false });
    }
    scrollToTop();
  };

  const goBack = () => {
    if (screenIndex === 0) { requestSurveyExit(()=>router.push("/2weeks")); return; }
    const nextIndex = Math.max(0, screenIndex - 1);
    setErrors({});
    setScreenIndex(nextIndex);
    if (router.isReady && !router.query?.idv) {
      router.push({ pathname: "/2weeks/register", query: { ...router.query, stage: REGISTER_SCREENS[nextIndex] } }, undefined, { shallow: true, scroll: false });
    }
    scrollToTop();
  };

  const submit = async () => {
    // 모바일 중복 터치와 네트워크 재시도로 인한 중복 신청 방지
    if (submitLockRef.current) return;
    const nextErrors = {
      ...validateStep1(form),
      ...validateStep2(form),
      ...validateStep3(form),
    };

    if (Object.keys(nextErrors).length) {
      const invalidScreen = REGISTER_SCREENS.find((item) =>
        (SCREEN_FIELDS[item] || []).some((field) => Boolean(nextErrors[field]))
      );
      if (invalidScreen && invalidScreen !== screen) {
        setScreenIndex(REGISTER_SCREENS.indexOf(invalidScreen));
        if (router.isReady) {
          router.replace({ pathname: "/2weeks/register", query: { ...router.query, stage: invalidScreen } }, undefined, { shallow: true, scroll: false });
        }
        scrollToTop();
      }
      handleErrors(nextErrors);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setUploadProgress(0);
    setSubmitTone("loading");
    setSubmitMessage("업로드 준비 중입니다.");

    trackTwoWeeksEvent("twoweeks_application_submit_start", {
      step: screenIndex + 1,
    });

    try {
      const result = await createTwoWeeksApplication(form, {
        // 파일 업로드 완료(100%)와 신청서 DB 저장 완료를 구분합니다.
        onUploadProgress: (value) => setUploadProgress(Math.min(82, Math.round(Number(value || 0) * 0.82))),
        onStatusChange: (message) => {
          setSubmitMessage(message);
          if (message?.includes("신청 정보를") || message?.includes("신청 완료 문자를")) setUploadProgress(90);
        },
      });

      setSubmitTone("success");
      setSubmitMessage(
        result.referralStatus === "verified"
          ? "신청 저장 완료\n추천인 확인 완료"
          : ["needs_review", "not_found"].includes(result.referralStatus)
            ? "신청 저장 완료\n추천인 정보는 운영자가 확인할게요."
            : "신청 저장 완료"
      );
      setUploadProgress(100);
      await clearTwoWeeksDraft();
      clearTwoWeeksInvite();
      // 동일 기기에 이전 신청현황 조회 세션이 남아 있더라도 새 신청자의
      // 대시보드로 착각하지 않도록 조회 세션을 초기화합니다. 새 조회는 문자 6자리 인증으로 시작합니다.
      if (typeof window !== "undefined") {
        try { window.localStorage.removeItem("twoweeks_proposal_verified_session_v1"); } catch { /* private mode */ }
      }

      try {
        trackTwoWeeksEvent("twoweeks_application_submit_success", {
          step: screenIndex + 1,
          ...getSignupEventContext(form),
        });
        trackTwoWeeksEvent("signup_completed", getSignupEventContext(form));
      } catch (analyticsError) {
        console.warn("[TwoWeeksRegister] Analytics error after saved application:", analyticsError);
      }
      console.info("[TwoWeeksRegister] Firebase 신청 저장 완료:", {
        applicationId: result.applicationId,
        browserProjectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECTID || "unknown",
        serverProjectId: result.firestoreProjectId || "unknown",
      });

      // 저장에 성공한 뒤에는 이미 존재하는 회원가입 페이지에서 완료 화면을 렌더링합니다.
      // 이 시점에 새 경로로 강제 이동하면 라우팅 오류 시 저장된 신청서가
      // 계속 404로 재요청되는 문제가 있었으므로, 안전한 얕은 URL 변경만 수행합니다.
      // stage=complete는 안내 화면 전용이며 신청서 저장이나 승인 권한을 부여하지 않습니다.
      await new Promise((resolve) => setTimeout(resolve, 850));
      setSubmitting(false);
      setSubmitMessage("");
      setSavedApplicationComplete(true);
      try {
        if (router.isReady) {
          await router.replace(
            { pathname: "/2weeks/register", query: { ...router.query, stage: "complete" } },
            undefined,
            { shallow: true, scroll: false }
          );
        }
      } catch (navigationError) {
        // 브라우저 주소 변경에 실패해도 신청 완료 안내 화면은 현재 상태에서 유지합니다.
        console.warn("[TwoWeeksRegister] complete URL update failed:", navigationError);
      }
      if (typeof window !== "undefined") window.scrollTo(0, 0);
      try {
        trackTwoWeeksEvent("twoweeks_application_complete_view");
      } catch (analyticsError) {
        console.warn("[TwoWeeksRegister] Complete view analytics failed:", analyticsError);
      }
      return;
    } catch (error) {
      const existingReason = existingRegistrationReason(error);
      if (existingReason) {
        setSubmitting(false); setSubmitMessage(""); setUploadProgress(0); submitLockRef.current=false;
        await routeExistingApplication(existingReason);
        return;
      }
      // 만료는 예측 가능한 상태이며 페이지를 새로고침하거나 사진 단계로 돌려보내지 않습니다.
      if (isTwoWeeksReverificationError(error)) {
        openIdentityReverification("본인인증 유효시간이 지났어요. 작성한 내용은 유지했으니 인증만 다시 진행해주세요.");
        return;
      }
      console.error("[TwoWeeksRegister] submit error:", error);
      trackTwoWeeksEvent("twoweeks_application_submit_error", {
        step: screenIndex + 1,
      });
      const message = registrationSubmissionErrorMessage(error);
      setSubmitTone("error");
      setSubmitMessage(message || "신청 저장 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
      setSubmitting(false);
      setUploadProgress(0);
      submitLockRef.current = false;
    }
  };

  if (showCompletePage) {
    return (
      <>
        <Head>
          <title>투윅스 신청 완료 | 2WEEKS</title>
          <meta name="robots" content="noindex" />
        </Head>
        <ReviewPendingCompletePage />
      </>
    );
  }

  return (
    <RegisterLayout>
      {screen === "meeting" && hasExistingApplicationSession ? (
        <div className="mx-auto mt-3 flex max-w-[680px] items-center justify-between gap-3 rounded-xl border border-[#deded9] bg-white px-4 py-3 text-[13px] font-semibold text-[#191919]">
          <span>이미 신청하셨나요?</span>
          <button type="button" onClick={() => router.push(TWOWEEKS_DASHBOARD_PATH)} className="shrink-0 font-extrabold text-[#191919] underline underline-offset-4">내 신청현황</button>
        </div>
      ) : null}
      {draftNotice ? <p role="status" className="mx-auto mt-3 max-w-[680px] px-4 text-[12px] leading-5 text-[#666661]">{draftNotice}</p> : null}
      <ExitSurvey surface="register" stage={screen} test={Boolean(router.query?.qa)}/>
      {draftReady && resumeTarget !== "meeting" ? (
        <div className="mx-auto mt-3 flex max-w-[680px] items-center justify-between gap-3 rounded-xl border border-[#deded9] bg-white px-4 py-3 text-[13px]">
          <span>작성 중인 신청서가 있어요.</span>
          <button type="button" className="shrink-0 font-bold underline underline-offset-4" onClick={() => {
            setResumeScreen("");
            setErrors({});
            setScreenIndex(REGISTER_SCREENS.indexOf(resumeTarget));
            router.push({ pathname: "/2weeks/register", query: { ...router.query, stage: resumeTarget } }, undefined, { shallow: true, scroll: false });
            scrollToTop();
          }}>이어서 작성하기</button>
        </div>
      ) : null}
      {!draftReady ? <p role="status" className="mx-auto mt-3 max-w-[680px] px-4 text-xs text-[#666661]">가입 화면을 준비하고 있어요.</p> : null}
      <div inert={!draftReady}>
        <ConversationalRegisterFlow
          screen={screen}
          form={form}
          setForm={setChoiceForm}
          errors={errors}
          onEdit={(target) => {
            returnToReviewRef.current = true;
            setErrors({}); setScreenIndex(REGISTER_SCREENS.indexOf(target));
            router.push({ pathname: "/2weeks/register", query: { ...router.query, stage: target } }, undefined, { shallow:true, scroll:false });
            scrollToTop();
          }}
          onBack={goBack}
          onNext={goNext}
          onIdentityVerify={handleIdentityVerify}
          identityLoading={identityLoading}
          identityError={identityError}
          existingApplication={Boolean(existingApplicationNotice)}
          existingApplicationReason={existingApplicationNotice}
          onOpenDashboard={() => setDashboardPromptOpen(true)}
          onResetIdentity={resetExistingApplicationNotice}
          onSubmit={submit}
          submitting={submitting}
        />
      </div>

      <SubmitOverlay
        visible={submitting || Boolean(submitMessage)}
        progress={uploadProgress}
        message={submitMessage}
        tone={submitTone}
        onDismiss={() => { setSubmitting(false); setSubmitMessage(""); setSubmitTone("loading"); }}
      />
      <IdentityProcessingOverlay message={identityMessage} />
      <DashboardConfirmModal
        open={dashboardPromptOpen}
        onClose={() => setDashboardPromptOpen(false)}
        onConfirm={async () => {
          setDashboardPromptOpen(false);
          try {
            const moved = await router.push(TWOWEEKS_DASHBOARD_PATH);
            if (moved === false && typeof window !== "undefined") window.location.assign(TWOWEEKS_DASHBOARD_PATH);
          } catch (error) {
            if (typeof window !== "undefined") window.location.assign(TWOWEEKS_DASHBOARD_PATH);
          }
        }}
      />
    </RegisterLayout>
  );
}
