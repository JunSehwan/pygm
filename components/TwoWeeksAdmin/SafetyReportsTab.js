import {useEffect,useState} from 'react';
import {getFunctions,httpsCallable} from 'firebase/functions';
const call=(name,data={})=>httpsCallable(getFunctions(undefined,'asia-northeast3'),name)(data).then(r=>r.data);
const states=[['new','신규 접수'],['reviewing','검토 중'],['held','매칭 보류'],['resolved','조치 완료'],['closed','종결']];
const reasons={false_profile:'허위 프로필·신원 의심',inappropriate:'불쾌한 언행·요구',privacy:'사생활 침해',threat:'위협·안전 문제',other:'기타'};
function Report({report,applications,onRefresh}) {
  const [status,setStatus]=useState(report.status),[note,setNote]=useState(report.actionNote || ''),[hold,setHold]=useState('keep'),[days,setDays]=useState(7),[follow,setFollow]=useState(report.followUpRequired===true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[images,setImages]=useState({}),[history,setHistory]=useState(null);
  const name=id=>{const a=applications.find(a=>a.id===id);return `${a?.basic?.nickname || a?.basic?.name || '회원'} (${id})`;};
  async function save(){setBusy(true);try{const result=await call('manageTwoWeeksSafetyReport',{reportId:report.id,status,actionNote:note,followUpRequired:follow,holdAction:hold,holdDays:Number(days)});setMessage(result.activeMatchId?`저장했습니다. 진행 중인 매칭 ${result.activeMatchId}은 별도 확인해주세요.`:'처리 내용을 저장했습니다.');onRefresh();}catch(e){setMessage(e.message);}finally{setBusy(false);}}
  async function evidence(index){try{const d=await call('readTwoWeeksSafetyEvidence',{reportId:report.id,index});setImages(old=>({...old,[index]:d.dataUrl}));}catch(e){setMessage(e.message);}}
  async function loadHistory(){try{const d=await call('getTwoWeeksSafetyReportHistory',{reportId:report.id});setHistory(d.history);}catch(e){setMessage(e.message);}}
  return <article className="space-y-3 rounded-xl border border-solid border-zinc-200 bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{report.urgent?'🔴 안전 우선 확인 · ':''}{reasons[report.reason]}</h3><span className="text-xs text-zinc-500">{report.createdAtClient}</span></div>
    <p className="text-sm">신고자: {name(report.reporterApplicationId)}<br/>대상: {name(report.targetApplicationId)}</p><p className="break-all text-xs text-zinc-500">매칭: {report.matchId} · 담당: {report.assignedAdminUid || '미배정'} · 최근 처리: {report.updatedAtClient}</p>
    <p className="whitespace-pre-wrap break-words rounded bg-zinc-50 p-3 text-sm leading-6">{report.description}</p>
    <div className="flex flex-wrap gap-2">{(report.evidence || []).map((_,i)=><div key={i}><button type="button" onClick={()=>evidence(i)} className="rounded border border-solid border-zinc-300 px-3 py-2 text-xs">증빙 {i+1} 확인</button>{images[i]?<img src={images[i]} alt={`신고 증빙 ${i+1}`} className="mt-2 max-h-80 max-w-full object-contain"/>:null}</div>)}</div>
    {report.evidenceState==='partial'?<p className="text-xs text-amber-700">일부 증빙 전송 실패 · 추가 자료 확인 필요</p>:null}
    <div className="flex flex-wrap gap-2"><select aria-label="신고 처리 상태" value={status} onChange={e=>{setStatus(e.target.value);if(e.target.value==="held")setHold("hold");}} className="h-11 rounded border border-solid border-zinc-300 bg-white px-3">{states.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><select aria-label="신고 대상 매칭 조치" value={hold} onChange={e=>setHold(e.target.value)} className="h-11 rounded border border-solid border-zinc-300 bg-white px-3"><option value="keep">보류 상태 유지</option><option value="hold">신규 매칭 보류</option><option value="release">보류 해제</option></select>{hold==='hold'?<label className="flex items-center gap-2 text-sm"><input aria-label="매칭 보류 일수" type="number" min="0" max="365" value={days} onChange={e=>setDays(e.target.value)} className="h-11 w-20 rounded border border-solid border-zinc-300 px-2"/>일 · 0은 직접 해제</label>:null}</div>
    <textarea aria-label="신고 관리자 조치 내용" value={note} onChange={e=>setNote(e.target.value)} placeholder="확인 근거와 조치 사유" maxLength={1500} rows={3} className="w-full rounded border border-solid border-zinc-300 p-3 text-sm"/>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={follow} onChange={e=>setFollow(e.target.checked)}/>추후 검토 필요 · 자동 파기 제외</label>
    <div><button type="button" onClick={loadHistory} className="px-2 py-2 text-xs underline">조회·조치 이력 확인</button>{history?<ol className="max-h-60 overflow-auto rounded bg-zinc-50 p-3 text-xs">{history.map((h,i)=><li key={i} className="border-b border-zinc-200 py-2">{h.at} · {h.adminUid} · {h.action}{h.after?.actionNote?<p className="mt-1 whitespace-pre-wrap">{h.after.actionNote}</p>:null}</li>)}</ol>:null}</div>
    <button type="button" disabled={busy||!note.trim()} onClick={save} className="min-h-11 rounded bg-zinc-800 px-4 text-sm font-bold text-white disabled:opacity-40">조치 저장</button>{message?<p role="status" className="text-sm">{message}</p>:null}
  </article>;
}
export default function SafetyReportsTab({applications=[]}) {
  const [reports,setReports]=useState([]),[cursor,setCursor]=useState(''),[message,setMessage]=useState(''),[filter,setFilter]=useState('all');
  async function load(append=false){try{const d=await call('listTwoWeeksSafetyReports',append?{before:cursor}:{});setReports(old=>append?[...old,...d.reports]:d.reports);setCursor(d.nextCursor);setMessage(d.reports.length?'':'접수된 신고가 없습니다.');}catch(e){setMessage(e.message);}}
  useEffect(()=>{load();},[]);
  const rows=reports.filter(r=>filter==='all'||r.status===filter).sort((a,b)=>Number(b.urgent)-Number(a.urgent));
  return <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">신고 관리</h2><p className="mt-1 text-xs text-zinc-600">접수만으로 제재하지 않습니다. 조회·증빙 확인·조치 이력은 관리자 감사 로그에 남습니다.</p></div><select aria-label="신고 상태 필터" value={filter} onChange={e=>setFilter(e.target.value)} className="h-11 rounded border border-solid border-zinc-300 bg-white px-3"><option value="all">전체</option>{states.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><button type="button" onClick={()=>load()} className="px-3 py-2 text-sm underline">새로고침</button></div>
    {message?<p role="status">{message}</p>:null}{rows.map(r=><Report key={r.id} report={r} applications={applications} onRefresh={()=>load()}/>)}{cursor?<button type="button" onClick={()=>load(true)} className="rounded border border-solid border-zinc-300 px-4 py-3 text-sm">이전 신고 더 보기</button>:null}
  </section>;
}
