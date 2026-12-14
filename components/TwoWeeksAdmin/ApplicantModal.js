import AdminWithdrawalControl from "./AdminWithdrawalControl";
import CompanyReviewPanel from "./CompanyReviewPanel";
import MemberSafetyPanel from "./MemberSafetyPanel";
import { useEffect, useRef, useState } from "react";
import { serverTimestamp } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { ActionButton, FieldRow, Section } from "./AdminCommon";
import NoResponseReviewPanel from "./NoResponseReviewPanel";
import { summarizeBillingBenefits } from "./billingBenefitSummary.mjs";
import { COMPANY_SCALE_OPTIONS } from "../TwoWeeksRegister/constants";
import { MATCHING_OPTION_LABELS } from "../TwoWeeksShared/matchingCompatibility";
import {
  TWOWEEKS_DEPOSIT_PRESET_AMOUNTS,
  formatWon,
  getDepositBalance,
  getDepositDeductionPolicy,
  getDepositHistory,
  getDepositPolicySnapshot,
  getDepositRequiredBalance,
  getDepositTopUpRequiredAmount,
} from "../TwoWeeksShared/depositPolicy";
import { getSanctionStatusLabel, isMatchingRestricted } from "../TwoWeeksShared/sanctionPolicy";
import { TWOWEEKS_MIN_PROFILE_PHOTOS } from "../TwoWeeksShared/profilePhotoPolicy";
import {
  formatAgeBirth,
  formatBirthYear,
  formatDate,
  formatPhone,
  formatTimeSlots,
  getBasic,
  getGenderLabel,
  getIdentity,
  getIdentityVerificationLabel,
  getProfilePhotoCount,
  hasLegacyApprovedProfilePhotoException,
  hasMatchingEligibleProfilePhotos,
  getStatusLabel,
  isFullyApprovedApplication,
  canApproveDedicatedQaApplication,
  isIdentityVerifiedApplication,
  normalizeArray,
} from "./utils";

const DEFAULT_ADMIN_MATCHING_RATING = 3;

function normalizeAdminRating(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_ADMIN_MATCHING_RATING;
  return Math.min(5, Math.max(1, Math.round(numeric)));
}

function buildAdminMetaDraft(application = {}) {
  const identity = getIdentity(application);
  const meta = application?.adminMatchingMeta || {};
  return {
    profileAppeal: normalizeAdminRating(meta.profileAppeal),
    conditionCompetitiveness: normalizeAdminRating(meta.conditionCompetitiveness),
    matchingReliability: normalizeAdminRating(meta.matchingReliability),
    companyScaleVerified: meta.companyScaleVerified || (identity.jobCategory === "회사원" ? identity.companyScale || "" : ""),
  };
}

function RatingSelector({ value, onChange, disabled = false }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {[1, 2, 3, 4, 5].map((rating) => (
        <button
          key={rating}
          type="button"
          disabled={disabled}
          onClick={() => onChange(rating)}
          className={`h-9 w-10 border text-sm font-black transition disabled:opacity-50 ${value === rating
              ? "border-orange-600 bg-orange-600 text-white"
              : "border-zinc-200 bg-white text-zinc-600 hover:border-orange-400"
            }`}
        >
          {rating}
        </button>
      ))}
    </div>
  );
}

function getPhotoUrl(photo) {
  if (!photo) return "";
  if (typeof photo === "string") return photo;
  return photo.url || photo.downloadURL || photo.src || photo.previewUrl || "";
}

function getPhotoName(photo, fallback = "") {
  if (!photo || typeof photo === "string") return fallback;
  return photo.name || photo.fileName || photo.originalName || fallback;
}

function getApplicationPhotos(application = {}) {
  const identity = getIdentity(application);
  const photos = [];
  const seen = new Set();

  const pushPhoto = (photo, label) => {
    const url = getPhotoUrl(photo);
    if (!url || seen.has(url)) return;

    seen.add(url);
    photos.push({
      url,
      label,
      name: getPhotoName(photo, label),
      raw: photo,
    });
  };

  pushPhoto(identity.representativePhoto, "대표 사진");

  if (Array.isArray(identity.additionalPhotos)) {
    identity.additionalPhotos.forEach((photo, index) => {
      pushPhoto(photo, `추가 사진 ${index + 1}`);
    });
  }

  if (Array.isArray(identity.photos)) {
    identity.photos.forEach((photo, index) => {
      pushPhoto(photo, `사진 ${index + 1}`);
    });
  }

  if (Array.isArray(application.profilePhotos)) {
    application.profilePhotos.forEach((photo, index) => {
      pushPhoto(photo, `프로필 사진 ${index + 1}`);
    });
  }

  return photos;
}

