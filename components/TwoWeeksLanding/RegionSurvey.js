import { useEffect, useState } from "react";
import { FiArrowRight, FiCheck, FiMapPin, FiPlus, FiX } from "react-icons/fi";
import { getFunctions, httpsCallable } from "firebase/functions";
import { REGION_PROVINCES, getDistricts } from "./regionOptions";

const LOCAL_KEY = "twoweeks_region_survey_v1";
function safeToken() {
  try {
    let id = sessionStorage.getItem(LOCAL_KEY + ":id");
    if (!id) { id = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : `tw-${Date.now()}-${Math.random().toString(36).slice(2)}`; sessionStorage.setItem(LOCAL_KEY + ":id", id); }
    return id;
  } catch { return ""; }
}
export default function RegionSurvey() {
  const [expanded, setExpanded] = useState(false);
  const [province, setProvince] = useState("");
  const [district, setDistrict] = useState("");
  const [custom, setCustom] = useState("");
  const [selected, setSelected] = useState([]);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  useEffect(() => { try { if(localStorage.getItem(LOCAL_KEY+":done")) setStatus("done"); } catch {} }, []);
  const pending = district === "__custom" ? custom.trim() : district;
  function add() {
    if (!province || !pending || pending.length < 2 || pending.length > 40) {setError("지역을 선택하거나 입력해주세요."); return;}
    if (selected.length >= 3) {setError("최대 3곳까지 선택할 수 있어요.");return;}
    if (selected.some(row => row.province === province && row.district === pending)) {setError("이미 선택한 동네예요.");return;}
    setSelected([...selected, {province, district:pending}]); setError("");setDistrict("");setCustom("");
  }
  async function submit() {
    if (status === "busy" || selected.length === 0) {setError("최소 한 동네를 선택해주세요.");return;}
    setStatus("busy");setError("");
    try {
      const fn = httpsCallable(getFunctions(undefined,"asia-northeast3"),"submitTwoWeeksRegionDemand");
      const result = await fn({areas:selected, clientToken:safeToken()});
      if (result.data?.ok) {setStatus("done");try{localStorage.setItem(LOCAL_KEY+":done","1")}catch{}} else throw new Error("접수 응답을 확인하지 못했어요.");
    } catch (e) { setStatus("idle");setError(e?.message?.replace(/^FirebaseError:\s*/i, "") || "잠시 후 다시 시도해주세요."); }
  }
  return <section id="region" className="tw-screen-section py-20 md:py-24"><div className="mx-auto grid max-w-6xl items-center gap-10 px-5 md:grid-cols-[.85fr_1.15fr] md:gap-20 md:px-8"><div><span className="tw-eyebrow">OUR NEXT NEIGHBORHOOD</span><h2 className="tw-heading mt-4">다음에는<br />어느 동네가 좋을까요?</h2><p className="tw-lead mt-5">서울 남부 밖에서도 만나보고 싶다면, 원하는 지역을 알려주세요. 연락처는 입력하지 않아요.</p><p className="mt-4 text-xs leading-6 text-[#7a8fa8]">지역을 추천한다고 서비스 개설이 확정되는 것은 아니에요.</p></div><div className="rounded-[28px] border border-[#dce7fa] bg-white p-5 shadow-[0_18px_55px_rgba(48,104,217,.07)] md:p-8">{status === "done" ? <div role="status" className="py-10 text-center"><div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#e6efff] text-3xl text-[#3068d9]"><FiCheck /></div><h3 className="mt-5 text-2xl font-black">지역 의견을 보내주셔서 감사해요.</h3><p className="mt-2 text-sm text-[#74869c]">추천해주신 동네를 참고할게요.</p></div> : <><div className="flex items-center gap-2 text-sm font-extrabold text-[#132d4e]"><FiMapPin className="text-[#3068d9]" /> 희망 활동지역 (최대 3곳)</div>{selected.length ? <div className="mt-4 flex flex-wrap gap-2">{selected.map(s=><span key={s.province+s.district} className="inline-flex items-center gap-2 rounded-full bg-[#e9f1ff] px-3 py-2 text-xs font-bold text-[#285cbb]">{s.province} {s.district}<button type="button" aria-label={`${s.province} ${s.district} 삭제`} onClick={()=>setSelected(selected.filter(a=>a!==s))}><FiX/></button></span>)}</div>:null}<button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)} className="mt-5 flex w-full items-center justify-between rounded-2xl border border-solid border-[#dce4f0] px-4 py-4 text-left text-sm font-extrabold text-[#34516f]">{expanded ? "지역 선택 닫기" : "희망 지역 선택하기"} <FiPlus className={expanded?"rotate-45 transition-transform":"transition-transform"}/></button>{expanded && <div className="tw-stage-entrance mt-4 space-y-3"><label className="block text-xs font-bold text-[#61748c]">시·도<select value={province} onChange={e=>{setProvince(e.target.value);setDistrict("");setCustom("")}} className="mt-2 w-full rounded-xl border border-[#dce4f0] bg-white px-4 py-3 text-sm text-[#132d4e]"><option value="">시·도 선택</option>{REGION_PROVINCES.map(s=><option key={s}>{s}</option>)}</select></label>{province && <label className="block text-xs font-bold text-[#61748c]">시·군·구<select value={district} onChange={e=>setDistrict(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dce4f0] bg-white px-4 py-3 text-sm text-[#132d4e]"><option value="">시·군·구 선택</option>{getDistricts(province).map(s=><option key={s}>{s}</option>)}<option value="__custom">목록에 없어요 · 직접 입력</option></select></label>}{district === "__custom" && <label className="block text-xs font-bold text-[#61748c]">희망 지역 직접 입력<input value={custom} maxLength={40} onChange={e=>setCustom(e.target.value)} placeholder="예: 성남시 분당구" className="mt-2 w-full rounded-xl border border-[#dce4f0] px-4 py-3 text-sm"/></label>}<button type="button" disabled={!province||!pending||selected.length>=3} onClick={add} className="tw-btn-secondary w-full disabled:opacity-40"><FiPlus /> 선택한 동네 추가</button></div>}<button type="button" onClick={submit} disabled={status==="busy"||selected.length===0} className="tw-btn-primary mt-5 w-full disabled:cursor-not-allowed disabled:opacity-50">{status==="busy"?"전송 중...":"이 동네를 추천할게요"}<FiArrowRight /></button>{error&&<p role="alert" className="mt-3 break-keep text-xs font-semibold text-rose-600">{error}</p>}<p className="mt-3 text-center text-xs text-[#91a0b0]">이름 · 전화번호 · 이메일을 입력하지 않아요.</p></>}</div></div></section>;
}
