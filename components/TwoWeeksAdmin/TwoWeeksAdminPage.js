import SafetyReportsTab from "./SafetyReportsTab";
import React, { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { signInTwoWeeksQa } from "lib/twoWeeksQaSession";
import { getFunctions, httpsCallable } from "firebase/functions";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "firebaseConfig";
import { isAllowedAdminUid } from "utils/firebaseAdmin";
import AdminHeader from "./AdminHeader";
import AdminSignIn from "./AdminSignIn";
import ApplicationsTab from "./ApplicationsTab";
import FilterBar from "./FilterBar";
import {ExperienceQueue,ExitAnalysis} from "./ExperienceManagement";
import MatchingTab from "./MatchingTab";
import OverviewTab from "./OverviewTab";
import TodayWorkTab from "./TodayWorkTab";
import ResultsTab from "./ResultsTab";
import ReviewTab from "./ReviewTab";
import RoundManagementTab from "./RoundManagementTab";
import ScheduleTab from "./ScheduleTab";
import CafeManagementTab from "./CafeManagementTab";
import DepositManagementTab from "./DepositManagementTab";
import MarketingStoriesTab from "./MarketingStoriesTab";
import MarketingAttributionTab from "./MarketingAttributionTab";
import RegionDemandTab from "./RegionDemandTab";
import HomeContentManagementTab from "./HomeContentManagementTab";
import ReferralRewardsTab from "./ReferralRewardsTab";
import LoadingSpinner from "../TwoWeeksShared/LoadingSpinner";
import { TWOWEEKS_TEST_PHONES } from "../TwoWeeksShared/testAuth";
import { TWOWEEKS_MIN_PROFILE_PHOTOS } from "../TwoWeeksShared/profilePhotoPolicy";
import {
  formatWon,
  getDepositRequiredBalance,
  isDepositWaived,
} from "../TwoWeeksShared/depositPolicy";
import {
  approveApplicationWithSms,
  approveApplicationsWithSms,
  approveApplicationsWithoutSms,
  completeApplicationWithSms,
  completeApplicationsWithSms,
  completeApplicationsWithoutSms,
  confirmMeetingSchedule,
  createBulkTwoWeeksMatches,
  prepareNextRoundApplication,
  resolveNoShowReview,
  sendInitialDepositReminderSms,
  sendDepositTopUpReminderSms,
  confirmDepositTopUp,
  completeDepositRefund,
  createDummyApplications,
  createTwoWeeksMatch,
  deleteDummyApplications,
  resetDedicatedTwoWeeksTestData,
  sendIncompleteApplicationSms,
  sendScheduleReminderSms,
  subscribeTwoWeeksAdminData,
  subscribeCafeCandidates,
  seedDefaultCafeCandidates,
  createCafeCandidate,
  updateCafeCandidate,
  deleteCafeCandidate,
  markAllCafeCandidatesNeedCheck,
  subscribeTwoWeeksRounds,
  seedDefaultTwoWeeksRound,
  createTwoWeeksRound,
  updateTwoWeeksRound,
  updateTwoWeeksApplication,
  updateTwoWeeksAdminMatchingMeta,
  subscribeTwoWeeksMarketingStories,
  moderateTwoWeeksMarketingContent,
  manageMemberSanction,
  getMemberSanctionHistory,
} from "./adminService";
import {
  getAdvisoryMatchingConflicts,
  getBasic,
  getNoResponseReviewState,
  getRoundId,
  matchesApplicationSearch,
  canApproveDedicatedQaApplication,
  hasPenaltyRecord,
  hasMatchingEligibleProfilePhotos,
  isIdentityVerifiedApplication,
} from "./utils";

// Isolate tab render crashes so other admin tools remain accessible.
// Errors are logged and shown, never silently swallowed.
class AdminTabErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) {
    console.error("[TwoWeeksAdmin] Tab rendering failed:", this.props.tab, error, info?.componentStack);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="rounded-xl border border-solid border-rose-300 bg-white p-5">
        <h2 className="text-lg font-black text-rose-800">이 관리 메뉴를 표시하는 중 오류가 발생했어요.</h2>
        <p className="mt-2 break-keep text-sm text-zinc-700">다른 관리자 메뉴는 계속 이용할 수 있습니다. 콘솔 오류를 확인해주세요.</p>
        <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md bg-rose-50 p-3 text-xs text-rose-800">{String(this.state.error?.message || "알 수 없는 오류")}</pre>
        <button type="button" onClick={() => this.setState({ error: null })} className="mt-4 rounded-lg border border-solid border-zinc-300 bg-white px-4 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-50">화면 다시 시도</button>
      </div>
    );
  }
}

function AdminLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f1eb] px-5">
      <div className="border border-zinc-200 bg-white px-7 py-6">
        <LoadingSpinner size="lg" tone="dark" className="mx-auto" />
      </div>
    </div>
  );
}

function summarizeMatchSmsResults(results = []) {
  const list = Array.isArray(results) ? results : [results];
  const flat = [];

  list.forEach((item) => {
    if (item?.smsResults?.male) flat.push(item.smsResults.male);
    if (item?.smsResults?.female) flat.push(item.smsResults.female);
  });

  return {
    sent: flat.filter((item) => item?.status === "sent").length,
    failed: flat.filter((item) => item?.status === "failed").length,
    skipped: flat.filter((item) => item?.status === "skipped").length,
  };
}

