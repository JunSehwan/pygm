import { useMemo, useState } from "react";
import { buildIntroHistory, getMemberDeclineBreakdown } from "./introHistoryModel.mjs";

function Decision({ value }) {
  return <span className={`font-semibold ${value === "거절" ? "text-rose-700" : value === "수락" ? "text-emerald-700" : "text-zinc-500"}`}>{value}</span>;
}
export default function IntroHistoryPanel({matches=[],applications=[],responses=[],declineReasons=[]}) {
  const [keyword,setKeyword]=useState("");
  const [filter,setFilter]=useState("all");
  const [memberId,setMemberId]=useState("");
  const rows=useMemo(()=>buildIntroHistory(matches,applications,responses,declineReasons),[matches,applications,responses,declineReasons]);
  const filtered=rows.filter(row=>{
    if(memberId && row.maleApplicationId!==memberId && row.femaleApplicationId!==memberId) return false;
    if(filter==="declined" && !["declined","proposal_expired","expired","counterpart_expired","failed"].includes(row.statusKey)) return false;
    if(filter==="completed" && !["completed","confirmed","mutualAccepted"].includes(row.statusKey)) return false;
    return !keyword.trim() || [row.maleName,row.femaleName,row.id].some(v=>v.toLowerCase().includes(keyword.toLowerCase().trim()));
  });
  const breakdown=getMemberDeclineBreakdown(rows,memberId);
  return <section className="rounded-xl border border-solid border-zinc-200 bg-white p-4 sm:p-5" id="intro-history">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-extrabold text-zinc-950">소개·응답 이력 <span className="text-blue-700">{rows.length}건</span></h2>
        <p className="mt-1 text-xs text-zinc-500">누가 수락·거절했는지, 어떤 사유를 남겼는지 확인해요. 거절 사유는 관리자 전용입니다.</p></div>
    </div>
    <div className="mt-4 flex flex-wrap gap-2">
      <input value={keyword} onChange={e=>setKeyword(e.target.value)} placeholder="회원 이름·매칭 ID 검색" aria-label="소개 이력 검색" className="min-h-10 min-w-0 flex-1 rounded-md border border-solid border-zinc-300 bg-white px-3 text-sm sm:min-w-48" />
      <select aria-label="소개 이력 유형" value={filter} onChange={e=>setFilter(e.target.value)} className="min-h-10 rounded-md border border-solid border-zinc-300 bg-white px-3 text-sm">
        <option value="all">전체 결과</option><option value="declined">미성사·기한 종료</option><option value="completed">상호 수락·만남</option>
      </select>
      <select aria-label="회원별 소개 이력" value={memberId} onChange={e=>setMemberId(e.target.value)} className="min-h-10 max-w-full rounded-md border border-solid border-zinc-300 bg-white px-3 text-sm">
        <option value="">모든 회원</option>
        {[...applications].sort((a,b)=>String(a.basic?.nickname||a.basic?.name||"").localeCompare(String(b.basic?.nickname||b.basic?.name||""),"ko")).map(app=><option key={app.id} value={app.id}>{app.basic?.nickname || app.basic?.name || app.id}</option>)}
      </select>
    </div>
    {memberId ? <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-zinc-700">
      <b>이 회원이 남긴 거절 사유</b> · {breakdown.length ? breakdown.map(x=>`${x.label} ${x.count}회`).join(" · ") : "기록 없음"}
      <p className="mt-1 text-zinc-500">거절 사유는 선호 경향을 참고하는 자료이며, 실제 희망 조건으로 단정하지 않습니다.</p>
    </div> : null}
    <div className="mt-3 overflow-x-auto border border-solid border-zinc-200">
      <table className="w-full min-w-[740px] border-collapse text-left text-sm">
        <thead className="bg-zinc-950 text-white"><tr>
          <th className="p-3">최근 상태 시각·커플</th><th className="p-3">남성 응답</th><th className="p-3">여성 응답</th><th className="p-3">결과</th><th className="p-3">거절 사유 (관리자 전용)</th>
        </tr></thead>
        <tbody>{filtered.slice(0,150).map(row=><tr key={row.id} className="border-t border-zinc-100 align-top">
          <td className="p-3"><b className="text-zinc-950">{row.maleName} ↔ {row.femaleName}</b><div className="mt-1 text-xs text-zinc-500">{row.date ? row.date.slice(0,16).replace("T"," ") : "날짜 미상"}</div></td>
          <td className="p-3"><Decision value={row.maleResponse}/></td><td className="p-3"><Decision value={row.femaleResponse}/></td>
          <td className="p-3 font-semibold text-zinc-700">{row.status}</td>
          <td className="p-3 text-xs leading-5 text-zinc-700">{row.reasons.length? row.reasons.map(reason=><div key={reason.applicationId} className="mb-1">
            <b>{reason.applicationId===row.maleApplicationId?row.maleName:row.femaleName}</b> · {reason.label}{reason.detail?` · ${reason.detail}`:""}
          </div>):"-"}</td>
        </tr>)}</tbody>
      </table>
      {!filtered.length ? <p className="p-5 text-center text-sm text-zinc-500">조건에 맞는 소개 이력이 없습니다.</p> : null}
    </div>
    {filtered.length>150 ? <p className="mt-2 text-xs text-zinc-500">최근 150건을 표시합니다. 회원 또는 이름으로 검색하면 더 쉽게 찾을 수 있어요.</p>:null}
    <p className="mt-2 text-xs text-zinc-500">과거 재매칭으로 응답 문서가 덮어써진 경우에는 당시 응답이 ‘기록 없음’으로 표시될 수 있습니다.</p>
  </section>;
}
