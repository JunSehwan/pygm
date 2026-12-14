import { FiCheckCircle } from "react-icons/fi";

// This is a registration-stage explainer, not an invoice or bank transfer request.
// The actual amount is determined by the match-scoped server billing snapshot.
export default function DepositPolicyCard({ dark = false }) {
  const panel = dark
    ? "rounded-3xl border border-white/10 bg-white/[0.04] p-6 text-white"
    : "rounded-3xl border border-slate-200 bg-white p-6 text-slate-950";
  const minor = dark ? "text-zinc-300" : "text-slate-600";
  return (
    <div className={panel}>
      <h3 className="text-lg font-black">이용료·만남 보증금</h3>
      <p className={`mt-3 text-sm leading-7 ${minor}`}>
        가입과 소개 확인·수락까지 무료예요. 두 분 모두 수락하면 일정 조율 전에 적용 요금과 필요 금액을 안내합니다.
      </p>
      <div className={`mt-4 flex gap-2 text-xs leading-6 ${minor}`}>
        <FiCheckCircle className="mt-1 shrink-0" />
        신규 기준 이용료 5,000원(남녀 공통) · 보증금 남성 20,000원 / 여성 10,000원
      </div>
      <p className={`mt-2 text-xs leading-6 ${minor}`}>
        보증금은 이용료와 별도로 관리하며 정상 만남 후 반환을 신청할 수 있어요. 기존 혜택·별도 플랫폼 승인 여부에 따라 실제 금액은 달라집니다.
      </p>
    </div>
  );
}
