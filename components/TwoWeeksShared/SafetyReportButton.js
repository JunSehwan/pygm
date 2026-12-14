import {useRef,useState} from 'react';
import {getFunctions,httpsCallable} from 'firebase/functions';
import {auth} from 'firebaseConfig';
import {getTwoWeeksQaServices} from 'lib/twoWeeksQaSession';
const reasons=[['false_profile','허위 프로필·신원정보 의심'],['inappropriate','불쾌한 언행·부적절한 요구'],['privacy','지속적인 연락·사생활 침해'],['threat','위협적 행동·안전 문제'],['other','기타 운영자 확인']];
export default function SafetyReportButton({applicationId,matchId,isQa=false}) {
  const [open,setOpen]=useState(false),[reason,setReason]=useState(''),[description,setDescription]=useState(''),[files,setFiles]=useState([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const operation=useRef(''),lock=useRef(false);
  if(!applicationId||!matchId)return null;
  async function submit(e) {
    e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setMessage('');
    try {
      const evidence=[];
      for(const file of files) {
        if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024)throw new Error('증빙은 JPG·PNG·WEBP 이미지 1장당 2MB까지 첨부해주세요.');
        const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('증빙을 다시 선택해주세요.'));reader.readAsDataURL(file);});
        evidence.push({type:file.type,base64});
      }
      if(!operation.current)operation.current=crypto.randomUUID();
      const effectiveAuth=isQa?getTwoWeeksQaServices().auth:auth;
      const result=await httpsCallable(getFunctions(effectiveAuth.app,'asia-northeast3'),'submitTwoWeeksSafetyReport')({applicationId,matchId,operationId:operation.current,reason,description,evidence});
      setMessage(result.data.evidenceIncomplete?'신고는 접수됐어요. 일부 증빙이 전송되지 않아 운영자에게 추가로 전달해주세요.':'신고를 접수했어요. 운영자가 확인하며 상대방에게 신고 내용은 공개하지 않아요.');
      setOpen(false);setFiles([]);setDescription('');setReason('');operation.current='';
    }catch(error){setMessage(String(error.message || '접수하지 못했어요. 잠시 후 다시 시도해주세요.').replace(/^FirebaseError:\s*/,''));}
    finally{lock.current=false;setBusy(false);}
  }
  return <div className="mx-auto mt-5 max-w-[620px] px-3 text-right">
    <button type="button" onClick={()=>setOpen(v=>!v)} aria-expanded={open} className="rounded px-2 py-2 text-xs text-zinc-500 underline underline-offset-4">불편한 일이 있었나요? 신고하기</button>
    {message?<p role="status" className="mt-2 text-left text-sm leading-6 text-zinc-600">{message}</p>:null}
    {open?<form onSubmit={submit} className="mt-2 space-y-3 rounded-xl border border-solid border-zinc-200 bg-white p-4 text-left">
      <h3 className="font-bold text-zinc-900">운영자에게 신고하기</h3><p className="text-xs leading-5 text-zinc-600">상대방에게 전달되지 않아요. 지각·만남 만족도는 만남 후 피드백에 남겨주세요.</p>
      <label className="block text-sm">신고 사유<select required value={reason} onChange={e=>{setReason(e.target.value);operation.current='';}} className="mt-1 min-h-11 w-full rounded-lg border border-solid border-zinc-300 bg-white px-3"><option value="">선택해주세요</option>{reasons.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      <label className="block text-sm">상세 내용<textarea required maxLength={1500} value={description} onChange={e=>{setDescription(e.target.value);operation.current='';}} rows={4} className="mt-1 w-full rounded-lg border border-solid border-zinc-300 p-3"/></label>
      <label className="block rounded-lg border border-dashed border-zinc-300 p-3 text-sm">증빙 첨부 · 선택<input aria-label="신고 증빙 첨부" className="mt-2 block w-full text-xs file:mr-3 file:rounded file:border-0 file:px-3 file:py-2" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>setFiles(Array.from(e.target.files || []).slice(0,3))}/><span className="mt-2 block text-xs text-zinc-500">이미지 최대 3장 · 장당 2MB · 주민번호·주소 등 불필요한 정보는 가려주세요.</span></label>
      <p className="text-xs leading-5 text-zinc-500">선택한 매칭과 신고 내용은 안전 확인을 위해 운영자가 검토합니다. 신고만으로 제재가 확정되지는 않아요.</p>
      <div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={()=>setOpen(false)} className="px-3 py-2 text-sm">닫기</button><button disabled={busy} className="min-h-11 rounded-lg bg-[#bd3e39] px-4 text-sm font-bold text-white disabled:opacity-50">{busy?'접수 중…':'신고 접수'}</button></div>
    </form>:null}
  </div>;
}
