import {useState} from 'react';
import {getFunctions,httpsCallable} from 'firebase/functions';
export default function MemberSafetyPanel({application}) {
  const [days,setDays]=useState(7),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function change(active){setBusy(true);try{const result=await httpsCallable(getFunctions(undefined,'asia-northeast3'),'manageTwoWeeksSafetyHold')({applicationId:application.id,active,days:Number(days),reason});setMessage(result.data.activeMatchId?'저장했습니다. 진행 중인 매칭은 별도 확인해주세요.':'저장했습니다.');}catch(e){setMessage(e.message);}finally{setBusy(false);}}
  const hold=application.safetyHold || {};
  const active=hold.active&&(!hold.untilMs||hold.untilMs>Date.now());
  return <section className="my-4 space-y-3 rounded-xl border border-solid border-zinc-200 bg-white p-4"><h3 className="font-bold">신규 매칭 보류</h3><p className="text-sm text-zinc-600">현재: {active?'보류 중':'보류 없음'}{active&&hold.untilMs?` · ${new Date(hold.untilMs).toLocaleDateString('ko-KR')}까지`:''}</p>
    <p className="text-xs leading-5 text-zinc-500">프립 결제 취소 등 운영자 확인이 필요할 때 사용합니다. 진행 중인 소개·약속과 보증금·이용료 기록은 그대로 유지됩니다.</p>
    <input aria-label="보류 사유" placeholder="보류·해제 사유" value={reason} onChange={e=>setReason(e.target.value)} maxLength={500} className="h-11 w-full rounded border border-solid border-zinc-300 px-3 text-sm"/>
    <label className="flex items-center gap-2 text-sm">보류 기간<input aria-label="보류 기간" type="number" min="0" max="365" value={days} onChange={e=>setDays(e.target.value)} className="h-11 w-20 rounded border border-solid border-zinc-300 px-2"/>일 · 0은 직접 해제</label>
    <div className="flex gap-2"><button type="button" disabled={busy||!reason.trim()} onClick={()=>change(true)} className="min-h-10 rounded bg-zinc-800 px-3 text-xs font-bold text-white disabled:opacity-40">신규 매칭 보류</button><button type="button" disabled={busy||!reason.trim()} onClick={()=>change(false)} className="min-h-10 rounded border border-solid border-zinc-300 px-3 text-xs font-bold disabled:opacity-40">보류 해제</button></div>{message?<p role="status" className="text-sm">{message}</p>:null}
  </section>;
}
