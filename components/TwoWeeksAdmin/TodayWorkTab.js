import ActiveCouplesBoard from "./ActiveCouplesBoard";
import { getAdminTodoCounts } from "./todayWorkModel.mjs";
const TASKS = [
  { key: "review", label: "신규 회원 승인", tab: "applications" },
  { key: "incomplete", label: "프로필 보완 확인", tab: "review" },
  { key: "payment", label: "입금 확인", tab: "schedule" },
  { key: "schedule", label: "일정·장소 조율", tab: "schedule" },
  { key: "meeting", label: "만남 당일 지원", tab: "schedule" },
  { key: "noShow", label: "노쇼·분쟁 검토", tab: "results" },
  { key: "noResponseReview", label: "매칭 재개 검토", tab: "applications" },
  { key: "cancellationReview", label: "취소·보증금 심사", tab: "results" },
  { key: "giftVoucher", label: "여성 상품권 지급 대기", tab: "applications" },
  { key: "paidOutcomeReview", label: "만남 결과·이용료 검토", tab: "results" },
  { key: "feeRefund", label: "이용료 환불 검토", tab: "applications" },
  { key: "refund", label: "보증금 반환 요청", tab: "deposit" },
  { key: "diagnostic", label: "데이터 확인 필요", tab: "tools" },
];

export default function TodayWorkTab({ applications = [], matches = [], responses = [], onNavigate, onOpenMatch }) {
  const counts = getAdminTodoCounts(applications, matches);
  const pending = TASKS.filter((task) => counts[task.key] > 0);
  return (
    <div className="grid gap-4">
    <ActiveCouplesBoard applications={applications} matches={matches} responses={responses} onNavigate={onOpenMatch} compact />
    <section className="rounded-xl border border-solid border-zinc-200 bg-white p-4 sm:p-6">
      <h2 className="text-xl font-black text-zinc-950">오늘 할 일</h2>
      <p className="mt-1 text-xs text-zinc-500">현재 조회한 운영 데이터 기준 · 완료되면 목록에서 사라집니다.</p>
      {pending.length ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {pending.map((task) => (
            <button key={task.key} type="button" onClick={() => onNavigate?.(task.tab, task.key)} className="flex min-h-[72px] items-center justify-between rounded-lg border border-solid border-zinc-200 p-4 text-left hover:border-blue-300 hover:bg-blue-50">
              <span className="text-sm font-bold text-zinc-800">{task.label}</span>
              <span className="rounded-full bg-zinc-900 px-3 py-1 text-sm font-bold text-white">{counts[task.key]}건</span>
            </button>
          ))}
        </div>
      ) : <p className="mt-5 rounded-lg bg-zinc-50 p-5 text-sm font-semibold text-zinc-600">현재 확인된 미처리 업무가 없습니다.</p>}
      <p className="mt-4 text-xs leading-5 text-zinc-500">조회된 실제 운영 데이터 기준입니다. 별도 플랫폼 혜택은 관리자 결제 승인 이후에만 적용됩니다.</p>
    </section>
    </div>
  );
}