export default function TwoWeeksAdminPage() {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(null);
  const [adminStreamError, setAdminStreamError] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [focusMatchId, setFocusMatchId] = useState("");

  const [applications, setApplications] = useState([]);
  const [responses, setResponses] = useState([]);
  const [declineReasons, setDeclineReasons] = useState([]);
  const [matches, setMatches] = useState([]);
  const [cafes, setCafes] = useState([]);
  const [managedRounds, setManagedRounds] = useState([]);
  const [marketingReviews, setMarketingReviews] = useState([]);
  const [successStories, setSuccessStories] = useState([]);

  const [keyword, setKeyword] = useState("");
  const [roundFilter, setRoundFilter] = useState("all");
  const [genderFilter, setGenderFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState("all");
  const [operationFilter, setOperationFilter] = useState("all");
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [busyId, setBusyId] = useState("");
  const [creatingDummy, setCreatingDummy] = useState(false);
  const [deletingDummy, setDeletingDummy] = useState(false);
  const [resettingTests, setResettingTests] = useState(false);
  const [testResetPhone, setTestResetPhone] = useState("all");
  const [startingQaSignup, setStartingQaSignup] = useState(false);
  const [qaSignupError, setQaSignupError] = useState("");

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user || null);
      // Never retain a previous admin permission while a different account
      // is being checked (including account switching from the login form).
      setIsAdmin(user?.uid ? null : false);

      if (!user?.uid) {
        setIsAdmin(false);
        return;
      }

      try {
        const accessSnap = await getDoc(doc(db, "adminConfig", "access"));
        const accessData = accessSnap.data() || {};
        const allowedUids = Array.isArray(accessData.allowedUids) ? accessData.allowedUids : [];
        const superAdmins = Array.isArray(accessData.superAdmins) ? accessData.superAdmins : [];

        if (!active || auth.currentUser?.uid !== user.uid) return;
        setIsAdmin(
          isAllowedAdminUid(user.uid) ||
            allowedUids.includes(user.uid) ||
            superAdmins.includes(user.uid)
        );
      } catch (error) {
        console.error("[TwoWeeksAdmin] access load error:", error);
        if (active && auth.currentUser?.uid === user.uid) setIsAdmin(isAllowedAdminUid(user.uid));
      }
    });

    return () => { active = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!isAdmin) return undefined;

    return subscribeTwoWeeksAdminData({
      onApplications: setApplications,
      onResponses: setResponses,
      onMatches: setMatches,
      onDeclineReasons: setDeclineReasons,
      onError: setAdminStreamError,
    });
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    return subscribeCafeCandidates(setCafes);
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    return subscribeTwoWeeksRounds(setManagedRounds);
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    return subscribeTwoWeeksMarketingStories({
      onReviews: setMarketingReviews,
      onStories: setSuccessStories,
    });
  }, [isAdmin]);

  const rounds = useMemo(() => {
    const applicationRoundIds = applications.map((item) => getRoundId(item)).filter(Boolean);
    const managedRoundIds = managedRounds.map((item) => item.id).filter(Boolean);
    return Array.from(new Set([...managedRoundIds, ...applicationRoundIds])).sort();
  }, [applications, managedRounds]);



  const handleSendScheduleReminder = async (match) => {
    if (!match?.id) return;

    if (!confirm("일정 선택 리마인드 문자를 발송할까요?")) return;

    setBusyId(`scheduleReminder:${match.id}`);

    try {
      const results = await sendScheduleReminderSms({
        match,
        adminUid: firebaseUser?.uid || "",
      });

      const sent = results.filter((item) => item.status === "sent").length;
      const failed = results.filter((item) => item.status === "failed").length;
      const skipped = results.filter((item) => item.status === "skipped").length;

      alert(`리마인드 문자 발송 ${sent}건 / 실패 ${failed}건 / 제외 ${skipped}건`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] schedule reminder error:", error);
      alert(error?.message || "리마인드 문자 발송 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleResolveMeetingSupport = async (matchId, reportKey) => {
    if (!matchId || !reportKey || !confirm("이 만남 지원 요청을 확인 처리할까요? 실제 고객 대응을 완료한 뒤 눌러주세요.")) return;
    setBusyId(`resolveSupport:${matchId}:${reportKey}`);
    try {
      const fn = httpsCallable(getFunctions(undefined, "asia-northeast3"), "resolveTwoWeeksMeetingSupport");
      await fn({matchId, reportKey});
      alert("지원 요청을 확인 처리했습니다.");
    } catch(error) {
      console.error("[TwoWeeksAdmin] support resolve error:",error);
      alert(error?.message || "지원 요청 처리 중 오류가 발생했습니다.");
    } finally {setBusyId("");}
  };

  const handleSetQaMeetingTime = async (match, kstDateTime) => {
    if (!match?.id || !kstDateTime) return;
    if (!confirm(`테스트 매칭의 만남 일시를 한국시간 ${kstDateTime.replace("T", " ")}로 변경할까요?\n\n확정된 QA 매칭의 일정만 바뀌며, 알림·도착·후기 처리가 시작된 경우 서버에서 거부합니다.`)) return;
    setBusyId(`qaMeetingTime:${match.id}`);
    try {
      const fn = httpsCallable(getFunctions(undefined, "asia-northeast3"), "setTwoWeeksQaMeetingTime");
      const result = (await fn({ matchId: match.id, kstDateTime })).data;
      alert(result?.unchanged ? "이미 같은 일정으로 저장되어 있습니다." : `QA 만남 일시를 ${result?.dateLabel || ""} ${result?.timeLabel || ""}로 변경했습니다. 두 계정 화면을 새로고침해 확인해주세요.`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] QA meeting time update failed:", error);
      alert(error?.message || "QA 일정 변경을 저장하지 못했습니다.");
    } finally { setBusyId(""); }
  };

  const handleConfirmMeetingDeposit = async (match, applicationId, due) => {
    if (!match?.id || !applicationId || !confirm(`은행 입금 내역에서 ${Number(due||0).toLocaleString()}원을 실제로 확인했나요?\n은행 확인 후 승인하면 상대방의 입금 확인 상태에 따라 일정 조율이 시작됩니다.`)) return;
    setBusyId(`meetingDeposit:${match.id}`);
    try {
      const fn=httpsCallable(getFunctions(undefined,"asia-northeast3"),"manageTwoWeeksMeetingDeposit");
      const result=(await fn({action:"confirm_payment",matchId:match.id,applicationId})).data;
      alert(result.scheduleOpened?"입금 확인이 완료되어 일정 조율을 시작합니다. 안내 발송 결과는 일정관리에서 확인해주세요.":"입금 확인을 저장했습니다.");
    } catch(error){alert(error?.message||"보증금 확인 중 오류가 발생했습니다.");}
    finally{setBusyId("");}
  };
  const handleResendFinalMeetingNotice = async (match) => {
    if (!match?.id || !confirm("만남 확정 문자를 두 회원에게 다시 발송할까요? 이전 문자가 전달됐다면 중복 안내될 수 있습니다.")) return;
    setBusyId(`meetingFinalNotice:${match.id}`);
    try {
      const fn = httpsCallable(getFunctions(undefined, "asia-northeast3"), "manageTwoWeeksMeetingDeposit");
      const result = (await fn({action:"resend_final",matchId:match.id})).data;
      alert(`확정 안내 처리 결과: ${(result?.notifications || []).map((entry) => entry.status).join(" / ") || "발송 결과 없음"}`);
    } catch (error) {
      alert(error?.message || "확정 안내 재발송에 실패했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleResendMeetingDeposit = async (match) => {
    if (!match?.id || !confirm("현재 미입금 회원에게 추가 입금 안내 문자를 다시 발송할까요?")) return;
    setBusyId(`meetingDeposit:${match.id}`);
    try {
      const fn=httpsCallable(getFunctions(undefined,"asia-northeast3"),"manageTwoWeeksMeetingDeposit");
      const result=(await fn({action:"resend_notice",matchId:match.id})).data;
      alert(`재안내 결과: 발송 ${(result.notices||[]).filter(x=>x.status==="sent").length}건 · 기타 ${(result.notices||[]).filter(x=>x.status!=="sent").length}건`);
    }catch(error){alert(error?.message||"재안내 요청이 실패했습니다.");}
    finally{setBusyId("");}
  };

  const handleConfirmSchedule = async (match, place) => {
    if (!match?.id) return;

    const placeName = String(place?.placeName || "").trim();
    if (!placeName) {
      alert("장소명을 입력해주세요.");
      return;
    }

    if (!confirm("만남 보증금 조건을 충족한 회원의 일정·장소를 최종 확정할까요? 확정 후 두 회원에게 안내가 발송됩니다.")) return;

    setBusyId(`confirmSchedule:${match.id}`);

    try {
      const result = await confirmMeetingSchedule({
        match,
        place,
        adminUid: firebaseUser?.uid || "",
      });

      if (result?.awaitingDeposit) {
        alert("일정이 잠정 합의됐습니다. 은행 입금 확인 후 최종 만남이 확정됩니다.");
        return;
      }
      const smsList = [result?.smsResults?.male, result?.smsResults?.female].filter(Boolean);
      const sent = smsList.filter((item) => item.status === "sent").length;
      const failed = smsList.filter((item) => item.status === "failed").length;
      const skipped = smsList.filter((item) => item.status === "skipped").length;

      alert(`일정·장소를 확정했습니다. 문자 발송 ${sent}건 / 실패 ${failed}건 / 제외 ${skipped}건`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] confirm schedule error:", error);
      alert(error?.message || "일정·장소 확정 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handlePrepareNextRound = async ({ match, applicationId, mode = "ready" }) => {
    if (!match?.id || !applicationId) return;

    const message =
      mode === "ready"
        ? "해당 회원을 매칭 가능 상태로 전환할까요? 기존 제안/일정 정보는 초기화됩니다."
        : "해당 회원의 매칭을 일시정지할까요? 다시 재개하기 전까지 매칭풀에서 제외됩니다.";

    if (!confirm(message)) return;

    setBusyId(`nextRound:${match.id}:${applicationId}:${mode}`);

    try {
      await prepareNextRoundApplication({
        applicationId,
        match,
        mode,
        adminUid: firebaseUser?.uid || "",
      });

      alert(mode === "ready" ? "매칭 가능 상태로 전환했습니다." : "매칭 일시정지 상태로 처리했습니다.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] next round action error:", error);
      alert(error?.message || "매칭 상태 처리 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleReviewCancellation = async ({ match, action, amount, reason, memo }) => {
    if (!match?.id || busyId) return;
    setBusyId(`cancelReview:${match.id}`);
    try {
      const fn = httpsCallable(getFunctions(undefined,"asia-northeast3"),"resolveTwoWeeksCancellationReview");
      const operationId = `cancelReview_${Date.now()}_${Math.random().toString(36).slice(2,12)}`;
      const {data} = await fn({matchId:match.id,operationId,action,amount,reason,memo});
      alert(data?.alreadyProcessed ? "이미 심사 완료된 취소입니다." : `심사를 완료했습니다. 차감 ${formatWon(data?.deductionAmount || 0)}.`);
    } catch(error) {
      console.error("[TwoWeeksAdmin] cancellation review error",error);
      alert(error?.message?.replace(/^FirebaseError:\s*/i,"") || "차감 심사를 완료하지 못했습니다.");
    } finally { setBusyId(""); }
  };

  const handleReviewPaidOutcome=async(match,decision)=>{
    if(!match?.id || busyId) return;
    const memo=prompt("실제 만남 여부를 판단한 근거를 10자 이상 기록해주세요.","");
    if(memo===null || memo.trim().length<10){if(memo!==null)alert("판정 근거를 10자 이상 입력해주세요.");return;}
    if(!confirm(decision==="met" ? "실제 만남을 확인했나요? 미사용 이용료와 면제권이 이번 건에 1회 소진됩니다." :
      "만남이 성사되지 않았나요? 미사용 이용료는 유지하고 면제 혜택을 복원합니다.")) return;
    setBusyId(`paidOutcome:${match.id}`);
    try {
      const fn=httpsCallable(getFunctions(undefined,"asia-northeast3"),"resolveTwoWeeksMeetingOutcome");
      await fn({matchId:match.id,decision,memo:memo.trim(),operationId:`paidOutcome_${Date.now()}_${Math.random().toString(36).slice(2,12)}`});
      alert("만남 처리 결과를 저장했습니다.");
    }catch(error){alert(error?.message||"만남 결과를 확정하지 못했습니다.");}
    finally{setBusyId("");}
  };

  const handleResolveNoShow = async ({ match, reporterApplicationId, accusedApplicationId, status }) => {
    if (!match?.id || !reporterApplicationId) return;

    const memo = prompt("관리자 처리 메모를 남겨주세요. 고객에게 직접 공개되지는 않습니다.", "");
    if (memo === null) return;

    // New paid-policy cases must be reviewed on the server. Do not invoke the
    // historical client-side male-only no-show debit for these matches.
    if (match.pricingPolicySnapshot?.version === "twoweeks_billing_2026_11_v1") {
      const actualAccused = status === "self_no_show_confirmed" ? reporterApplicationId : accusedApplicationId;
      if (!actualAccused || memo.trim().length < 3) { alert("판정 대상과 처리 사유를 확인해주세요."); return; }
      if (!confirm(status === "evidence_requested" ? "추가 확인 상태로 남기시겠습니까?" :
        "노쇼 판정을 확정할까요? 만남별 보증금 정책과 사용 가능 잔액을 서버에서 다시 확인합니다.")) return;
      setBusyId(`noShow:${match.id}:${reporterApplicationId}:${status}`);
      try {
        const fn=httpsCallable(getFunctions(undefined,"asia-northeast3"),"resolveTwoWeeksNoShowReview");
        await fn({matchId:match.id,reporterApplicationId,accusedApplicationId:actualAccused,
          status,memo,operationId:`noshow_${Date.now()}_${Math.random().toString(36).slice(2,12)}`});
        alert("관리자 판정을 저장했습니다.");
      } catch(error) { alert(error?.message || "노쇼 판정에 실패했습니다."); }
      finally { setBusyId(""); }
      return;
    }

    const penaltyApplicationId = status === "self_no_show_confirmed"
      ? reporterApplicationId
      : accusedApplicationId || reporterApplicationId;
    const penaltyApplication = applications.find((item) => item.id === penaltyApplicationId);
    const penaltyDepositAmount = getDepositRequiredBalance(penaltyApplication?.deposit || {});
    const penaltyDepositWaived = isDepositWaived(penaltyApplication?.deposit || {});
    const messageMap = {
      no_show_confirmed: penaltyDepositWaived
        ? "노쇼로 확정할까요? 만남 보증금 차감은 없고 다음 1회차 매칭 제한이 적용됩니다."
        : `노쇼로 확정할까요? 대상 회원에게 설정된 만남 보증금 ${formatWon(penaltyDepositAmount)}이 전액 차감되고, 다음 매칭 전 같은 금액의 추가 예치가 필요 상태로 전환됩니다.`,
      self_no_show_confirmed: penaltyDepositWaived
        ? "본인 불참으로 확정할까요? 만남 보증금 차감은 없고 다음 1회차 매칭 제한이 적용됩니다."
        : `본인 불참으로 확정할까요? 설정된 만남 보증금 ${formatWon(penaltyDepositAmount)}이 전액 차감되고, 다음 매칭 전 같은 금액의 추가 예치가 필요 상태로 전환됩니다.`,
      evidence_requested: "추가 확인 필요 상태로 표시할까요?",
      no_show_dismissed: "노쇼 아님으로 기각 처리할까요?",
      no_penalty_rematch: "신고자를 불이익 없이 재매칭 가능 상태로 전환할까요?",
    };

    if (!confirm(messageMap[status] || "노쇼/불참 검토 상태를 저장할까요?")) return;

    const isConfirmedNoShow = status === "no_show_confirmed" || status === "self_no_show_confirmed";
    const requireDepositAfterNoShow = isConfirmedNoShow && penaltyDepositWaived
      ? confirm("이 면제회원을 다음 이용부터 만남 보증금 필수회원으로 전환할까요?\n취소하면 면제 상태는 유지하고 계정 제재만 적용합니다.")
      : false;

    setBusyId(`noShow:${match.id}:${reporterApplicationId}:${status}`);

    try {
      await resolveNoShowReview({
        match,
        reporterApplicationId,
        accusedApplicationId,
        status,
        memo,
        adminUid: firebaseUser?.uid || "",
        requireDepositAfterNoShow,
      });

      alert(isConfirmedNoShow
        ? penaltyDepositWaived
          ? `노쇼/불참 제재를 저장했습니다.${requireDepositAfterNoShow ? " 만남 보증금 필수회원으로 전환했습니다." : " 만남 보증금 면제는 유지됩니다."}`
          : "노쇼/불참 확정 처리와 만남 보증금 차감·추가 예치 안내를 저장했습니다."
        : "노쇼/불참 검토 상태를 저장했습니다.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] no-show review error:", error);
      alert(error?.message || "노쇼/불참 처리 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleManageSanction = async (payload = {}) => {
    if (!payload.applicationId) return null;
    setBusyId(`sanction:${payload.applicationId}`);
    try {
      return await manageMemberSanction(payload);
    } finally {
      setBusyId("");
    }
  };

  const handleSendDepositTopUpReminder = async (application) => {
    if (!application?.id) return;
    if (!confirm("다음 매칭 전 추가 예치 안내 문자를 발송할까요?")) return;

    setBusyId(application.id);
    try {
      const result = await sendDepositTopUpReminderSms(application, firebaseUser?.uid || "");
      const statusText = result?.sms?.status === "sent" ? "문자를 발송했습니다." : "문자 발송 상태를 확인해주세요.";
      alert(`추가 예치 ${Number(result?.requiredAmount || 0).toLocaleString()}원 안내를 저장했습니다. ${statusText}`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] top-up reminder error:", error);
      alert(error?.message || "추가 예치 안내 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleSendInitialDepositReminder = async (application) => {
    if (!application?.id) return;
    if (!confirm("이 회원에게 현재 매칭의 입금 안내 문자를 다시 발송할까요?")) return;

    setBusyId(application.id);
    try {
      const result = await sendInitialDepositReminderSms(application, firebaseUser?.uid || "");
      if (result?.sms?.status === "sent") {
        alert(`만남 보증금 재안내 문자를 발송했습니다. 누적 발송 ${Number(result?.reminderCount || 0)}회`);
      } else {
        alert(`문자가 발송되지 않았습니다. 상태: ${result?.sms?.reason || result?.sms?.errorMessage || "확인 필요"}`);
      }
    } catch (error) {
      console.error("[TwoWeeksAdmin] initial deposit reminder error:", error);
      alert(error?.message || "만남 보증금 재안내 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleConfirmDepositTopUp = async (application) => {
    if (!application?.id) return;
    if (!confirm("추가 만남 보증금 입금을 확인하고 다음 매칭 가능 상태로 전환할까요?")) return;

    setBusyId(application.id);
    try {
      const result = await confirmDepositTopUp(application, firebaseUser?.uid || "");
      alert(`추가 예치 ${Number(result?.requiredAmount || 0).toLocaleString()}원 확인 완료. 다음 매칭 참여 가능 상태로 전환했습니다.`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] top-up confirm error:", error);
      alert(error?.message || "추가 만남 보증금 확인 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleCompleteDepositRefund = async (application) => {
    if (!application?.id) return;

    const request = application?.deposit?.refundRequest || {};
    const amount = Number(request.requestedAmount || application?.deposit?.balance || 0);
    const bankLine = [request.bankName, request.accountNumber, request.accountHolder].filter(Boolean).join(" / ");

    if (!confirm(`실제 계좌 송금을 완료했나요?\n\n반환액: ${amount.toLocaleString()}원\n계좌: ${bankLine || "계좌정보 확인 필요"}\n\n확인 후 만남 보증금 잔액이 0원으로 처리되고 고객에게 완료 문자가 발송됩니다.`)) return;

    setBusyId(`depositRefund:${application.id}`);
    try {
      const result = await completeDepositRefund(application);
      const statusText = result?.smsStatus === "sent" ? "고객에게 완료 문자도 발송했습니다." : "완료 문자 발송 상태는 신청자 상세에서 확인해주세요.";
      alert(`만남 보증금 ${Number(result?.refundAmount || amount).toLocaleString()}원 반환 완료로 처리했습니다. ${statusText}`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] deposit refund complete error:", error);
      alert(error?.message || "만남 보증금 반환 완료 처리 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleSeedDefaultRound = async () => {
    if (!confirm("기본 회차 문서를 생성/갱신할까요?")) return;
    setBusyId("seedRound");

    try {
      await seedDefaultTwoWeeksRound(firebaseUser?.uid || "");
      alert("기본 회차를 생성/갱신했습니다.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] seed round error:", error);
      alert(error?.message || "기본 회차 생성 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleCreateRound = async (payload) => {
    setBusyId("createRound");

    try {
      await createTwoWeeksRound({ payload, adminUid: firebaseUser?.uid || "" });
      alert("회차를 생성했습니다.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] create round error:", error);
      alert(error?.message || "회차 생성 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleUpdateRound = async (roundId, patch) => {
    if (!roundId || !patch) return;
    setBusyId(`round:${roundId}:${patch.status || "update"}`);

    try {
      await updateTwoWeeksRound(roundId, patch, firebaseUser?.uid || "");
    } catch (error) {
      console.error("[TwoWeeksAdmin] update round error:", error);
      alert(error?.message || "회차 수정 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  // Keep the open detail dialog synchronized with the latest Firestore stream.
  // A saved applicant object would otherwise keep showing yesterday's state.
  const currentSelectedApplication = useMemo(() => selectedApplication?.id
    ? applications.find((item) => item.id === selectedApplication.id) || null
    : null, [applications, selectedApplication?.id]);

  const filteredApplications = useMemo(() => {
    const lowered = keyword.trim().toLowerCase();

    return applications.filter((item) => {
      const basic = getBasic(item);

      if (roundFilter !== "all" && getRoundId(item) !== roundFilter) return false;
      if (genderFilter !== "all" && basic.gender !== genderFilter) return false;
      if (reviewFilter !== "all" && String(item.reviewStatus || "pending") !== reviewFilter) return false;
      if (operationFilter !== "all") {
        const operationState = getNoResponseReviewState(item);
        if (operationFilter === "no_response_review" && (item.testMode || item.isDummy || !operationState.isCurrentAdminReview)) return false;
        if (operationFilter === "gift_pending" && item.billingBenefits?.giftVoucher?.status !== "pending") return false;
        if (operationFilter === "fee_refund_pending" && item.billingBenefits?.feeRefundRequest?.status !== "requested") return false;
        if (operationFilter === "other_paused" && (!operationState.isCurrentlyPaused || operationState.isCurrentAdminReview)) return false;
        if (operationFilter === "pool_ready" && !(item.matchingStatus === "not_started" && item.nextRoundStatus === "ready")) return false;
        if (operationFilter === "penalty_history" && (!hasPenaltyRecord(item) || operationState.isCurrentAdminReview)) return false;
      }
      if (!matchesApplicationSearch(item, lowered)) return false;

      return true;
    });
  }, [applications, genderFilter, keyword, operationFilter, reviewFilter, roundFilter]);

  const handleUpdateApplication = async (applicationId, patch) => {
    if (!applicationId || !patch) return false;

    const targetApplication = applications.find((item) => item.id === applicationId);
    const requiresIdentity =
      patch.reviewStatus === "approved" ||
      patch.status === "approved" ||
      ["confirmed", "waived"].includes(patch["deposit.status"]) ||
      patch["deposit.participationEligible"] === true;

    if (requiresIdentity && !isIdentityVerifiedApplication(targetApplication || {})) {
      alert("본인인증이 완료되지 않은 회원은 승인 또는 만남 보증금 확인 처리할 수 없습니다.");
      return false;
    }

    const requiresProfilePhotos =
      patch.reviewStatus === "approved" ||
      patch.status === "approved" ||
      ["not_started", "proposed", "confirmed"].includes(patch.matchingStatus);
    if (requiresProfilePhotos && !hasMatchingEligibleProfilePhotos(targetApplication || {})) {
      alert(`프로필 사진이 최소 ${TWOWEEKS_MIN_PROFILE_PHOTOS}장 등록되어야 승인·매칭 처리할 수 있습니다. 기존 승인 1~2장 회원은 예외입니다.`);
      return false;
    }

    setBusyId(applicationId);

    try {
      let auditedPatch = patch["penaltyStats.lastAdminDecision"]
        ? { ...patch, "penaltyStats.lastAdminDecisionByUid": firebaseUser?.uid || "" }
        : { ...patch };
      if (patch["profileReview.status"] || patch["verificationReview.status"]) {
        auditedPatch = {
          ...auditedPatch,
          "profileReview.reviewedByUid": firebaseUser?.uid || "",
          "verificationReview.reviewedByUid": firebaseUser?.uid || "",
        };
      }

      // 명시적 면제만 관리자 감사 이력이 남는 기존 서버 경로를 사용합니다.
      // 실제 은행 입금 확인은 반드시 현재 매칭 ID를 검증하는 일정관리에서 처리합니다.
      if (auditedPatch["deposit.status"] === "waived" && targetApplication) {
        const fn = httpsCallable(getFunctions(undefined, "asia-northeast3"), "manageTwoWeeksMemberSanction");
        await fn({applicationId,action:"waive_deposit",memo:"운영자 만남 보증금 면제 승인"});
      } else if (auditedPatch["deposit.status"] === "confirmed") {
        throw new Error("만남 보증금 입금 확인은 일정관리의 해당 만남에서 처리해주세요.");
      } else {
        await updateTwoWeeksApplication(applicationId, auditedPatch);
      }
      return true;
    } catch (error) {
      console.error("[TwoWeeksAdmin] update application error:", error);
      alert(error?.message || "저장 중 오류가 발생했습니다.");
      return false;
    } finally {
      setBusyId("");
    }
  };

  const handleApproveWithSms = async (application, depositAmount = null) => {
    if (!application?.id) return;

    setBusyId(application.id);

    try {
      const result = await approveApplicationWithSms(application, firebaseUser?.uid || "", depositAmount);
      alert(result?.sms?.status === "sent"
        ? "프로필 승인과 문자 발송을 완료했습니다."
        : result?.sms?.status === "failed" ? "프로필은 승인됐지만 문자 발송에 실패했습니다." : "프로필을 승인했습니다. 발송할 연락처를 확인해주세요.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] approve sms error:", error);
      alert(error?.message || "승인 문자 발송 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };


  const handleApproveQa = async (application) => {
    if (!application?.id || !canApproveDedicatedQaApplication(application)) return;
    setBusyId(application.id);
    try {
      await approveApplicationsWithoutSms([application], firebaseUser?.uid || "");
      alert("테스트 프로필을 승인했습니다.");
    } catch (error) {
      alert(error?.message || "테스트 프로필 승인 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleCompleteWithSms = async (application, depositAmount = null) => {
    if (!application?.id) return;
    const confirmationText = application.applicationCompletedSms?.status === "failed"
      ? "신청 완료 문자를 다시 발송할까요?"
      : "프로필을 승인하고 신청 완료 문자를 발송할까요?";
    if (!confirm(confirmationText)) return;

    setBusyId(application.id);

    try {
      const result = await completeApplicationWithSms(application, firebaseUser?.uid || "", depositAmount);

      if (result?.skipped) {
        alert("이미 신청완료 처리된 회원입니다. 신청완료 문자는 다시 발송하지 않았습니다.");
        return;
      }

      alert(result?.sms?.status === "sent"
        ? "신청 완료 처리와 문자 발송을 완료했습니다."
        : result?.sms?.status === "failed" ? "신청은 완료됐지만 문자 발송에 실패했습니다. 이 버튼에서 다시 발송할 수 있습니다."
          : "신청을 완료했습니다. 발송할 연락처를 확인해주세요.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] complete sms error:", error);
      alert(error?.message || "신청 완료 문자 발송 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const buildBulkCompletionMessage = (result = {}, { withSms = true } = {}) => {
    const completedCount = result?.completed?.length || 0;
    const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
    const failed = Array.isArray(result?.failed) ? result.failed : [];
    const reasonCounts = skipped.reduce((acc, item) => {
      const reason = item?.reason || "처리 제외";
      acc[reason] = (acc[reason] || 0) + 1;
      return acc;
    }, {});

    const lines = [
      withSms
        ? `${completedCount}명 신청완료 처리 · 문자 발송 ${result.completed.filter((item) => item.sms?.status === "sent").length}명`
        : `${completedCount}명 신청완료 처리했습니다.`,
    ];

    if (withSms && completedCount) {
      const notSent = result.completed.filter((item) => item.sms?.status !== "sent").length;
      if (notSent) lines.push(`문자 미발송 ${notSent}명`);
    }

    const skippedCount = skipped.length;
    if (skippedCount) {
      lines.push(`처리 제외 ${skippedCount}명`);
      Object.entries(reasonCounts).forEach(([reason, count]) => {
        lines.push(`- ${reason}: ${count}명`);
      });
    }

    if (failed.length) {
      lines.push(`오류 ${failed.length}명`);
      failed.slice(0, 5).forEach((item) => {
        lines.push(`- ${item?.name || item?.applicationId || "신청자"}: ${item?.reason || "처리 실패"}`);
      });
    }

    return lines.join("\n");
  };

  const handleBulkCompleteWithSms = async (selectedApplications = []) => {
    if (!selectedApplications.length) return;
    if (!confirm(`${selectedApplications.length}명을 신청완료 처리하고 문자를 발송할까요? 본인인증과 프로필 검토가 끝난 신청자만 처리됩니다.`)) return;

    setBusyId("bulkComplete");

    try {
      const result = await completeApplicationsWithSms(selectedApplications, firebaseUser?.uid || "");
      alert(buildBulkCompletionMessage(result, { withSms: true }));
    } catch (error) {
      console.error("[TwoWeeksAdmin] bulk complete sms error:", error);
      alert(error?.message || "일괄 신청 완료 처리 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleBulkCompleteWithoutSms = async (selectedApplications = []) => {
    if (!selectedApplications.length) return;
    if (!confirm(`${selectedApplications.length}명을 문자 없이 신청완료 처리할까요? 테스트용으로만 사용해주세요.`)) return;

    setBusyId("bulkCompleteNoSms");

    try {
      const result = await completeApplicationsWithoutSms(selectedApplications, firebaseUser?.uid || "");
      alert(buildBulkCompletionMessage(result, { withSms: false }));
    } catch (error) {
      console.error("[TwoWeeksAdmin] bulk complete no sms error:", error);
      alert(error?.message || "문자 없는 신청 완료 처리 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleBulkApproveWithSms = async (selectedApplications = []) => {
    if (!selectedApplications.length) return;
    if (!confirm(`${selectedApplications.length}명의 프로필을 승인하고 승인 안내 문자를 발송할까요? 이용료와 보증금은 양쪽 수락 후 일정 조율 전에 안내합니다.`)) return;

    setBusyId("bulkApprove");

    try {
      const result = await approveApplicationsWithSms(selectedApplications, firebaseUser?.uid || "");
      const sentCount = result.filter((item) => item.sms?.status === "sent").length;
      alert(`${result.length}명 프로필 승인 · 문자 발송 ${sentCount}명 · 미발송 ${result.length - sentCount}명`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] bulk approve sms error:", error);
      alert(error?.message || "일괄 승인 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleBulkApproveWithoutSms = async (selectedApplications = []) => {
    if (!selectedApplications.length) return;
    if (!confirm(`${selectedApplications.length}명을 문자 없이 테스트 승인 처리할까요?`)) return;

    setBusyId("bulkApproveNoSms");

    try {
      const result = await approveApplicationsWithoutSms(selectedApplications, firebaseUser?.uid || "");
      alert(`${result.length}명 테스트 승인 처리했습니다.`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] bulk approve no sms error:", error);
      alert(error?.message || "문자 없는 일괄 승인 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleSendIncompleteSms = async (application, reasonText) => {
    if (!application?.id) return;

    setBusyId(application.id);

    try {
      await sendIncompleteApplicationSms(application, reasonText, firebaseUser?.uid || "");
      alert("정보 보완 문자를 발송했습니다.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] incomplete sms error:", error);
      alert(error?.message || "보완 문자 발송 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleUpdateAdminMatchingMeta = async (applicationId, payload) => {
    return updateTwoWeeksAdminMatchingMeta(applicationId, payload, firebaseUser?.uid || "");
  };

  const handleCreateMatch = async (male, female, score, recommendationNote = "") => {
    const compatibilityConflicts = getAdvisoryMatchingConflicts(score);
    const acknowledgedConflictCodes = compatibilityConflicts.map((item) => item.code).filter(Boolean);

    setBusyId("match");

    try {
      const result = await createTwoWeeksMatch({
        male,
        female,
        acknowledgedConflictCodes,
        companyConfirmationKey: score?.sameCompany?.requiresConfirmation ? score.sameCompany.confirmationKey : "",
        recommendationNote,
        adminUid: firebaseUser?.uid || "",
      });

      const sms = summarizeMatchSmsResults(result);
      const conflictNotice = compatibilityConflicts.length ? ` 확인 사항 ${compatibilityConflicts.length}건을 검토했습니다.` : "";
      alert(`후보 제안을 저장했습니다.${conflictNotice} 문자 발송 ${sms.sent}건${sms.failed ? ` / 실패 ${sms.failed}건` : ""}${sms.skipped ? ` / 건너뜀 ${sms.skipped}건` : ""}`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] create match error:", error);
      alert(error?.message || "매칭 저장 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleBulkCreateMatches = async (pairs) => {
    if (!pairs?.length) return;


    setBusyId("bulkMatch");

    try {
      const result = await createBulkTwoWeeksMatches({
        pairs,
        adminUid: firebaseUser?.uid || "",
      });

      const sms = summarizeMatchSmsResults(result);
      alert(`${result.length}쌍 매칭을 저장했습니다. 문자 발송 ${sms.sent}건${sms.failed ? ` / 실패 ${sms.failed}건` : ""}${sms.skipped ? ` / 건너뜀 ${sms.skipped}건` : ""}`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] bulk match error:", error);
      alert(error?.message || "일괄 매칭 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const qaSignupPhone = TWOWEEKS_TEST_PHONES.includes(testResetPhone) ? testResetPhone : "01000000004";

  const handleFindQaApplication = () => {
    setKeyword(qaSignupPhone);
    setRoundFilter("all");
    setGenderFilter("all");
    setReviewFilter("all");
    setOperationFilter("all");
    setSelectedApplication(null);
    setActiveTab("applications");
  };

  // 테스트 가입 버튼은 페이지 이동만 하지 않습니다. 관리자 권한/QA 토큰 발급/전용
  // 별도 QA Firebase 앱 로그인까지 완료한 뒤 회원가입 화면으로 이동합니다.
  // 원래 관리자 Firebase 앱의 로그인은 유지하며 테스트 UID에 관리자 권한을 주지 않습니다.
  const handleStartQaSignup = async () => {
    if (startingQaSignup) return;
    const phone = qaSignupPhone;
    setStartingQaSignup(true);
    setQaSignupError("");
    let phase = "관리자 로그인 확인";
    try {
      if (typeof auth.authStateReady === "function") await auth.authStateReady();
      const current = auth.currentUser;
      if (!current || current.isAnonymous || (!isAllowedAdminUid(current.uid) && !isAdmin)) {
        throw new Error("현재 Firebase 관리자 로그인이 확인되지 않습니다. 관리자 화면에 다시 로그인해주세요.");
      }
      // 관리자 화면의 세션과 실제 Auth 세션이 일치하는지 확인합니다.
      if (firebaseUser?.uid && firebaseUser.uid !== current.uid) {
        throw new Error("관리자 로그인 계정이 변경됐습니다. 관리자 화면을 새로고침하고 다시 시도해주세요.");
      }
      await current.getIdToken(true);
      phase = "서버 관리자 권한 확인 및 QA 계정 발급";
      const fn = httpsCallable(getFunctions(undefined, "asia-northeast3"), "authorizeTwoWeeksAdminTestSignup");
      const reply = await fn({ phone });
      const token = String(reply?.data?.customToken || "");
      if (reply?.data?.ok !== true || reply?.data?.phone !== phone || !token) {
        throw new Error("테스트 계정 발급 결과가 올바르지 않습니다.");
      }
      phase = "테스트 Firebase 계정 로그인";
      await signInTwoWeeksQa(token, phone);
      window.location.assign(`/2weeks/register?qa=${encodeURIComponent(phone)}`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] QA signup startup failed:", phase, error);
      const code = String(error?.code || "");
      const detail = String(error?.message || "알 수 없는 오류").replace(/^FirebaseError:\s*/i, "");
      setQaSignupError(`${phase} 실패${code ? ` [${code}]` : ""}: ${detail}`);
      setStartingQaSignup(false);
    }
  };

  const handleResetDedicatedTests = async (mode) => {
    if (resettingTests) return;
    // An existing, PortOne-verified real member is NOT a fake OTP/QA identity.
    // Permit only an explicit admin-controlled NEXT ROUND action; never route
    // this number to the destructive test reset Callable or test signup.
    if (testResetPhone === "verified_owner") {
      if (mode !== "matching") {
        alert("실제 본인인증 계정은 가입정보·만남 보증금·기존 매칭 이력을 초기화할 수 없습니다.");
        return;
      }
      // Identify the administrator's OWN existing verified application without
      // publishing a private phone number or application ID in client bundles.
      const ownerApplications = applications.filter((row) =>
        Boolean(firebaseUser?.uid) && row.uid === firebaseUser.uid &&
        row.testMode !== true && row.basic?.phoneVerified === true &&
        row.phoneIdentityVerification?.verified === true &&
        String(row.phoneIdentityVerification?.provider || "").toUpperCase() === "PORTONE"
      );
      if (ownerApplications.length !== 1) {
        alert("현재 관리자 UID와 연결된 실명인증 신청서를 정확히 한 건 찾지 못했습니다. 신청자 목록과 로그인 계정을 확인해주세요.");
        return;
      }
      const application = ownerApplications[0];
      if (!application) {
        alert("본인인증된 기존 신청서를 확인할 수 없습니다. 관리자 신청자 목록을 갱신해주세요.");
        return;
      }
      if (application.matchingStatus === "not_started" && application.nextRoundStatus === "ready" && application.matchingAvailability === "active") {
        alert("이미 매칭풀에 참여 가능한 상태입니다. 매칭보드에서 후보를 확인해주세요.");
        return;
      }
      if (!confirm("내 실명인증 계정을 다음 소개 대기 상태로 전환할까요? 완료된 과거 매칭·만남 보증금·후기 기록은 보존됩니다.")) return;
      setResettingTests(true);
      try {
        // This application belongs to the authenticated admin's own UID.
        // Reuse the server-side owner authorization and closed-match checks;
        // the legacy admin client update did not reconcile completed status.
        const callable = httpsCallable(getFunctions(undefined, "asia-northeast3"), "setTwoWeeksMatchingAvailability");
        const result = await callable({ applicationId: application.id, action: "resume" });
        if (result?.data?.ok !== true || result?.data?.matchingStatus !== "not_started") {
          throw new Error("매칭풀 복귀 상태가 확인되지 않았습니다. 화면을 갱신해 주세요.");
        }
        alert("내 계정을 매칭풀에 복귀시켰습니다. 기존 만남·만남 보증금 기록은 보존됩니다.");
      } catch (error) {
        console.error("[TwoWeeksAdmin] verified owner matching resume error:", error);
        alert(error?.message?.replace(/^FirebaseError:\s*/i, "") || "내 계정 매칭풀 복귀에 실패했습니다.");
      } finally {
        setResettingTests(false);
      }
      return;
    }
    setResettingTests(true);
    try {
      const preview = await resetDedicatedTwoWeeksTestData({ mode, execute: false, phone: testResetPhone });
      const accounts = Array.isArray(preview?.applications) ? preview.applications : [];
      if (!accounts.length) {
        const missing = (preview.missingPhones || []).join(", ");
        const skipped = (preview.skipped || []).map((a) => `${a.phone}: ${a.reason}`).join("\n");
        alert(`안전하게 초기화할 수 있는 테스트 신청서가 없습니다.\n미검색/미대상 번호: ${missing || "없음"}\n${skipped ? `자동 초기화 제외 기록:\n${skipped}` : ""}\n과거 테스트 기록은 인증/입금/일반회원 연결 여부를 확인해야 합니다.`);
        return;
      }
      const label = mode === "registration" ? "회원가입부터 다시" : "매칭만";
      const summary = accounts.map((a) => `${a.phone} (${a.gender === "female" ? "여" : "남"})`).join("\n");
      const legacyNote = (preview.legacyPhones || []).length ? `\n레거시 테스트 후보: ${(preview.legacyPhones || []).join(", ")} (매칭 기록만 초기화 가능)` : "";
      const preservedOwnerNote = preview.preservedOwnerMatches ? `\n테스트 대상 외 신청자와 연결된 종료 매칭 ${preview.preservedOwnerMatches}건은 삭제하지 않고 이력을 보존합니다.` : "";
      const replayNote = preview.replayableOwnerPairs ? `\n관리자 본인↔테스트 계정 재매칭 허용 ${preview.replayableOwnerPairs}쌍 (이력 보존)` : "";
      const skippedNote = (preview.skipped || []).length ? `\n안전조건 미충족으로 제외: ${(preview.skipped || []).map((a) => `${a.phone}: ${a.reason}`).join(" / ")}` : "";
      const missingNote = (preview.missingPhones || []).length ? `\n초기화 대상에 없음: ${(preview.missingPhones || []).join(", ")}` : "";
      if (!confirm(`[테스트 신청자 전용 / ${label}]\n\n대상 ${accounts.length}명:\n${summary}\n초기화 매칭 ${preview.matches || 0}건${preservedOwnerNote}${replayNote}${legacyNote}${skippedNote}${missingNote}\n\n${mode === "matching" ? "테스트 신청서의 만남 보증금 원장과 가입정보는 그대로 두고 매칭 기록만 초기화합니다. 일반 회원 연결·환급·차감 기록은 보호합니다." : "만남 보증금 이력이나 일반 회원 연결 기록이 있으면 가입정보 삭제는 차단됩니다."}\n${mode === "registration" ? "신청서와 테스트 사진도 삭제되어 가입부터 다시 해야 합니다." : "프로필과 승인 기록은 유지하고, 다시 매칭 대기로 돌립니다."}\n\n정말 초기화할까요?`)) return;
      const result = await resetDedicatedTwoWeeksTestData({ mode, execute: true, phone: testResetPhone });
      if (!result.ok) {
        alert(result.storageError || "일부 정리가 완료되지 않았습니다. 관리자 로그를 확인해주세요.");
        return;
      }
      alert(`${accounts.length}명 테스트 매칭 상태를 초기화했습니다. 테스트 전용 매칭 ${result.matches || 0}건 정리, 테스트 대상 외 신청자와 연결된 종료 매칭 ${result.preservedOwnerMatches || 0}건 보존.${result.replayableOwnerPairs ? ` 본인↔테스트 계정 ${result.replayableOwnerPairs}쌍 재매칭 가능.` : ""} 화면을 새로고침해주세요.`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] test reset failed:", error);
      alert(error?.message?.replace(/^FirebaseError:\s*/i, "") || "테스트 초기화에 실패했습니다.");
    } finally {
      setResettingTests(false);
    }
  };

  const handleCreateDummy = async () => {
    setCreatingDummy(true);

    try {
      await createDummyApplications({
        count: 5,
        existingCount: applications.length,
        adminUid: firebaseUser?.uid || "",
      });
    } catch (error) {
      console.error("[TwoWeeksAdmin] dummy create error:", error);
      alert(error?.message || "더미 신청자 생성 중 오류가 발생했습니다.");
    } finally {
      setCreatingDummy(false);
    }
  };

  const handleSeedDefaultCafes = async () => {
    if (!confirm("기본 및 신규 카페 후보를 불러올까요? 등록된 동일 지역/카페명은 건너뛰며 신규 카페는 확인 전 비노출됩니다.")) return;

    setBusyId("cafe:seed");

    try {
      const result = await seedDefaultCafeCandidates(firebaseUser?.uid || "");
      alert(result?.created ? `신규 카페 후보 ${result.created}개를 추가했습니다. 영업 및 좌석 상태 확인 후 노출하세요.` : "기존 후보가 이미 등록돼 있어 신규 추가 0개입니다. 카페 목록의 상태·필터를 확인해주세요.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] seed cafes error:", error);
      alert(error?.message || "기본 카페 후보 추가 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleCreateCafe = async (payload) => {
    setBusyId("cafe:create");

    try {
      await createCafeCandidate(payload, firebaseUser?.uid || "");
      alert("카페 후보를 추가했습니다.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] create cafe error:", error);
      alert(error?.message || "카페 후보 추가 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleUpdateCafe = async (cafeId, payload) => {
    setBusyId(`cafe:update:${cafeId}`);

    try {
      await updateCafeCandidate(cafeId, payload, firebaseUser?.uid || "");
    } catch (error) {
      console.error("[TwoWeeksAdmin] update cafe error:", error);
      alert(error?.message || "카페 후보 수정 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleDeleteCafe = async (cafeId) => {
    if (!confirm("이 카페 후보를 삭제할까요? 고객 화면에서 바로 제외됩니다.")) return;

    setBusyId(`cafe:delete:${cafeId}`);

    try {
      await deleteCafeCandidate(cafeId);
      alert("카페 후보를 삭제했습니다.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] delete cafe error:", error);
      alert(error?.message || "카페 후보 삭제 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleMarkAllCafeNeedCheck = async () => {
    if (!confirm("전체 카페 후보를 확인 필요 상태로 바꿀까요?")) return;

    setBusyId("cafe:needCheck");

    try {
      const result = await markAllCafeCandidatesNeedCheck(firebaseUser?.uid || "");
      alert(`${result?.count || 0}개 카페 후보를 확인 필요 상태로 변경했습니다.`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] mark cafe need check error:", error);
      alert(error?.message || "전체 확인 필요 처리 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const handleDeleteDummy = async () => {
    const dummyCount = applications.filter((item) => item.isDummy || item.source === "twoweeks_admin_dummy").length;

    if (!dummyCount) return;
    if (!confirm(`더미 신청자 ${dummyCount}명을 삭제할까요?`)) return;

    setDeletingDummy(true);

    try {
      const deletedCount = await deleteDummyApplications(applications);
      alert(`더미 신청자 ${deletedCount}명을 삭제했습니다.`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] dummy delete error:", error);
      alert(error?.message || "더미데이터 삭제 중 오류가 발생했습니다.");
    } finally {
      setDeletingDummy(false);
    }
  };

  const handleModerateMarketingContent = async ({ type, item, action, publicContent = "" }) => {
    if (!item?.id) return;
    const label = action === "publish" ? "익명 공개" : "공개 내리기";
    if (action === "publish" && String(publicContent).trim().length < 10) {
      return alert("공개용 문구를 10자 이상 입력해주세요.");
    }
    if (!confirm(`${label} 처리할까요?`)) return;
    setBusyId(`marketing:${type}:${item.id}`);
    try {
      await moderateTwoWeeksMarketingContent({ type, contentId: item.id, action, publicContent });
      alert(action === "publish" ? "익명 공개했습니다." : "공개를 내렸습니다.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] marketing content moderation error:", error);
      alert(error?.message?.replace(/^FirebaseError:\s*/i, "") || "후기 처리 중 오류가 발생했습니다.");
    } finally {
      setBusyId("");
    }
  };

  const openMatchFromBoard = (tab, matchId = "") => {
    setFocusMatchId(matchId);
    setActiveTab(tab);
  };

  const navigateToTodayTask = (tab, taskKey) => {
    // Do not inherit filters from a previous admin search. Otherwise the count
    // and displayed members can disagree even though the data is identical.
    if (taskKey === "noResponseReview" || taskKey === "giftVoucher" || taskKey === "feeRefund") {
      setKeyword("");
      setRoundFilter("all");
      setGenderFilter("all");
      setReviewFilter("all");
      setOperationFilter(taskKey === "giftVoucher" ? "gift_pending" : taskKey === "feeRefund" ? "fee_refund_pending" : "no_response_review");
      setSelectedApplication(null);
    }
    setActiveTab(tab);
  };

  if (isAdmin === null) return <AdminLoading />;
  if (!isAdmin) return <AdminSignIn firebaseUser={firebaseUser} />;

  return (
    <div className="tw-admin min-h-screen bg-[#f4f1eb] text-zinc-950">
      <AdminHeader activeTab={activeTab} onChangeTab={setActiveTab} />

      <main className="mx-auto grid w-full max-w-[1440px] gap-4 px-3 py-4 sm:px-5 lg:px-8">
        {adminStreamError ? (
          <div role="alert" className="rounded-lg border border-solid border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <strong>관리자 데이터 일부를 불러오지 못했어요.</strong>
            <span className="ml-2">{adminStreamError.source} · {adminStreamError.code}</span>
            <p className="mt-1 break-keep text-xs">목록이 비어 보여도 데이터가 삭제된 것은 아닐 수 있습니다. 접속 권한과 네트워크를 확인해주세요.</p>
            <button type="button" onClick={() => window.location.reload()} className="mt-2 rounded-md border border-solid border-amber-500 bg-white px-3 py-1.5 text-xs font-bold">다시 연결하기</button>
          </div>
        ) : null}
        <AdminTabErrorBoundary key={activeTab} tab={activeTab}>
        {["applications", "review"].includes(activeTab) ? (
          <FilterBar
            keyword={keyword}
            setKeyword={setKeyword}
            roundFilter={roundFilter}
            setRoundFilter={setRoundFilter}
            genderFilter={genderFilter}
            setGenderFilter={setGenderFilter}
            reviewFilter={reviewFilter}
            setReviewFilter={setReviewFilter}
            operationFilter={operationFilter}
            setOperationFilter={setOperationFilter}
            rounds={rounds}
          />
        ) : null}

        {activeTab === "overview" ? <TodayWorkTab applications={applications} matches={matches} responses={responses} onNavigate={navigateToTodayTask} onOpenMatch={openMatchFromBoard} /> : null}

        {activeTab === "tools" ? (
          <OverviewTab
            applications={applications}
            responses={responses}
            matches={matches}
            onCreateDummy={handleCreateDummy}
            onDeleteDummy={handleDeleteDummy}
            creatingDummy={creatingDummy}
            deletingDummy={deletingDummy}
            resettingTests={resettingTests}
            onResetDedicatedTests={handleResetDedicatedTests}
            testResetPhone={testResetPhone}
            onChangeTestResetPhone={setTestResetPhone}
            onStartQaSignup={handleStartQaSignup}
            onFindQaApplication={handleFindQaApplication}
            qaSignupPhone={qaSignupPhone}
            firestoreProjectId={db.app.options.projectId}
            startingQaSignup={startingQaSignup}
            qaSignupError={qaSignupError}
          />
        ) : null}

        {activeTab === "applications" ? (
          <ApplicationsTab
            applications={filteredApplications}
            selectedApplication={currentSelectedApplication}
            setSelectedApplication={setSelectedApplication}
            onNavigate={setActiveTab}
            onUpdate={handleUpdateApplication}
            onUpdateAdminMatchingMeta={handleUpdateAdminMatchingMeta}
            onApproveWithSms={handleApproveWithSms}
            onCompleteWithSms={handleCompleteWithSms}
            onSendIncompleteSms={handleSendIncompleteSms}
            onSendInitialDepositReminder={handleSendInitialDepositReminder}
            onSendDepositTopUpReminder={handleSendDepositTopUpReminder}
            onConfirmDepositTopUp={handleConfirmDepositTopUp}
            onCompleteDepositRefund={handleCompleteDepositRefund}
            onManageSanction={handleManageSanction}
            onLoadSanctionHistory={getMemberSanctionHistory}
            onApproveQa={handleApproveQa}
            onBulkApproveWithSms={handleBulkApproveWithSms}
            onBulkApproveWithoutSms={handleBulkApproveWithoutSms}
            onBulkCompleteWithSms={handleBulkCompleteWithSms}
            onBulkCompleteWithoutSms={handleBulkCompleteWithoutSms}
            busyId={busyId}
          />
        ) : null}

        {activeTab === "review" ? (
          <ReviewTab
            applications={filteredApplications}
            selectedApplication={currentSelectedApplication}
            setSelectedApplication={setSelectedApplication}
            onNavigate={setActiveTab}
            onUpdate={handleUpdateApplication}
            onUpdateAdminMatchingMeta={handleUpdateAdminMatchingMeta}
            onApproveWithSms={handleApproveWithSms}
            onCompleteWithSms={handleCompleteWithSms}
            onSendIncompleteSms={handleSendIncompleteSms}
            onSendInitialDepositReminder={handleSendInitialDepositReminder}
            onSendDepositTopUpReminder={handleSendDepositTopUpReminder}
            onConfirmDepositTopUp={handleConfirmDepositTopUp}
            onCompleteDepositRefund={handleCompleteDepositRefund}
            onManageSanction={handleManageSanction}
            onLoadSanctionHistory={getMemberSanctionHistory}
            onBulkCompleteWithSms={handleBulkCompleteWithSms}
            busyId={busyId}
          />
        ) : null}

        {activeTab === "matching" ? (
          <MatchingTab
            focusMatchId={focusMatchId}
            applications={applications}
            responses={responses}
            declineReasons={declineReasons}
            onOpenMatch={openMatchFromBoard}
            rounds={rounds}
            roundFilter={roundFilter}
            onRoundFilterChange={setRoundFilter}
            matches={matches}
            onCreateMatch={handleCreateMatch}
            onBulkCreateMatches={handleBulkCreateMatches}
            onPrepareNextRound={handlePrepareNextRound}
            busyId={busyId}
          />
        ) : null}

        {activeTab==="experienceReview" && <ExperienceQueue applications={applications} matches={matches}/>}
        {activeTab==="exitAnalysis" && <ExitAnalysis/>}
        {activeTab === "safetyReports" ? <SafetyReportsTab applications={applications}/> : null}
        {activeTab === "marketingAttribution" ? <MarketingAttributionTab /> : null}
        {activeTab === "regionDemand" ? <RegionDemandTab /> : null}
        {activeTab === "homeContent" ? <HomeContentManagementTab /> : null}
        {activeTab === "referralRewards" ? <ReferralRewardsTab /> : null}

        {activeTab === "schedule" ? (
          <ScheduleTab
            focusMatchId={focusMatchId}
            adminUid={firebaseUser?.uid || ""}
            matches={matches}
            applications={applications}
            onSetQaMeetingTime={handleSetQaMeetingTime}
            onConfirmSchedule={handleConfirmSchedule}
            onConfirmDeposit={handleConfirmMeetingDeposit}
            onResendDeposit={handleResendMeetingDeposit}
            onResendFinal={handleResendFinalMeetingNotice}
            onSendReminder={handleSendScheduleReminder}
            onResolveSupport={handleResolveMeetingSupport}
            busyId={busyId}
          />
        ) : null}

        {activeTab === "results" ? (
          <ResultsTab
            focusMatchId={focusMatchId}
            applications={applications}
            responses={responses}
            declineReasons={declineReasons}
            matches={matches}
            onPrepareNextRound={handlePrepareNextRound}
            onResolveNoShow={handleResolveNoShow}
            onReviewCancellation={handleReviewCancellation}
            onReviewPaidOutcome={handleReviewPaidOutcome}
            busyId={busyId}
          />
        ) : null}

        {activeTab === "marketingStories" ? (
          <MarketingStoriesTab
            reviews={marketingReviews}
            stories={successStories}
            onModerate={handleModerateMarketingContent}
            busyId={busyId}
          />
        ) : null}

        {activeTab === "deposit" ? (
          <DepositManagementTab
            applications={applications}
            matches={matches}
            onSendInitialDepositReminder={handleSendInitialDepositReminder}
            onCompleteDepositRefund={handleCompleteDepositRefund}
            busyId={busyId}
          />
        ) : null}

        {activeTab === "rounds" ? (
          <RoundManagementTab
            rounds={managedRounds}
            applications={applications}
            matches={matches}
            onSeedDefaultRound={handleSeedDefaultRound}
            onCreateRound={handleCreateRound}
            onUpdateRound={handleUpdateRound}
            busyId={busyId}
          />
        ) : null}

        {activeTab === "cafes" ? (
          <CafeManagementTab
            cafes={cafes}
            onSeedDefaultCafes={handleSeedDefaultCafes}
            onCreateCafe={handleCreateCafe}
            onUpdateCafe={handleUpdateCafe}
            onDeleteCafe={handleDeleteCafe}
            onMarkAllNeedCheck={handleMarkAllCafeNeedCheck}
            busyId={busyId}
          />
        ) : null}
        </AdminTabErrorBoundary>
      </main>
      <style jsx global>{`
        .tw-admin :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea) {
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          background-color: #fff;
        }
        .tw-admin :is(input, select, textarea):focus-visible { outline: 2px solid #60a5fa; outline-offset: 1px; }
        .tw-admin button[class*="bg-white"],
        .tw-admin button[class*="bg-zinc-100"],
        .tw-admin button[class*="bg-zinc-50"] {
          border-width: 1px;
          border-style: solid;
          border-color: #cbd5e1;
        }
        .tw-admin :is(table th, table td) { border-bottom: 1px solid #e2e8f0; }
        .tw-admin table thead th { background-color: #f8fafc; }
      `}</style>
    </div>
  );
}