function PhotoGallery({ photos = [], selectedIndex, onSelect, legacyException = false }) {
  const selectedPhoto = photos[selectedIndex] || photos[0];

  if (!photos.length) {
    return (
      <div className="flex aspect-[4/5] w-full items-center justify-center border border-zinc-200 bg-zinc-50 text-sm font-bold text-zinc-400">
        사진 없음
      </div>
    );
  }

  return (
    <div>
      <div className="overflow-hidden border border-zinc-200 bg-zinc-50">
        <div className="relative aspect-[4/5]">
          <img
            src={selectedPhoto.url}
            alt={selectedPhoto.label || "프로필 사진"}
            className="h-full w-full object-cover"
          />
          <div className="absolute left-3 top-3 rounded bg-black/70 px-2.5 py-1 text-[11px] font-black text-white">
            {selectedPhoto.label || "사진"}
          </div>
          <a
            href={selectedPhoto.url}
            target="_blank"
            rel="noreferrer"
            className="absolute bottom-3 right-3 rounded bg-white/95 px-2.5 py-1 text-[11px] font-black text-zinc-800 shadow hover:bg-white"
          >
            원본 보기
          </a>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="text-xs font-black text-zinc-400">
          등록 사진 {photos.length}장 · {legacyException ? "기존 승인 예외" : `승인 기준 최소 ${TWOWEEKS_MIN_PROFILE_PHOTOS}장`}
        </div>
        <div className="text-xs font-bold text-zinc-500">
          작은 사진을 누르면 위에 크게 표시됩니다.
        </div>
      </div>

      <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-4">
        {photos.map((photo, index) => {
          const active = index === selectedIndex;

          return (
            <button
              key={`${photo.url}_${index}`}
              type="button"
              onClick={() => onSelect(index)}
              className={`group overflow-hidden border bg-zinc-50 transition ${active
                  ? "border-orange-500 ring-2 ring-orange-500/25"
                  : "border-zinc-200 hover:border-zinc-500"
                }`}
              title={photo.label}
            >
              <div className="relative aspect-square">
                <img
                  src={photo.url}
                  alt={photo.label || `사진 ${index + 1}`}
                  className="h-full w-full object-cover"
                />
                <div className={`absolute inset-x-0 bottom-0 px-1 py-1 text-[10px] font-black text-white ${active ? "bg-orange-600" : "bg-black/55 group-hover:bg-black/70"
                  }`}>
                  {index + 1}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FeeRefundStatus({application}) {
  const [busy,setBusy]=useState(false);
  const request=application?.billingBenefits?.feeRefundRequest||{};
  if(request.status!=='requested')return null;
  const decide=async(action)=>{
    if(busy)return;
    const isPaid=action==='approve';
    if(isPaid && !window.confirm(`미사용 이용료 ${formatWon(request.amount||0)}를 실제 계좌로 반환했나요?`))return;
    const memo=window.prompt(isPaid?'실제 환불 내역(은행 확인정보)을 기록해주세요.':'거절 사유를 입력해주세요.','');
    if(memo===null||(isPaid&&memo.trim().length<5))return;
    setBusy(true);
    try {
      const fn=httpsCallable(getFunctions(undefined,'asia-northeast3'),'manageTwoWeeksFeeRefund');
      await fn({action,applicationId:application.id,memo:memo.trim(),manualRefundConfirmed:isPaid,
        operationId:`feeAdmin_${Date.now()}_${Math.random().toString(36).slice(2,10)}`});
      window.alert('환불 검토 기록을 저장했습니다.');
    }catch(error){window.alert(error?.message||'환불 승인에 실패했습니다.');}
    finally{setBusy(false);}
  };
  return <Section title="미사용 이용료 환불" desc="보증금 반환과 별도 처리 · 외부 은행 이체 후 지급 완료를 기록합니다.">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 p-3">
      <span className="text-sm font-semibold text-zinc-800">환불 대기 {formatWon(request.amount||0)}</span>
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={()=>decide('approve')}
          className="rounded-md bg-zinc-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">은행 반환 후 완료</button>
        <button type="button" disabled={busy} onClick={()=>decide('reject')}
          className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50">반려</button>
      </div>
    </div>
  </Section>;
}

function GiftVoucherStatus({applicationId, previewStatus}) {
  const [claim,setClaim]=useState(null);
  const [loading,setLoading]=useState(false);
  useEffect(()=>{
    let live=true;
    if (!applicationId) {setClaim(null);return ()=>{live=false;};}
    setClaim(null);
    const fn=httpsCallable(getFunctions(undefined,"asia-northeast3"),"manageTwoWeeksGiftVoucher");
    fn({action:"get",applicationId}).then(({data})=>{if(live)setClaim(data);})
      .catch(()=>{if(live)setClaim({eligible:false,error:true});});
    return ()=>{live=false;};
  },[applicationId,previewStatus]);
  if (!claim?.eligible && previewStatus!=="pending" && previewStatus!=="paid") return null;
  const pending=claim?.status==="pending";
  const markPaid=async()=>{
    if(loading||!pending) return;
    if(!window.confirm("올리브영 10,000원권을 실제로 구매·발송하셨나요? 발송 완료 기록만 저장합니다."))return;
    const memo=window.prompt("발송 기록(예: 발송일·주문번호 끝자리)","");
    if(memo===null||memo.trim().length<2)return;
    setLoading(true);
    try {
      const fn=httpsCallable(getFunctions(undefined,"asia-northeast3"),"manageTwoWeeksGiftVoucher");
      const result=(await fn({action:"mark_paid",applicationId,memo:memo.trim(),
        operationId:`gift_${Date.now()}_${Math.random().toString(36).slice(2,12)}`})).data;
      if(result.ok)setClaim(prev=>({...prev,status:"paid"}));
    } catch(error) {window.alert(error?.message||"상품권 지급 기록 저장에 실패했습니다.");}
    finally {setLoading(false);}
  };
  return <Section title="첫 만남 상품권" desc="대상 확인 후 운영자가 직접 발송합니다. 자동 발송되지 않습니다.">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-3">
      <div className="text-sm font-semibold text-zinc-800">올리브영 10,000원권 · {claim?.status==="paid"?"지급 완료":pending?"발송 대기":"대상 확인 중"}
        {claim?.sequence ? <span className="ml-2 text-xs text-zinc-500">대상 {claim.sequence}/20</span>:null}
      </div>
      {pending?<button type="button" disabled={loading} onClick={markPaid}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
        {loading?"처리 중...":"실제 발송 후 지급완료"}</button>:null}
    </div>
  </Section>;
}


function AdminDisclosure({ title, hint, children, initialOpen = true }) {
  return <details defaultOpen={initialOpen} className="group rounded-xl border border-solid border-zinc-200 bg-white">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 text-sm font-bold text-zinc-900 hover:bg-zinc-50 [&::-webkit-details-marker]:hidden">
      <span>{title}{hint ? <span className="ml-2 text-xs font-normal text-zinc-500">{hint}</span> : null}</span>
      <span aria-hidden="true" className="text-zinc-400 group-open:rotate-180">⌄</span>
    </summary>
    <div className="grid gap-4 border-t border-solid border-zinc-100 p-3 sm:p-4">{children}</div>
  </details>;
}

function getOperatorNextStep(application = {}, approved = false) {
  if (application?.deposit?.refundRequest?.status === "requested") return "보증금 반환 요청을 확인하세요.";
  if (application?.billingBenefits?.feeRefundRequest?.status === "requested") return "미사용 이용료 환불 요청을 확인하세요.";
  if (application.status === "withdrawn" || application.withdrawal?.status === "completed") return "탈퇴 처리된 회원입니다.";
  if (!approved) return "프로필을 검토하고 승인·보완 여부를 결정하세요.";
  if (application.nextRoundStatus === "admin_review") return "매칭 중단 사유를 확인하고 복귀 여부를 결정하세요.";
  if (application.matchingAvailability === "paused") return "일시정지·제재 사유를 먼저 확인하세요.";
  const current = application.currentProposal || {};
  if (application.matchingStatus === "proposed" || application.matchingStatus === "accepted") return "매칭관리에서 상대방 응답을 확인하세요.";
  if (["mutualAccepted", "confirmed"].includes(String(application.matchingStatus || ""))) return "만남관리에서 입금·일정·현장 진행을 확인하세요.";
  if (application.matchingStatus === "completed") return "만남 결과·피드백과 다음 소개 준비 상태를 확인하세요.";
  if (current.status === "declined" && application.matchingStatus === "declined") return "이전 거절 후 복귀 상태 확인이 필요합니다.";
  if (application.matchingStatus === "not_started" && application.nextRoundStatus === "ready") return "매칭풀 대기 중 · 매칭관리에서 소개할 상대를 선택하세요.";
  return "회원 상태와 기존 매칭 기록을 확인하세요.";
}

export default function ApplicantModal({
  open,
  application,
  onClose,
  onNavigate,
  onUpdate,
  onUpdateAdminMatchingMeta,
  onApproveWithSms,
  onApproveQa,
  onCompleteWithSms,
  onSendIncompleteSms,
  onSendInitialDepositReminder,
  onSendDepositTopUpReminder,
  onConfirmDepositTopUp,
  onCompleteDepositRefund,
  onManageSanction,
  onLoadSanctionHistory,
  busyId,
}) {
  const [reasonText, setReasonText] = useState("프로필 사진 최소 3장, 직업/회사 정보, 인증자료를 다시 확인해주세요.");
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);
  const [adminMetaDraft, setAdminMetaDraft] = useState(() => buildAdminMetaDraft(application));
  const [adminMetaSaving, setAdminMetaSaving] = useState(false);
  const [depositAmountInput, setDepositAmountInput] = useState(() => String(getDepositRequiredBalance(application?.deposit || {})));
  const [sanctionMemo, setSanctionMemo] = useState("");
  const [benefitBusy, setBenefitBusy] = useState(false);
  const [invoicePreview, setInvoicePreview] = useState(null);
  const [invoicePreviewError, setInvoicePreviewError] = useState("");
  const [invoicePreviewLoading, setInvoicePreviewLoading] = useState(false);
  const previewApplicationIdRef = useRef(application?.id || "");
  previewApplicationIdRef.current = application?.id || "";
  useEffect(() => {
    setInvoicePreview(null);
    setInvoicePreviewError("");
  }, [application?.id]);


  const benefitLockRef = useRef(false);
  const pendingBenefitOperationRef = useRef(null);
  const [feeWaiverCount, setFeeWaiverCount] = useState("1");
  const [feeWaiverReason, setFeeWaiverReason] = useState("event");
  const [externalOrderId, setExternalOrderId] = useState("");
  const [sanctionHistory, setSanctionHistory] = useState([]);
  const [sanctionLoading, setSanctionLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setReasonText("프로필 사진 최소 3장, 직업/회사 정보, 인증자료를 다시 확인해주세요.");
      setSelectedPhotoIndex(0);
      setAdminMetaDraft(buildAdminMetaDraft(application));
      setDepositAmountInput(String(getDepositRequiredBalance(application?.deposit || {})));
      setSanctionMemo(application?.sanctionSummary?.lastMemo || "");
      setFeeWaiverCount("1");
      setFeeWaiverReason("event");
      setExternalOrderId("");
      benefitLockRef.current = false;
      pendingBenefitOperationRef.current = null;
      setSanctionLoading(true);
      Promise.resolve(onLoadSanctionHistory?.(application?.id))
        .then((history) => setSanctionHistory(Array.isArray(history) ? history : []))
        .catch((error) => console.error("[TwoWeeksAdmin] sanction history load error:", error))
        .finally(() => setSanctionLoading(false));
    }
  }, [open, application?.id, onLoadSanctionHistory]);

  const saveAdminMatchingMeta = async ({ showMessage = false } = {}) => {
    if (!application?.id || !onUpdateAdminMatchingMeta) return;
    setAdminMetaSaving(true);
    try {
      await onUpdateAdminMatchingMeta(application.id, adminMetaDraft);
      if (showMessage) alert("내부 매칭 평가를 저장했습니다.");
    } catch (error) {
      console.error("[TwoWeeksAdmin] internal matching meta save error:", error);
      if (showMessage) alert(error?.message || "내부 매칭 평가 저장 중 오류가 발생했습니다.");
      throw error;
    } finally {
      setAdminMetaSaving(false);
    }
  };

  const saveMetaThen = async (callback) => {
    try {
      await saveAdminMatchingMeta();
      await callback?.();
    } catch (error) {
      // 저장 실패 시 승인/완료를 이어서 진행하지 않는다.
    }
  };

  const checkBillingPreview = async () => {
    if (!application?.id || invoicePreviewLoading) return;
    const requestedId = application.id;
    setInvoicePreviewLoading(true);
    setInvoicePreview(null);
    setInvoicePreviewError("");
    try {
      const callable = httpsCallable(getFunctions(undefined, "asia-northeast3"), "previewTwoWeeksMeetingBilling");
      const { data } = await callable({applicationId: requestedId});
      if (requestedId !== previewApplicationIdRef.current) return;
      if (data?.applicationId !== requestedId) throw new Error("조회한 회원이 변경되었습니다. 다시 확인해주세요.");
      setInvoicePreview(data);
    } catch (error) {
      if (requestedId === previewApplicationIdRef.current) {
        setInvoicePreviewError(error?.message?.replace(/^FirebaseError:\s*/i, "") || "금액을 확인하지 못했습니다.");
      }
    } finally {
      setInvoicePreviewLoading(false);
    }
  };

  const handleBillingBenefit = async (action, params = {}) => {
    if (!application?.id || benefitLockRef.current) return;
    const labels = {
      grant_fee_waivers: `만남 이용료 ${feeWaiverCount}회 면제 혜택을 지급할까요?`,
      approve_frip: "프립에서 5,000원 결제를 확인했나요? 매칭비와 보증금 혜택이 첫 만남에 각각 1회 적용됩니다.",
      approve_external: `외부 주문 ${externalOrderId.trim()}의 실제 결제 5,000원을 확인했나요?\n승인 시 첫 만남 혜택으로 기록됩니다.`,
      revoke_external: "아직 사용하지 않은 첫 만남 혜택을 해제할까요?",
      recall_external: "외부 결제 취소에 따른 혜택 회수를 기록할까요? 진행 중인 만남과 금전 기록은 자동으로 변경하지 않습니다.",
    };
    if (!window.confirm(labels[action])) return;
    benefitLockRef.current = true;
    setBenefitBusy(true);
    try {
      const signature = JSON.stringify({applicationId:application.id, action, params});
      if (pendingBenefitOperationRef.current?.signature !== signature) {
        pendingBenefitOperationRef.current = {
          signature,
          id: `twbenefit_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
        };
      }
      const operationId = pendingBenefitOperationRef.current.id;
      const fn = httpsCallable(getFunctions(undefined, "asia-northeast3"), "manageTwoWeeksBillingBenefit");
      const result = (await fn({applicationId:application.id, operationId, action, ...params})).data;
      pendingBenefitOperationRef.current = null;
      setInvoicePreview(null);
      window.alert(`${result?.message || "혜택 처리 완료"}\n회원 상세에 곧 반영됩니다.`);
    } catch (error) {
      window.alert(error?.message || "혜택 처리 중 오류가 발생했습니다.");
    } finally {
      benefitLockRef.current = false;
      setBenefitBusy(false);
    }
  };

  if (!open || !application) return null;

  const basic = getBasic(application);
  const identity = getIdentity(application);
  const matchingPreferences = application.matchingPreferences || basic.matchingPreferences || {};
  const consents = application.consents || {};
  const identityVerified = isIdentityVerifiedApplication(application);
  const profilePhotoCount = getProfilePhotoCount(application);
  const legacyPhotoException = hasLegacyApprovedProfilePhotoException(application);
  const profilePhotosReady = hasMatchingEligibleProfilePhotos(application);
  const profileApproved = isFullyApprovedApplication(application);
  const qaApprovalAvailable = onApproveQa && canApproveDedicatedQaApplication(application) && !profileApproved;
  const refundBusy = busyId === `depositRefund:${application.id}`;
  const busy = busyId === application.id || refundBusy;
  const photos = getApplicationPhotos(application);
  const safeSelectedPhotoIndex = Math.min(selectedPhotoIndex, Math.max(photos.length - 1, 0));
  const benefitSummary = summarizeBillingBenefits(application);
  const deposit = application.deposit || {};
  const adminDepositWaived = deposit.policySource === "admin_waiver" && deposit.waived === true;
  const externalBenefit = application.billingBenefits?.externalFirstMeeting || {};
  const externalActive = benefitSummary.externalApproved;
  const fripChecked = externalBenefit.platform === "frip" && externalActive;
  const fripRemaining = Number(fripChecked && externalBenefit.status !== "used" && externalBenefit.revokedForFuture !== true);
  const selectedDepositAmount = Math.round(Number(depositAmountInput));
  const depositAmountValid = Number.isFinite(selectedDepositAmount) && selectedDepositAmount >= 0 && selectedDepositAmount <= 1000000;
  const selectedDepositPolicy = depositAmountValid ? getDepositDeductionPolicy(selectedDepositAmount) : null;
  const depositBalance = getDepositBalance(deposit);
  const depositRequiredBalance = getDepositRequiredBalance(deposit);
  const depositTopUpRequired = getDepositTopUpRequiredAmount(deposit);
  const isDepositTopUpRequired = deposit.status === "topup_required" || deposit.noShowResolution === "deducted_top_up_required";
  const depositStatus = String(deposit.status || "");
  const isInitialDepositPending =
    profileApproved &&
    identityVerified &&
    profilePhotosReady &&
    !["confirmed", "waived", "topup_required", "refund_requested", "refunded", "withdrawn_no_balance"].includes(depositStatus) &&
    depositBalance < depositRequiredBalance;
  const initialReminderSentCount = Number(deposit.initialReminderSentCount || 0);
  const refundRequest = deposit.refundRequest || {};
  const refundPending = refundRequest.status === "requested" || deposit.status === "refund_requested";
  const depositHistory = getDepositHistory(deposit).slice().sort((a, b) => String(b?.createdAtClient || "").localeCompare(String(a?.createdAtClient || "")));
  const sanctionSummary = application.sanctionSummary || {};
  const sanctionBusy = busyId === `sanction:${application.id}`;

  const runSanctionAction = async (action, label) => {
    if (!onManageSanction || !application?.id) return;
    if (!window.confirm(`${label} 처리를 적용할까요? 제재 이력에 기록됩니다.`)) return;
    try {
      await onManageSanction({ applicationId: application.id, action, memo: sanctionMemo });
      const history = await onLoadSanctionHistory?.(application.id);
      setSanctionHistory(Array.isArray(history) ? history : []);
      window.alert(`${label} 처리가 완료되었습니다.`);
    } catch (error) {
      console.error("[TwoWeeksAdmin] sanction action error:", error);
      window.alert(error?.message || "제재 처리 중 오류가 발생했습니다.");
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-black/60 px-3 py-4 backdrop-blur-sm sm:px-6">
      <div className="mx-auto flex h-full max-w-6xl flex-col overflow-hidden border border-zinc-200 bg-[#f4f1eb] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 bg-white px-4 py-4">
          <div>
            <div className="text-xs font-black uppercase tracking-[0.2em] text-orange-600">applicant detail</div>
            <h2 className="mt-1 text-2xl font-black tracking-[-0.05em] text-zinc-950">
              {basic.name || "-"} · {basic.nickname || "-"}
            </h2>
            <p className="mt-1 text-sm font-semibold text-zinc-500">
              {getGenderLabel(basic.gender)} · {formatAgeBirth(application)} · {formatPhone(basic.phone || basic.phoneNormalized)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="border border-zinc-200 border-solid bg-white px-3 py-2 text-xs font-black text-zinc-700 hover:border-zinc-950"
          >
            닫기
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <div className="grid gap-4">
            <div className="rounded-xl border border-solid border-blue-200 bg-blue-50 px-4 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-blue-950">현재 상태 · 다음 작업</h3>
                  <p className="mt-1 text-sm font-medium text-blue-900">{getOperatorNextStep(application, profileApproved)}</p>
                </div>
                <details className="relative max-w-[360px] text-xs text-blue-900">
                  <summary className="cursor-pointer rounded-full border border-solid border-blue-300 bg-white px-2.5 py-1 font-bold" title="운영 순서 안내">? 운영 안내</summary>
                  <div className="mt-2 rounded-lg border border-solid border-blue-200 bg-white p-3 leading-6">
                    승인 → 매칭관리에서 상대 제안 → 양측 수락 후 입금 확인 → 일정·장소 확정 → 만남 후 피드백·정산 순서입니다. 무응답·취소·환불은 해당 검토 메뉴에서 처리하세요.
                  </div>
                </details>
              </div>
              {qaApprovalAvailable && (
                <div className="mt-3">
                  <ActionButton disabled={busy || !identityVerified || !profilePhotosReady} onClick={() => onApproveQa(application)} tone="good">
                    테스트 프로필 승인 · 문자 없음
                  </ActionButton>
                  {(!identityVerified || !profilePhotosReady) && (
                    <p className="mt-1 text-xs font-medium text-blue-900">승인하려면 본인확인과 최소 사진 3장이 필요합니다.</p>
                  )}
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => onNavigate?.("matching")} className="rounded-md border border-solid border-blue-300 bg-white px-3 py-2 text-xs font-bold text-blue-900 hover:bg-blue-100">매칭관리</button>
                <button type="button" onClick={() => onNavigate?.("schedule")} className="rounded-md border border-solid border-blue-300 bg-white px-3 py-2 text-xs font-bold text-blue-900 hover:bg-blue-100">만남관리</button>
                <button type="button" onClick={() => onNavigate?.("results")} className="rounded-md border border-solid border-blue-300 bg-white px-3 py-2 text-xs font-bold text-blue-900 hover:bg-blue-100">결과관리</button>
              </div>
              <div className="mt-3">
                <AdminWithdrawalControl key={application.id} application={application} disabled={Boolean(busyId)} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold text-blue-900">
                <span className="rounded-md bg-white/90 px-2.5 py-1.5">승인 {profileApproved ? "완료" : "대기"}</span>
                <span className="rounded-md bg-white/90 px-2.5 py-1.5">매칭 {getStatusLabel(application.matchingStatus || "not_started")}</span>
                <span className="rounded-md bg-white/90 px-2.5 py-1.5">다음 소개 {getStatusLabel(application.nextRoundStatus || "-")}</span>
                <span className="rounded-md bg-white/90 px-2.5 py-1.5">이용료 면제 {Number(application.billingBenefits?.feeWaivers?.available || 0)}회</span>
              </div>
            </div>
            {!identityVerified ? (
              <div className="border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold leading-6 text-rose-800">
                본인인증이 완료되지 않은 신청자입니다. 본인인증 완료 전에는 승인·만남 보증금 확인·매칭 참여 처리를 할 수 없습니다.
              </div>
            ) : null}
            {!profilePhotosReady ? (
              <div className="border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold leading-6 text-amber-800">
                프로필 사진이 {profilePhotoCount}장 등록되어 있습니다. 최소 {TWOWEEKS_MIN_PROFILE_PHOTOS}장 보완 전에는 승인·신청완료·신규 매칭 처리를 할 수 없습니다.
              </div>
            ) : null}
            {legacyPhotoException ? (
              <div className="border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-bold leading-6 text-blue-800">
                정책 적용 전에 승인된 프로필입니다. 사진 {profilePhotoCount}장 상태로 신청완료·신규 매칭을 진행할 수 있으며, 다음 프로필 수정 시에는 최소 {TWOWEEKS_MIN_PROFILE_PHOTOS}장을 등록해야 합니다.
              </div>
            ) : null}

            <AdminDisclosure key={`profile-${application.id}`} title="프로필·가입정보 전체">
            <Section title="프로필 상세" desc="신청자가 제출한 프로필과 인증자료입니다.">
              <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
                <div>
                  <PhotoGallery
                    photos={photos}
                    selectedIndex={safeSelectedPhotoIndex}
                    onSelect={setSelectedPhotoIndex}
                    legacyException={legacyPhotoException}
                  />

                  {identity.verificationDocument?.url ? (
                    <a
                      href={identity.verificationDocument.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 block border border-zinc-200 bg-white px-3 py-2 text-center text-xs font-black text-zinc-700 hover:border-zinc-950"
                    >
                      인증자료 보기
                    </a>
                  ) : null}
                </div>

                <div className="border border-zinc-200 bg-white px-4">
                  <FieldRow label="이름" value={basic.name} />
                  <FieldRow label="닉네임" value={basic.nickname} />
                  <FieldRow label="출생" value={formatAgeBirth(application)} />
                  <FieldRow label="성별" value={getGenderLabel(basic.gender)} />
                  <FieldRow label="혼인 상태" value={basic.maritalStatus === "single" ? "미혼" : basic.maritalStatus || "-"} />
                  <FieldRow label="연락처" value={formatPhone(basic.phone || basic.phoneNormalized)} />
                  <FieldRow label="본인인증" value={getIdentityVerificationLabel(application)} />
                  <FieldRow label="직업" value={`${identity.jobCategory || "-"} · ${identity.organizationName || "-"}`} />
                  <FieldRow label="학력" value={`${identity.educationLevel || "-"}${identity.schoolName ? ` · ${identity.schoolName}` : ""}`} />
                  {identity.jobCategory === "회사원" ? <FieldRow label="회사 유형(신청)" value={identity.companyScale || "미입력"} /> : null}
                  <FieldRow label="지역" value={normalizeArray(basic.activityAreas).join(" · ")} />
                  <FieldRow label="선호지역" value={basic.preferredArea} />
                  <FieldRow label="가능시간" value={formatTimeSlots(basic.availableTimeSlots)} />
                  <FieldRow label="키" value={basic.height ? `${basic.height}cm` : "-"} />
                  <FieldRow label="소개" value={basic.introduction} />
                  <FieldRow label="더미" value={application.isDummy ? "더미 신청자" : "-"} />
                </div>
              </div>
            </Section>

            <Section title="가입 시 입력한 매칭 조건 전체" desc="매칭 검토에 사용하는 지역·일정·생활조건과 가치관입니다.">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <FieldRow label="결혼 방향" value={MATCHING_OPTION_LABELS.marriagePlan?.[matchingPreferences.marriagePlan] || "-"} />
                <FieldRow label="자녀 계획" value={MATCHING_OPTION_LABELS.childrenPlan?.[matchingPreferences.childrenPlan] || "-"} />
                <FieldRow label="종교" value={MATCHING_OPTION_LABELS.religion?.[matchingPreferences.religion] || "-"} />
                <FieldRow label="상대 종교 선호" value={MATCHING_OPTION_LABELS.religionPreference?.[matchingPreferences.religionPreference] || "-"} />
                <FieldRow label="흡연" value={MATCHING_OPTION_LABELS.smoking?.[matchingPreferences.smoking] || "-"} />
                <FieldRow label="상대 흡연 선호" value={MATCHING_OPTION_LABELS.smokingPreference?.[matchingPreferences.smokingPreference] || "-"} />
                <FieldRow label="음주 빈도" value={MATCHING_OPTION_LABELS.drinkingFrequency?.[matchingPreferences.drinkingFrequency] || "-"} />
                <FieldRow label="MBTI" value={application.profileTraits?.mbti || "-"} />
                <FieldRow label="관심사" value={normalizeArray(application.profileTraits?.interests).join(" · ") || "-"} />
                <FieldRow label="희망 연령" value={matchingPreferences.preferredAgeRange ? `${matchingPreferences.preferredAgeRange.min}~${matchingPreferences.preferredAgeRange.max}세` : "상관없음"} />
                <FieldRow label="상대 음주 선호" value={matchingPreferences.preferredDrinking || "-"} />
                <FieldRow label="선호 스타일" value={normalizeArray(matchingPreferences.preferredStyles).join(" · ") || "-"} />
                <FieldRow label="선호 직업군" value={normalizeArray(matchingPreferences.preferredJobCategories).join(" · ") || "-"} />
                <FieldRow label="추가 희망조건" value={matchingPreferences.additionalPreference || "-"} />
                <FieldRow label="활동지역" value={normalizeArray(basic.activityAreas).join(" · ") || "-"} />
                <FieldRow label="가장 편한 지역" value={basic.preferredArea || "-"} />
                <FieldRow label="가능 일정" value={formatTimeSlots(basic.availableTimeSlots)} />
                <FieldRow label="직업군" value={identity.jobCategory || "-"} />
                <FieldRow label="회사·학교명" value={identity.organizationName || "-"} />
                <FieldRow label="최종학력" value={identity.educationLevel || "-"} />
                <FieldRow label="학교명" value={identity.schoolName || "-"} />
                <FieldRow label="회사 유형" value={identity.companyScale || "해당 없음"} />
              </div>
            </Section>

            <Section title="신청·동의·운영 정보" desc="가입 당시 동의와 현재 운영 상태를 한 화면에서 확인합니다.">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <FieldRow label="신청 ID" value={application.id || "-"} />
                <FieldRow label="회원 UID" value={application.uid || application.ownerUid || "-"} />
                <FieldRow label="회차" value={`${application.roundLabel || "-"} · ${application.roundId || "-"}`} />
                <FieldRow label="신청/검토" value={`${getStatusLabel(application.status)} · ${getStatusLabel(application.reviewStatus)}`} />
                <FieldRow label="매칭/다음 회차" value={`${getStatusLabel(application.matchingStatus)} · ${getStatusLabel(application.nextRoundStatus)}`} />
                <FieldRow label="사진" value={`${profilePhotoCount}장${legacyPhotoException ? " · 기존 승인 예외" : ""}`} />
                <FieldRow label="인증자료" value={identity.verificationDocument?.url ? "제출됨" : "미제출"} />
                <FieldRow label="본인인증" value={getIdentityVerificationLabel(application)} />
                <FieldRow label="개인정보 동의" value={consents.privacy ? "동의" : "미동의"} />
                <FieldRow label="프로필 공개 동의" value={consents.profileContact ? "동의" : "미동의"} />
                <FieldRow label="만남 보증금·노쇼 동의" value={consents.noShowDeposit ? "동의" : "미동의"} />
                <FieldRow label="허위정보 책임 동의" value={consents.falseInfo ? "동의" : "미동의"} />
                <FieldRow label="마케팅 동의" value={consents.marketing ? "동의" : "미동의"} />
                <FieldRow label="신청 시각" value={formatDate(application.createdAtClient || application.createdAt)} />
                <FieldRow label="승인 시각" value={formatDate(application.approvedAtClient || application.approvedAt)} />
                <FieldRow label="최근 변경" value={formatDate(application.updatedAtClient || application.updatedAt)} />
                <FieldRow label="프로필 재검토" value={application.profileReview?.status || "없음"} />
              </div>
            </Section>

            <Section title="마케팅 유입" desc="자동 추적값, 가입자 본인 응답, 추천인 입력은 서로 분리해 표시합니다.">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <FieldRow
                  label="최초 유입"
                  value={application?.marketingAttribution
                    ? `${String(application.marketingAttribution.firstSource || "DIRECT").toUpperCase()}${application.marketingAttribution.firstCampaign ? ` / ${application.marketingAttribution.firstCampaign}` : ""}`
                    : "기록없음"}
                />
                <FieldRow
                  label="마지막 유입"
                  value={application?.marketingAttribution
                    ? `${String(application.marketingAttribution.lastSource || application.marketingAttribution.firstSource || "DIRECT").toUpperCase()}${application.marketingAttribution.lastCampaign ? ` / ${application.marketingAttribution.lastCampaign}` : ""}`
                    : "기록없음"}
                />
                <FieldRow
                  label="본인 응답"
                  value={application?.selfReportedSource
                    ? `${application.selfReportedSource}${application.selfReportedSourceDetail ? ` · ${application.selfReportedSourceDetail}` : ""}`
                    : "미응답"}
                />
                <FieldRow
                  label="추천인"
                  value={application?.referral
                    ? `${application.referral.referrerNameInput || "입력 없음"}${application.referral.referrerPhoneLast4Input ? ` · 뒤 ${application.referral.referrerPhoneLast4Input}` : ""} (${application.referral.status || "none"})`
                    : "기록없음"}
                />
              </div>
            </Section>

            </AdminDisclosure>

            {application?.profileReview?.status === "needs_review" || application?.verificationReview?.status === "needs_review" ? (
              <Section title="프로필 재검토" desc="변경된 사진·직업정보·인증자료는 승인 전까지 다음 매칭에 사용되지 않습니다.">
                <div className="border border-amber-200 bg-amber-50 p-4">
                  <div className="text-sm font-black text-amber-900">재검토 필요</div>
                  <div className="mt-2 text-xs font-semibold leading-6 text-amber-800">
                    변경 항목: {normalizeArray(application?.profileReview?.changedFields).join(" · ") || "직업 인증자료"}<br />
                    요청 시각: {formatDate(application?.profileReview?.requestedAtClient || application?.verificationReview?.submittedAtClient) || "-"}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <ActionButton
                      disabled={busy || !identityVerified || !profilePhotosReady}
                      onClick={async () => {
                        const updated = await onUpdate(application.id, {
                          reviewStatus: "approved",
                          status: "approved",
                          matchingStatus: application?.matchingAvailability === "paused" ? "paused" : "not_started",
                          nextRoundStatus: application?.matchingAvailability === "paused" ? "paused" : "ready",
                          "profileReview.status": "approved",
                          "profileReview.reviewedAt": serverTimestamp(),
                          "profileReview.reviewedAtClient": new Date().toISOString(),
                          "verificationReview.status": "approved",
                          "verificationReview.reviewedAt": serverTimestamp(),
                          "verificationReview.reviewedAtClient": new Date().toISOString(),
                          updatedAt: serverTimestamp(),
                        });
                        if (updated) alert("재검토 승인 완료");
                      }}
                      tone="good"
                    >
                      재검토 승인
                    </ActionButton>
                    <ActionButton
                      disabled={busy}
                      onClick={() => onUpdate(application.id, {
                        reviewStatus: "incomplete",
                        "profileReview.status": "revision_requested",
                        "verificationReview.status": "revision_requested",
                        updatedAt: serverTimestamp(),
                      })}
                      tone="warn"
                    >
                      보완 필요 상태
                    </ActionButton>
                  </div>
                </div>
              </Section>
            ) : null}

            <AdminDisclosure key={`rating-${application.id}`} title="내부 매칭 평가" hint="추천 순서 참고값">
            <Section
              title="내부 매칭 평가"
              desc="관리자만 보는 내부 참고값입니다. 선택하지 않으면 모두 3(보통)으로 적용하며, 후보를 막지 않고 추천 순서에만 작게 반영합니다."
            >
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="border border-zinc-200 bg-white p-4">
                  <div className="text-sm font-black text-zinc-950">프로필 매력도</div>
                  <p className="mt-1 text-xs font-semibold leading-5 text-zinc-400">사진·스타일·첫인상을 종합한 내부 참고값</p>
                  <div className="mt-3">
                    <RatingSelector
                      value={adminMetaDraft.profileAppeal}
                      disabled={adminMetaSaving || busy}
                      onChange={(value) => setAdminMetaDraft((prev) => ({ ...prev, profileAppeal: value }))}
                    />
                  </div>
                </div>

                <div className="border border-zinc-200 bg-white p-4">
                  <div className="text-sm font-black text-zinc-950">조건 경쟁력</div>
                  <p className="mt-1 text-xs font-semibold leading-5 text-zinc-400">직업·회사·학력·나이 등 현재 회원풀 기준 내부 참고값</p>
                  <div className="mt-3">
                    <RatingSelector
                      value={adminMetaDraft.conditionCompetitiveness}
                      disabled={adminMetaSaving || busy}
                      onChange={(value) => setAdminMetaDraft((prev) => ({ ...prev, conditionCompetitiveness: value }))}
                    />
                  </div>
                </div>

                <div className="border border-zinc-200 bg-white p-4">
                  <div className="text-sm font-black text-zinc-950">매칭 신뢰도</div>
                  <p className="mt-1 text-xs font-semibold leading-5 text-zinc-400">인증 충실도·응답성·실제 만남 의사를 종합한 내부 참고값</p>
                  <div className="mt-3">
                    <RatingSelector
                      value={adminMetaDraft.matchingReliability}
                      disabled={adminMetaSaving || busy}
                      onChange={(value) => setAdminMetaDraft((prev) => ({ ...prev, matchingReliability: value }))}
                    />
                  </div>
                </div>

                <div className="border border-zinc-200 bg-white p-4">
                  <div className="text-sm font-black text-zinc-950">회사 유형 확인</div>
                  <p className="mt-1 text-xs font-semibold leading-5 text-zinc-400">
                    {identity.jobCategory === "회사원"
                      ? `신청자 선택: ${identity.companyScale || "미입력"} · 인증자료 확인 후 필요할 때만 수정`
                      : "회사원 회원에게만 적용됩니다."}
                  </p>
                  {identity.jobCategory === "회사원" ? (
                    <select
                      value={adminMetaDraft.companyScaleVerified}
                      disabled={adminMetaSaving || busy}
                      onChange={(event) => setAdminMetaDraft((prev) => ({ ...prev, companyScaleVerified: event.target.value }))}
                      className="mt-3 h-10 w-full border border-zinc-200 bg-white px-3 text-sm font-bold text-zinc-800 outline-none focus:border-zinc-950 disabled:opacity-50"
                    >
                      <option value="">확인 필요</option>
                      {COMPANY_SCALE_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                  ) : (
                    <div className="mt-3 text-sm font-bold text-zinc-400">해당 없음</div>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-zinc-200 bg-zinc-50 p-3">
                <div className="break-keep text-xs font-semibold leading-5 text-zinc-500">
                  기본값은 3 · 점수 차이는 자동매칭 후보를 제외하지 않고 비슷한 밸런스를 우선 보여주는 용도로만 사용합니다.
                </div>
                <ActionButton
                  disabled={adminMetaSaving || busy}
                  onClick={() => saveAdminMatchingMeta({ showMessage: true })}
                  tone="dark"
                >
                  {adminMetaSaving ? "저장 중..." : "내부평가 저장"}
                </ActionButton>
              </div>
            </Section>

            </AdminDisclosure>

            <AdminDisclosure key={`sanction-${application.id}`} title="제재·무응답 기록" hint="정지·복귀 검토">
            <Section title="노쇼·당일취소 관리" desc="행동 기준은 성별과 관계없이 동일하며, 만남 보증금 차감 여부만 회원별 정책을 따릅니다.">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <FieldRow label="노쇼" value={`${Number(sanctionSummary.noShowCount || 0)}회`} />
                <FieldRow label="당일취소" value={`${Number(sanctionSummary.sameDayCancelCount || 0)}회`} />
                <FieldRow label="현재 상태" value={getSanctionStatusLabel(application)} />
                <FieldRow label="제재 종료" value={formatDate(sanctionSummary.restrictedUntil)} />
                <FieldRow label="관리자 보증금 면제" value={adminDepositWaived ? "적용 중" : "미적용"} />
              </div>

              {isMatchingRestricted(application) ? (
                <div className="mt-3 border border-rose-200 bg-rose-50 p-3 text-sm font-black text-rose-800">
                  현재 제재로 매칭 대상에서 제외됩니다. 해제 또는 운영자 예외처리 후 다시 판정됩니다.
                </div>
              ) : null}

              <textarea
                value={sanctionMemo}
                onChange={(event) => setSanctionMemo(event.target.value)}
                rows={3}
                maxLength={500}
                placeholder="운영자 메모 (예: 10/20 무단불참, 질병 증빙 확인)"
                className="mt-4 w-full resize-none border border-zinc-200 bg-white p-3 text-sm font-semibold leading-6 text-zinc-800 outline-none focus:border-zinc-950"
              />

              <div className="mt-3 flex flex-wrap gap-2">
                <ActionButton disabled={busy || sanctionBusy} onClick={() => runSanctionAction("record_no_show", "노쇼 등록")} tone="bad">노쇼 등록</ActionButton>
                <ActionButton disabled={busy || sanctionBusy} onClick={() => runSanctionAction("record_same_day_cancel", "당일취소 등록")} tone="warn">당일취소 등록</ActionButton>
                <ActionButton disabled={busy || sanctionBusy} onClick={() => runSanctionAction("warning", "경고 등록")} tone="warn">경고 등록</ActionButton>
                <ActionButton disabled={busy || sanctionBusy} onClick={() => runSanctionAction("restrict_next_round", "다음 1회차 제한")} tone="bad">다음 1회차 제한</ActionButton>
                <ActionButton disabled={busy || sanctionBusy} onClick={() => runSanctionAction("restrict_30_days", "30일 제한")} tone="bad">30일 제한</ActionButton>
                <ActionButton disabled={busy || sanctionBusy} onClick={() => runSanctionAction("release", "제재 해제")} tone="good">제재 해제</ActionButton>
                <ActionButton disabled={busy || sanctionBusy} onClick={() => runSanctionAction("exception", "운영자 예외")} tone="light">운영자 예외처리</ActionButton>
                <ActionButton disabled={busy || sanctionBusy || adminDepositWaived} onClick={() => runSanctionAction("waive_deposit", "만남 보증금 면제")} tone="light">만남 보증금 면제</ActionButton>
                <ActionButton disabled={busy || sanctionBusy || !adminDepositWaived} onClick={() => runSanctionAction("require_deposit", "관리자 보증금 면제 해제")} tone="light">관리자 보증금 면제 해제</ActionButton>
              </div>

              <div className="mt-4 border border-zinc-200 bg-white">
                <div className="border-b border-zinc-100 px-4 py-3 text-xs font-black text-zinc-500">제재 처리 이력</div>
                {sanctionLoading ? (
                  <div className="px-4 py-5 text-xs font-bold text-zinc-400">불러오는 중...</div>
                ) : sanctionHistory.length ? (
                  <div className="divide-y divide-zinc-100">
                    {sanctionHistory.map((item) => (
                      <div key={item.id} className="grid gap-1 px-4 py-3 text-xs font-semibold text-zinc-600 sm:grid-cols-[150px_1fr_auto]">
                        <div className="font-black text-zinc-900">{item.type || item.action || "처리"}</div>
                        <div>{item.adminMemo || "메모 없음"}{item.matchId ? ` · 매칭 ${item.matchId}` : ""}</div>
                        <div className="text-zinc-400">{formatDate(item.occurredAtClient || item.occurredAt)}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-4 py-5 text-xs font-bold text-zinc-400">등록된 제재 이력이 없습니다.</div>
                )}
              </div>
            </Section>

            <NoResponseReviewPanel application={application} onUpdate={onUpdate} busy={busy} />

            </AdminDisclosure>

            <AdminDisclosure key={`money-${application.id}`} title="이용료·보증금·혜택·정산" hint="필요한 결제·환불 작업">
            <Section title="만남 이용료·가입 혜택" desc="만남 이용료와 보증금은 별도 관리하며, 실제 청구는 상호 수락 후 매칭별로 결정합니다.">
              <div className="rounded-lg border border-solid border-blue-100 bg-blue-50 px-3 py-2 text-xs font-medium leading-6 text-blue-950">
                <b>프립·별도 플랫폼:</b> 외부 결제 5,000원 확인 시 첫 정상 만남 이용료가 처리되고, 첫 만남 보증금이 면제됩니다.
                관리자 이용료 면제권 1회를 추가 지급할 필요는 없습니다. 실제 적용은 매칭별 정책·혜택 승인 상태로 판단하며, 첫 정상 만남 뒤에는 해당 회원의 일반 정책으로 돌아갑니다.
                기존 가입자의 약속된 정책은 유지됩니다.
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="border border-zinc-200 bg-white p-3">
                  <p className="text-xs text-zinc-500">이용료 면제 잔여</p>
                  <p className="mt-1 text-lg font-bold text-zinc-900">{benefitSummary.waivedAvailable}회</p>
                </div>
                <div className="border border-zinc-200 bg-white p-3">
                  <p className="text-xs text-zinc-500">미사용 결제 이용료</p>
                  <p className="mt-1 text-lg font-bold text-zinc-900">{formatWon(application.billingBenefits?.unusedFeeBalance || 0)}</p>
                </div>
                <div className="border border-zinc-200 bg-white p-3">
                  <p className="text-xs text-zinc-500">외부 플랫폼 첫 만남</p>
                  <p className="mt-1 text-sm font-bold text-zinc-900">{benefitSummary.externalStatus}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 rounded-lg bg-zinc-50 p-3 text-xs font-semibold text-zinc-700">
                <span>관리자 면제권 지급 {benefitSummary.waivedGranted === null ? "기록 없음" : `${benefitSummary.waivedGranted}회`}</span>
                <span>사용 {benefitSummary.waivedUsed}회</span>
                <span>잔여 {benefitSummary.waivedAvailable}회</span>
                <span>이용료 입금 기록 {benefitSummary.paymentCount}건 · 사용 기록 {benefitSummary.usedFeeCount}건</span>
                {benefitSummary.reservedSource ? <span className="text-blue-700">현재 만남 이용료 적용 중 ({({external_paid:'별도 플랫폼 결제',admin_waiver:'관리자 면제권',prior_paid:'이전 결제 이용료',new_payment:'신규 입금'})[benefitSummary.reservedSource] || '확인 필요'})</span> : null}
              </div>
              {benefitSummary.feeHistory.length ? <details className="mt-2 rounded-lg border border-solid border-zinc-200 p-3 text-xs text-zinc-700">
                <summary className="cursor-pointer font-bold">최근 이용료 기록 {benefitSummary.feeHistory.length}건 보기</summary>
                <div className="mt-2 grid gap-2">
                  {benefitSummary.feeHistory.map((entry, idx) => <div key={entry.id || idx} className="flex flex-wrap justify-between gap-2 border-t border-zinc-100 pt-2">
                    <span>{({bank_payment:'입금',consumed:'사용 완료',refund:'환불'})[entry.type] || '기록'} · {formatWon(entry.amount)}{entry.matchId ? ` · 매칭 ${entry.matchId.slice(0,8)}` : ''}</span>
                    <span className="text-zinc-500">{entry.at ? String(entry.at).slice(0,10) : '날짜 기록 없음'}</span>
                  </div>)}
                </div>
              </details> : null}
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <div className="border border-zinc-200 bg-white p-3">
                  <p className="text-sm font-bold text-zinc-800">만남 이용료 면제권 지급</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <select aria-label="면제 횟수" value={feeWaiverCount} onChange={(e)=>setFeeWaiverCount(e.target.value)} disabled={benefitBusy} className="h-10 border border-zinc-300 bg-white px-2 text-sm">
                      {[1,2,3].map(n=><option key={n} value={n}>{n}회</option>)}
                    </select>
                    <select aria-label="지급 사유" value={feeWaiverReason} onChange={(e)=>setFeeWaiverReason(e.target.value)} disabled={benefitBusy} className="h-10 border border-zinc-300 bg-white px-2 text-sm">
                      <option value="event">이벤트</option><option value="compensation">고객 보상</option><option value="special">특별 지급</option><option value="other">기타</option>
                    </select>
                    <button type="button" disabled={benefitBusy || !profileApproved} onClick={()=>handleBillingBenefit("grant_fee_waivers",{count:Number(feeWaiverCount),reason:feeWaiverReason})} className="min-h-[40px] rounded-md bg-[#2456a6] px-3 text-sm font-semibold text-white disabled:opacity-50">지급 확정</button>
                  </div>
                </div>
                <div className="border border-zinc-200 bg-white p-3">
                  <label className="flex min-h-10 items-center gap-2 text-sm font-bold text-zinc-800">
                    <input
                      type="checkbox"
                      checked={fripChecked}
                      disabled={benefitBusy || !profileApproved || (externalActive &&
                        (!fripChecked || externalBenefit.status !== "approved"))}
                      onChange={(event) => handleBillingBenefit(event.target.checked ? "approve_frip" : "revoke_external")}
                      className="h-4 w-4"
                    />
                    프립 회원
                  </label>
                  <p className="text-xs font-semibold text-zinc-600">
                    {fripChecked
                      ? `매칭비 혜택 ${fripRemaining}회 · 보증금 면제 ${fripRemaining}회 남음`
                      : "5,000원 선결제 확인 후 체크하면 매칭비와 보증금 혜택이 각각 1회 적용됩니다."}
                  </p>
                  {fripChecked && <p className="mt-1 text-xs text-zinc-600">{benefitSummary.externalStatus}</p>}
                  {externalBenefit.platform && <div className="mt-3 border-t border-zinc-100 pt-3">
                    {externalBenefit.revokedForFuture ? <p className="text-xs text-amber-800">결제 취소·혜택 회수 검토 기록됨 · 향후 혜택 재사용 제한</p> : <button type="button" disabled={benefitBusy} onClick={() => { const memo = window.prompt("외부 결제 취소를 확인한 근거·회수 사유를 입력해주세요."); if (memo?.trim()) handleBillingBenefit("recall_external", {memo:memo.trim()}); }} className="min-h-10 rounded border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-800">결제 취소 · 혜택 회수</button>}
                    <p className="mt-2 text-xs leading-5 text-zinc-500">신규 매칭을 제한하려면 아래 ‘신규 매칭 보류’에서 기간과 사유를 별도로 저장해주세요.</p>
                  </div>}
                  <details className="mt-3 text-xs text-zinc-600">
                    <summary className="cursor-pointer font-semibold">기타 플랫폼 결제 확인</summary>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <input aria-label="외부 주문번호" placeholder="외부 주문번호" value={externalOrderId} onChange={(event) => setExternalOrderId(event.target.value)} disabled={benefitBusy} maxLength={80} className="h-10 min-w-0 flex-1 rounded border border-zinc-300 px-3" />
                      <button type="button" disabled={benefitBusy || !profileApproved || externalActive || externalOrderId.trim().length < 4} onClick={() => handleBillingBenefit("approve_external", {platform: "other", orderId: externalOrderId.trim()})} className="min-h-10 rounded bg-[#2456a6] px-3 font-semibold text-white disabled:opacity-50">결제 승인</button>
                    </div>
                    {externalBenefit.platform !== "frip" && externalBenefit.status === "approved" && (
                      <button type="button" disabled={benefitBusy} onClick={() => handleBillingBenefit("revoke_external")} className="mt-2 rounded border border-zinc-300 px-3 py-2 font-bold">혜택 해제</button>
                    )}
                  </details>
                </div>
              </div>
            </Section>

            <CompanyReviewPanel application={application}/>
            <MemberSafetyPanel application={application}/>
            <FeeRefundStatus application={application} />
            <GiftVoucherStatus applicationId={application?.id} previewStatus={application?.billingBenefits?.giftVoucher?.status} />

            <Section title="매칭 요금 확인" desc="현재 운영 정책과 매칭별 입금 내역을 확인합니다.">
              <button type="button" onClick={checkBillingPreview} disabled={invoicePreviewLoading}
                className="min-h-[40px] rounded-md border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-800">
                {invoicePreviewLoading ? "조회 중..." : "요금 조회"}
              </button>
              {invoicePreviewError ? <p role="alert" className="mt-2 text-sm text-rose-600">{invoicePreviewError}</p> : null}
              {invoicePreview && (
                <div className="mt-3 rounded-lg bg-zinc-50 p-3 text-sm text-zinc-800">
                  {invoicePreview.activeInvoice ? (
                    <p>현재 매칭 입금액 <b>{formatWon(invoicePreview.activeInvoice.totalDue)}</b>
                      {invoicePreview.activeInvoice.status === "confirmed" && " · 확인 완료"}
                    </p>
                  ) : invoicePreview.current ? (
                    <p>다음 매칭 예상 입금액 <b>{formatWon(invoicePreview.current.totalDue)}</b>
                      <span className="text-zinc-500"> · 이용료 {formatWon(invoicePreview.current.feeDue)} · 보증금 부족액 {formatWon(invoicePreview.current.depositDue)}</span>
                    </p>
                  ) : null}
                  {invoicePreview.warning && <p className="mt-1 text-amber-700">{invoicePreview.warning}</p>}
                </div>
              )}
            </Section>

            <Section title="만남 보증금 현황" desc="기본 보증금·입출금 내역을 조회합니다. 실제 청구액은 매칭별 정책과 혜택으로 계산합니다.">
              {benefitSummary.externalApproved ? <div className="mb-3 rounded-md border border-solid border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold leading-5 text-emerald-900">
                별도 플랫폼 첫 만남 보증금 면제: {benefitSummary.externalStatus}. 기존 기본 보증금 설정을 0원으로 변경할 필요는 없습니다.
              </div> : null}
              <div className="mb-4 border border-zinc-300 bg-zinc-50 p-4">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                  <div>
                    <div className="text-sm font-black text-zinc-950">이 회원의 기준 만남 보증금</div>
                    <p className="mt-1 break-keep text-xs font-semibold leading-5 text-zinc-500">
                      현재 운영 정책과 신규 정책의 가상 청구액을 비교합니다. 신규 정책은 남녀 이용료 5,000원, 남성 보증금 20,000원·여성 10,000원입니다.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {TWOWEEKS_DEPOSIT_PRESET_AMOUNTS.map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          disabled={busy}
                          onClick={() => setDepositAmountInput(String(amount))}
                          className={`h-10 border px-4 text-sm font-black transition disabled:opacity-50 ${selectedDepositAmount === amount
                            ? "border-zinc-950 bg-zinc-950 text-white"
                            : "border-zinc-300 bg-white text-zinc-700 hover:border-zinc-950"
                          }`}
                        >
                          {formatWon(amount)}
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDepositAmountInput("0")}
                        className={`h-10 border px-4 text-sm font-black transition disabled:opacity-50 ${selectedDepositAmount === 0
                          ? "border-emerald-700 bg-emerald-700 text-white"
                          : "border-emerald-300 bg-white text-emerald-700 hover:border-emerald-700"
                        }`}
                      >
                        만남 보증금 면제
                      </button>
                    </div>
                  </div>

                  <label className="block w-full max-w-[260px]">
                    <span className="text-xs font-black text-zinc-500">직접 입력</span>
                    <div className="mt-1 flex items-center border border-zinc-300 bg-white px-3 focus-within:border-zinc-950">
                      <input
                        type="number"
                        min="0"
                        max="1000000"
                        step="1000"
                        value={depositAmountInput}
                        disabled={busy}
                        onChange={(event) => setDepositAmountInput(event.target.value)}
                        className="h-11 min-w-0 flex-1 bg-transparent text-right text-base font-black text-zinc-950 outline-none disabled:opacity-50"
                      />
                      <span className="ml-2 text-sm font-bold text-zinc-500">원</span>
                    </div>
                  </label>
                </div>

                {depositAmountValid ? (
                  <div className="mt-3 text-xs font-bold leading-5 text-zinc-500">
                    {selectedDepositAmount === 0
                      ? "만남 보증금 면제 대상 · 차감 및 추가 예치 없음"
                      : `취소 차감 기준 · 확정 전 ${formatWon(selectedDepositPolicy.afterMutualAcceptBeforeScheduleConfirmed.amount)} / 확정 후 ${formatWon(selectedDepositPolicy.afterScheduleConfirmedUntilDayBefore.amount)} / 당일·노쇼 ${formatWon(selectedDepositPolicy.noShow.amount)}`}
                  </div>
                ) : (
                  <div className="mt-3 text-xs font-black text-rose-600">0원 이상 1,000,000원 이하의 금액을 입력해주세요.</div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="border border-zinc-200 bg-white p-3">
                  <div className="text-xs font-bold text-zinc-400">회원 보증금 기록</div>
                  <div className="mt-1 text-xl font-black text-zinc-950">{deposit.status === "waived" && adminDepositWaived ? "관리자 면제" : formatWon(depositRequiredBalance)}</div>
                </div>
                <div className="border border-zinc-200 bg-white p-3">
                  <div className="text-xs font-bold text-zinc-400">현재 잔액</div>
                  <div className="mt-1 text-xl font-black text-zinc-950">{formatWon(depositBalance)}</div>
                </div>
                <div className="border border-zinc-200 bg-white p-3">
                  <div className="text-xs font-bold text-zinc-400">누적 차감</div>
                  <div className="mt-1 text-xl font-black text-rose-600">{formatWon(deposit.totalDeducted || 0)}</div>
                </div>
                <div className={`border p-3 ${depositTopUpRequired > 0 ? "border-rose-200 bg-rose-50" : "border-emerald-200 bg-emerald-50"}`}>
                  <div className={`text-xs font-bold ${isDepositTopUpRequired ? "text-rose-500" : ["confirmed", "waived"].includes(deposit.status) ? "text-emerald-600" : deposit.status === "refund_requested" ? "text-amber-600" : "text-zinc-500"}`}>{isDepositTopUpRequired ? "다음 매칭 추가 필요" : deposit.status === "waived" ? "면제 상태" : deposit.status === "confirmed" ? "추가 필요" : deposit.status === "refund_requested" ? "반환 상태" : deposit.status === "refunded" ? "반환 상태" : "상호 수락 후 안내"}</div>
                  <div className={`mt-1 text-xl font-black ${isDepositTopUpRequired ? "text-rose-700" : ["confirmed", "waived"].includes(deposit.status) ? "text-emerald-700" : deposit.status === "refund_requested" ? "text-amber-700" : "text-zinc-800"}`}>{deposit.status === "waived" ? "면제" : ["refund_requested", "refunded"].includes(deposit.status) ? (deposit.status === "refund_requested" ? "처리중" : "완료") : formatWon(depositTopUpRequired)}</div>
                </div>
              </div>

              {isDepositTopUpRequired ? (
                <div className="mt-3 border border-rose-200 bg-rose-50 p-4">
                  <div className="text-sm font-black text-rose-900">추가 예치 확인 전 다음 매칭 제한</div>
                  <p className="mt-1 break-keep text-xs font-semibold leading-5 text-rose-700">
                    현재 잔액이 기준 만남 보증금 {formatWon(depositRequiredBalance)}보다 부족합니다. 추가 만남 보증금 {formatWon(depositTopUpRequired)} 입금 확인 후 다음 매칭 가능 상태로 전환하세요.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <ActionButton
                      disabled={busy}
                      onClick={() => onSendDepositTopUpReminder?.(application)}
                      tone="warn"
                    >
                      추가 예치 안내문자
                    </ActionButton>
                    <ActionButton
                      disabled={busy}
                      onClick={() => onConfirmDepositTopUp?.(application)}
                      tone="good"
                    >
                      추가 예치 입금확인
                    </ActionButton>
                  </div>
                  {deposit.topUpReminderSentAtClient ? (
                    <div className="mt-2 text-xs font-bold text-rose-500">최근 추가 예치 안내: {formatDate(deposit.topUpReminderSentAtClient)}</div>
                  ) : null}
                </div>
              ) : deposit.status === "waived" ? (
                <div className="mt-3 border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800">
                  {deposit.policySource === "female_default_2026" ? "가입 당시 저장된 보증금 기록입니다." : "보증금 면제 기록이 있습니다."} 실제 입금 필요액은 상호 수락 후 매칭별 요금정책을 확인해주세요.
                </div>
              ) : deposit.status === "confirmed" ? (
                <div className="mt-3 border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800">
                  만남 보증금 기준액이 충족되어 다음 매칭 참여가 가능합니다.
                </div>
              ) : ["refund_requested", "refunded"].includes(deposit.status) ? (
                <div className="mt-3 border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-800">
                  {deposit.status === "refund_requested" ? "만남 보증금 반환 요청 처리 중입니다." : "만남 보증금 반환이 완료되어 현재 잔액은 0원입니다."}
                </div>
              ) : (
                <div className="mt-3 border border-zinc-200 bg-zinc-50 p-4">
                  <div className="text-sm font-bold text-zinc-700">
                    최초 만남 보증금 {formatWon(depositRequiredBalance)} 입금 확인 전입니다.
                  </div>
                  {isInitialDepositPending ? (
                    <>
                      <p className="mt-1 break-keep text-xs font-semibold leading-5 text-zinc-500">
                        프로필 승인 후 먼저 소개를 진행하고, 상호 수락 시 실제 적용 정책과 혜택에 따른 입금 필요액을 확인합니다.
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <ActionButton
                          onClick={() => onSendInitialDepositReminder?.(application)}
                          disabled={busy || application.scheduleStatus !== "deposit_pending"}
                          tone="warn"
                        >
                          입금 재안내
                        </ActionButton>
                        <span className="text-xs font-bold text-zinc-500">
                          발송 {initialReminderSentCount}회
                          {deposit.initialReminderLastSentAtClient
                            ? ` · 최근 ${formatDate(deposit.initialReminderLastSentAtClient)}`
                            : ""}
                        </span>
                      </div>
                    </>
                  ) : !profileApproved ? (
                    <p className="mt-1 text-xs font-semibold text-zinc-500">프로필 승인 완료 후 재안내할 수 있습니다.</p>
                  ) : null}
                </div>
              )}

              {refundPending ? (
                <div className="mt-4 border border-amber-200 bg-amber-50 p-4">
                  <div className="text-sm font-black text-amber-900">만남 보증금 반환 요청 접수</div>
                  <p className="mt-1 break-keep text-xs font-semibold leading-5 text-amber-800">
                    실제 계좌 송금을 완료한 뒤 아래 버튼을 눌러주세요. 완료 처리 시 만남 보증금 잔액은 0원이 되고 고객에게 반환 완료 문자가 발송됩니다.
                  </p>
                  <div className="mt-3 grid gap-2 border border-amber-200 bg-white px-4 py-3 text-xs font-bold text-zinc-700 sm:grid-cols-2 lg:grid-cols-4">
                    <div>반환액 <span className="text-zinc-950">{formatWon(refundRequest.requestedAmount || depositBalance)}</span></div>
                    <div>은행 <span className="text-zinc-950">{refundRequest.bankName || "-"}</span></div>
                    <div>계좌 <span className="text-zinc-950">{refundRequest.accountNumber || "-"}</span></div>
                    <div>예금주 <span className="text-zinc-950">{refundRequest.accountHolder || "-"}</span></div>
                  </div>
                  <div className="mt-2 text-xs font-bold text-amber-700">
                    요청 {formatDate(refundRequest.requestedAtClient)} · 처리기한 {formatDate(refundRequest.dueAtClient)}
                  </div>
                  <div className="mt-3">
                    <ActionButton
                      disabled={busy}
                      onClick={() => onCompleteDepositRefund?.(application)}
                      tone="good"
                    >
                      {refundBusy ? "처리 중..." : "만남 보증금 반환완료"}
                    </ActionButton>
                  </div>
                </div>
              ) : null}

              <div className="mt-4 border border-zinc-200 bg-white">
                <div className="border-b border-zinc-100 px-4 py-3 text-xs font-black text-zinc-500">만남 보증금 입금·차감·반환 히스토리</div>
                {depositHistory.length ? (
                  <div className="divide-y divide-zinc-100">
                    {depositHistory.map((item) => (
                      <div key={item.id || `${item.type}-${item.createdAtClient}`} className="grid gap-1 px-4 py-3 text-xs font-semibold text-zinc-600 sm:grid-cols-[120px_1fr_auto] sm:items-center">
                        <div className="font-black text-zinc-800">{item.type === "deduction" ? "차감" : item.type === "top_up" ? "추가 예치" : item.type === "initial_deposit" ? "최초 예치" : item.type === "deposit_waiver" ? "만남 보증금 면제" : item.type === "required_balance_adjustment" ? "기준 변경" : item.type === "refund_request" ? "반환 요청" : item.type === "refund" ? "반환 완료" : item.type || "만남 보증금"}</div>
                        <div className="break-keep">{item.note || item.reason || "-"}<span className="ml-2 text-zinc-400">잔액 {formatWon(item.balanceAfter || 0)}</span></div>
                        <div className="text-zinc-400">{item.createdAtClient ? formatDate(item.createdAtClient) : "-"}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-4 py-6 text-center text-xs font-bold text-zinc-400">아직 만남 보증금 히스토리가 없습니다.</div>
                )}
              </div>
            </Section>

            </AdminDisclosure>

            <AdminDisclosure key={`actions-${application.id}`} title="승인·보완·운영 상태 변경" hint="필요한 작업만 사용">
            <Section title="신청 완료/보완 문자" desc="신규 회원은 프로필 사진·본인인증·운영자 검토가 끝났을 때 신청 완료 문자를 발송합니다. 필요한 이용료·보증금은 양쪽 수락 후 일정 조율 전에 별도로 안내합니다. 기존 승인 1~2장 회원은 예외입니다.">
              <div className="grid gap-3 lg:grid-cols-[1fr_1.3fr]">
                <div className="border border-zinc-200 bg-white p-3">
                  <div className="mb-3 text-xs font-black text-zinc-400">신청 완료 처리</div>
                  <p className="mb-3 break-keep text-sm font-semibold leading-6 text-zinc-500">
                    프로필 승인과 신청 완료를 처리합니다. 최초 만남 보증금 입금 확인은 여기서 하지 않습니다.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <ActionButton
                      disabled={busy || !identityVerified || !profilePhotosReady || !depositAmountValid}
                      onClick={() => saveMetaThen(() => onCompleteWithSms?.(application, selectedDepositAmount))}
                      tone="good"
                    >
                      {application.applicationCompletedSms?.status === "failed" ? "신청 완료 문자 재발송" : "신청완료 + 문자"}
                    </ActionButton>
                    <ActionButton
                      disabled={busy || !identityVerified || !profilePhotosReady || !depositAmountValid}
                      onClick={() => saveMetaThen(() => onApproveWithSms(application, selectedDepositAmount))}
                      tone="light"
                    >
                      프로필 승인 + 문자
                    </ActionButton>
                  </div>
                </div>

                <div className="border border-zinc-200 bg-white p-3">
                  <div className="mb-3 text-xs font-black text-zinc-400">정보 업로드 부족</div>
                  <textarea
                    value={reasonText}
                    onChange={(event) => setReasonText(event.target.value)}
                    rows={4}
                    className="w-full resize-none border border-zinc-200 bg-white p-3 text-sm font-semibold leading-6 text-zinc-800 outline-none focus:border-zinc-950"
                  />
                  <div className="mt-2 flex justify-end">
                    <ActionButton
                      disabled={busy}
                      onClick={() => onSendIncompleteSms(application, reasonText)}
                      tone="warn"
                    >
                      보완 문자 발송
                    </ActionButton>
                  </div>
                </div>
              </div>
            </Section>

            <Section title="상태 수동 변경" desc="프로필 승인만 완료되면 최초 선입금 없이 매칭 대기로 전환할 수 있습니다. 후보 제안/확정은 매칭보드에서 처리합니다.">
              <div className="grid gap-3 md:grid-cols-2">
                <div className="border border-zinc-200 bg-white p-3">
                  <div className="mb-3 text-xs font-black text-zinc-400">검토 상태</div>
                  <div className="flex flex-wrap gap-2">
                    <ActionButton disabled={busy} onClick={() => onUpdate(application.id, { reviewStatus: "reviewing", updatedAt: serverTimestamp() })} tone="light">검토중</ActionButton>
                    <ActionButton disabled={busy || adminMetaSaving || !identityVerified || !profilePhotosReady} onClick={() => saveMetaThen(() => onUpdate(application.id, { reviewStatus: "approved", status: "approved", updatedAt: serverTimestamp() }))} tone="good">승인</ActionButton>
                    <ActionButton disabled={busy} onClick={() => onUpdate(application.id, { reviewStatus: "waitlisted", updatedAt: serverTimestamp() })} tone="warn">대기풀</ActionButton>
                    <ActionButton disabled={busy} onClick={() => onUpdate(application.id, { reviewStatus: "rejected", status: "rejected", updatedAt: serverTimestamp() })} tone="bad">반려</ActionButton>
                  </div>
                </div>

                <div className="border border-zinc-200 bg-white p-3">
                  <div className="mb-3 text-xs font-black text-zinc-400">만남 보증금</div>
                  <div className="text-xs font-semibold leading-6 text-zinc-600">이용료와 보증금은 매칭별 적용 정책으로 확인합니다. 상호 수락 후 실제 입금액만 승인하세요.</div>
                  <div className="mt-2 text-xs font-semibold text-blue-700">보증금 상태: {deposit.status || "미요청"}</div>
                </div>

              </div>
            </Section>
            </AdminDisclosure>
          </div>
        </div>
      </div>
    </div>
  );
}
