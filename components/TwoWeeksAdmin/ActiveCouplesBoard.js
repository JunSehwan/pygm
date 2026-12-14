import { useMemo, useState } from "react";
import { buildActiveCouples } from "./couplesBoardModel.mjs";

const FILTERS = [
  { key: "all", label: "전체" }, { key: "proposal", label: "소개 응답" },
  { key: "payment", label: "입금" }, { key: "schedule", label: "일정" },
  { key: "meeting", label: "약속 확정" }, { key: "result", label: "결과" },
];
function shortDate(value) {
  if (!value) return "";
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return "";
  return new Intl.DateTimeFormat("ko-KR", {timeZone:"Asia/Seoul",month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit",hour12:false}).format(d);
}
function Response({ label, status }) {
  return <span className="whitespace-nowrap text-xs text-zinc-600">{label} <b className={status === "수락" ? "text-emerald-700" : status === "거절" ? "text-rose-700" : "text-zinc-500"}>{status}</b></span>;
}

export default function ActiveCouplesBoard({ matches = [], applications = [], responses = [], onNavigate, compact = false, focusMatchId = "" }) {
  const [filter, setFilter] = useState("all");
  const [includeQa, setIncludeQa] = useState(false);
  const rows = useMemo(() => buildActiveCouples(matches,applications,responses,{includeQa}),[matches,applications,responses,includeQa]);
  const shown = rows.filter((row) => filter === "all" || row.stage.key === filter);
  const sorted = [...shown].sort((a, b) => Number(b.id === focusMatchId) - Number(a.id === focusMatchId));
  const visible = compact ? sorted.slice(0,8) : sorted;
  const counts = Object.fromEntries(FILTERS.map(({key}) => [key, key === "all" ? rows.length : rows.filter((row) => row.stage.key === key).length]));
  return <section className="rounded-xl border border-solid border-zinc-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-extrabold text-zinc-950">진행 중인 커플 <span className="text-blue-700">{rows.length}쌍</span></h2>
        <p className="mt-1 text-xs text-zinc-500">소개 응답부터 만남까지 · 실제 매칭 기록 기준</p>
      </div>
      <label className="flex items-center gap-2 text-xs font-medium text-zinc-600"><input type="checkbox" checked={includeQa} onChange={(e)=>setIncludeQa(e.target.checked)}/> 테스트 포함</label>
    </div>
    <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="커플 진행 단계 필터">
      {FILTERS.map(({key,label})=><button key={key} type="button" onClick={()=>setFilter(key)} aria-pressed={filter===key}
        className={`rounded-md border border-solid px-2.5 py-1.5 text-xs font-semibold ${filter===key?"border-zinc-800 bg-zinc-800 text-white":"border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"}`}>
        {label} {counts[key]}
      </button>)}
    </div>
    {visible.length ? <div className="mt-3 divide-y divide-zinc-100 border border-solid border-zinc-200">
      {visible.map((item)=><div key={item.id} className={`grid gap-2 px-3 py-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto] sm:items-center sm:gap-3 ${item.id === focusMatchId ? "bg-blue-50 ring-1 ring-inset ring-blue-300" : ""}`}>
        <div className="min-w-0"><div className="truncate text-sm font-bold text-zinc-900">{item.maleName} <span className="text-zinc-400">↔</span> {item.femaleName}{item.qa?<span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500">QA</span>:null}</div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1"><Response label="남" status={item.maleResponse}/><Response label="여" status={item.femaleResponse}/></div>
        </div>
        <div><span className="inline-flex rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">{item.stage.label}</span></div>
        <div className="text-xs text-zinc-600">{item.stage.next}{item.meetingAt?` · ${shortDate(item.meetingAt)}`:item.dueAt?` · 기한 ${shortDate(item.dueAt)}`:""}</div>
        <button type="button" className="h-9 shrink-0 rounded-md border border-solid border-zinc-300 px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
          onClick={()=>onNavigate?.(item.stage.tab,item.id)}>상세 보기</button>
      </div>)}
    </div>:<div className="mt-3 rounded-lg bg-zinc-50 px-4 py-5 text-center text-sm text-zinc-500">{filter==="all"?"현재 진행 중인 커플이 없습니다.":"이 단계의 커플이 없습니다."}</div>}
    {compact && shown.length>8 ? <button type="button" onClick={()=>onNavigate?.("matching")} className="mt-3 text-xs font-bold text-blue-700">전체 {shown.length}쌍 보기</button>:null}
  </section>;
}
