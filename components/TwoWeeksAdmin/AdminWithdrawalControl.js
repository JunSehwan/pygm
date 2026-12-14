import { useState } from "react";
import { getFunctions, httpsCallable } from "firebase/functions";
import { app } from "firebaseConfig";
import { formatWon } from "../TwoWeeksShared/depositPolicy";

const buttonClass = "rounded-md border border-solid px-3 py-2 text-xs font-bold disabled:opacity-50";
const inputClass = "min-w-0 w-full rounded-md border border-solid border-zinc-300 bg-white px-2 py-2 text-sm";

export default function AdminWithdrawalControl({ application, disabled }) {
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const loadOrConfirm = async (action, fields = {}) => {
    setError("");
    setBusy(true);
    try {
      const call = httpsCallable(getFunctions(app, "asia-northeast3"), "manageTwoWeeksAdminWithdrawal", { timeout: 185000 });
      const { data } = await call({ applicationId: application.id, action, ...fields });
      if (!data?.ok || data.applicationId !== application.id) throw new Error("탈퇴 처리 응답을 확인하지 못했습니다.");
      if (data.status) {
        setResult(data);
        setPreview(null);
      } else {
        setConfirmed(false);
        setPreview(data);
      }
    } catch (requestError) {
      setError(requestError?.message?.replace(/^FirebaseError:\s*/i, "") || "탈퇴 처리를 확인하지 못했습니다.");
      if (String(requestError?.code || "").endsWith("/aborted")) setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const status = result?.status || application.withdrawal?.status;
  if (application.status === "withdrawn" || status === "completed") {
    return (
      <p role="status" className="text-xs font-bold text-zinc-700">
        탈퇴 완료{result?.cleanupPending ? " · 일부 자료 정리 확인 필요" : ""}
      </p>
    );
  }
  if (status === "scheduled_after_match") {
    return <p role="status" className="text-xs font-bold text-zinc-700">현재 만남 후 탈퇴 예약</p>;
  }

  const scheduled = preview?.mode === "after_current_match";
  return (
    <div>
      {!preview && (
        <button type="button" disabled={disabled || busy} onClick={() => loadOrConfirm("preview")} className={`${buttonClass} border-rose-300 bg-white text-rose-800 hover:bg-rose-50`}>
          {busy ? "확인 중…" : "탈퇴 처리"}
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-rose-800">{error}</p>}
      {preview && (
        <form
          aria-label="회원 탈퇴 확인"
          className="grid max-w-xl gap-3 rounded-lg border border-solid border-rose-200 bg-white p-3 text-sm text-zinc-800"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || disabled || !confirmed) return;
            const fields = Object.fromEntries(new FormData(event.currentTarget));
            loadOrConfirm("confirm", { ...fields, confirmedMemberRequest: true, confirmation: preview.confirmation });
          }}
        >
          <p className="font-semibold">{application.basic?.name || application.basic?.nickname || "선택한 회원"}님의 탈퇴 요청</p>
          <p className="text-xs leading-5">{
            scheduled ? "현재 만남은 유지하고, 만남 처리 후 탈퇴합니다."
              : preview.activeMatch?.phase === "proposal" ? "현재 소개 제안을 종료하고 투윅스 이용을 중단합니다."
                : "투윅스 이용을 종료하고 프로필 및 로그인 연결을 정리합니다."
          } 보증금 잔액 {formatWon(preview.balance)}{preview.refundAlreadyRequested ? " · 반환 접수 완료" : ""}{preview.unresolvedReview ? " · 정산 검토 중" : ""}</p>
          {preview.requiresRefundAccount && (
            <fieldset className="grid gap-2" disabled={busy}>
              <legend className="mb-1 text-xs font-bold">회원 본인 명의 반환 계좌</legend>
              <input className={inputClass} name="bankName" aria-label="은행" placeholder="은행" maxLength={30} required />
              <input className={inputClass} name="accountNumber" aria-label="계좌번호" placeholder="계좌번호" inputMode="numeric" maxLength={40} required />
              <input className={inputClass} name="accountHolder" aria-label="예금주" placeholder="예금주" maxLength={40} required />
            </fieldset>
          )}
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />
            본인에게서 탈퇴 요청을 받은 것을 확인했습니다.
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => { setPreview(null); setError(""); }} className={`${buttonClass} border-zinc-300 bg-white text-zinc-800`}>취소</button>
            <button type="submit" disabled={disabled || busy || !confirmed} className={`${buttonClass} border-rose-800 bg-rose-800 text-white`}>
              {busy ? "처리 중…" : scheduled ? "만남 후 탈퇴 예약" : "탈퇴 확정"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
