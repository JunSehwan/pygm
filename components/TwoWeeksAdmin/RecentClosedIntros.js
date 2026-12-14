import { useMemo, useState } from "react";
import { buildIntroHistory, getRecentClosedIntroHistory } from "./introHistoryModel.mjs";

function ResponseText({ value }) {
  const tone = value === "거절" ? "text-rose-700" : value === "수락" ? "text-emerald-700" : "text-zinc-500";
  return <span className={`font-bold ${tone}`}>{value}</span>;
}

function reasonText(row, applicationId) {
  const reason = row.reasons.find((item) => item.applicationId === applicationId);
  return reason ? `${reason.label}${reason.detail ? ` · ${reason.detail}` : ""}` : "사유 기록 없음";
}

export default function RecentClosedIntros({ matches = [], applications = [], responses = [], declineReasons = [], onOpenHistory }) {
  const [includeQa, setIncludeQa] = useState(false);
  const rows = useMemo(() => buildIntroHistory(matches, applications, responses, declineReasons),
    [matches, applications, responses, declineReasons]);
  const filtered = useMemo(() => {
    if (includeQa) return rows;
    const byId = new Map(applications.map((item) => [item.id, item]));
    return rows.filter((row) => {
      const male = byId.get(row.maleApplicationId), female = byId.get(row.femaleApplicationId);
      return !(male?.testMode || female?.testMode || male?.isDummy || female?.isDummy);
    });
  }, [rows, applications, includeQa]);
  const allClosed = useMemo(() => getRecentClosedIntroHistory(filtered, filtered.length), [filtered]);
  const closed = allClosed.slice(0, 6);
  const total = allClosed.length;

  return <section className="rounded-xl border border-solid border-zinc-200 bg-white p-4 sm:p-5" aria-label="최근 종료된 소개">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-extrabold text-zinc-950">최근 미성사 소개 <span className="text-rose-700">{total}건</span></h2>
        <p className="mt-1 text-xs text-zinc-500">양쪽 선택과 거절 사유를 한눈에 확인합니다. 사유는 관리자에게만 표시돼요.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs text-zinc-600">
          <input type="checkbox" checked={includeQa} onChange={(event) => setIncludeQa(event.target.checked)} /> 테스트 포함
        </label>
        <button type="button" onClick={() => { onOpenHistory?.("results"); window.scrollTo({ top: 0, behavior: "auto" }); }}
          className="min-h-10 rounded-md border border-solid border-zinc-300 bg-white px-3 text-sm font-bold text-zinc-800 hover:bg-zinc-50">
          전체 소개·응답 이력
        </button>
      </div>
    </div>
    {closed.length ? <div className="mt-4 divide-y divide-zinc-100 rounded-lg border border-solid border-zinc-200">
      {closed.map((row) => <div key={row.id} className="grid gap-2 p-3 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] md:gap-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold text-zinc-950">{row.maleName} ↔ {row.femaleName}</span>
            <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-bold text-zinc-700">{row.status}</span>
          </div>
          <div className="mt-1 text-xs text-zinc-500">{row.date ? row.date.slice(0, 16).replace("T", " ") : "종료 시각 기록 없음"}</div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <span>남성 <ResponseText value={row.maleResponse} /></span>
            <span>여성 <ResponseText value={row.femaleResponse} /></span>
          </div>
        </div>
        <div className="min-w-0 text-xs leading-5 text-zinc-700">
          {row.maleResponse === "거절" ? <div className="break-words"><b>{row.maleName}</b> · {reasonText(row, row.maleApplicationId)}</div> : null}
          {row.femaleResponse === "거절" ? <div className="break-words"><b>{row.femaleName}</b> · {reasonText(row, row.femaleApplicationId)}</div> : null}
          {!row.reasons.length && row.maleResponse !== "거절" && row.femaleResponse !== "거절" ? "거절 사유 없음" : null}
        </div>
      </div>)}
    </div> : <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-zinc-500">종료된 미성사 소개 기록이 없습니다.</div>}
    {total > closed.length ? <p className="mt-2 text-xs text-zinc-500">최근 {closed.length}건 표시 · 나머지는 전체 이력에서 확인</p> : null}
  </section>;
}
