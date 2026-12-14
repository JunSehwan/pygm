import { WICKY_POSES } from "../TwoWeeksShared/visualBrand";
import { useRef, useState } from "react";
import { FiArrowLeft, FiArrowRight, FiCalendar, FiCheck, FiCoffee, FiHeart, FiMapPin, FiRefreshCw } from "react-icons/fi";
import Link from "next/link";
import { REGISTER_URL } from "./constants";

// This is intentionally isolated from Firebase, application state, SMS, and real user data.
const DAYS = ["금요일", "토요일", "일요일"];
const TIMES = ["오후 6:30", "오후 7:30", "오후 2:00"];
const CAFES = ["강남역 인근 카페", "사당역 인근 카페", "신림역 인근 카페"];
const STAGES = ["소개 확인", "서로 수락", "일정·장소", "약속 확인"];

export default function ExperienceDemo() {
  const [stage, setStage] = useState(0);
  const [day, setDay] = useState(0);
  const [time, setTime] = useState(0);
  const [cafe, setCafe] = useState(0);
  const [passed, setPassed] = useState(false);
  const holder = useRef(null);
  function reset() { setStage(0); setDay(0); setTime(0); setCafe(0); setPassed(false); }
  const currentLabel = stage === 2 ? `${DAYS[day]} · ${TIMES[time]}` : "";
  return (
    <section id="experience" className="tw-screen-section py-20 md:py-24" ref={holder}>
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="tw-eyebrow">MEET THE EXPERIENCE</span>
          <h2 className="tw-heading mt-4">서로 마음이 통했다면,<br /><span className="text-[#3068d9]">약속까지 간편하게.</span></h2>
          <p className="tw-lead mx-auto mt-5">소개를 확인하고, 서로 수락하면 만날 날짜와 카페까지. 실제 이용 흐름을 가볍게 경험해보세요.</p>
        </div>
        <div className="mx-auto mt-6 max-w-[620px] overflow-hidden rounded-[30px] border border-[#dfe6f2] bg-white shadow-[0_24px_90px_rgba(33,65,117,0.10)] md:mt-6">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-8">
            <span className="inline-flex items-center gap-2 text-xs font-extrabold text-[#31598b]"><span className="h-2 w-2 rounded-full bg-[#f58d7e]" /> 체험용 시뮬레이션</span>
            <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#3068d9]"><FiRefreshCw /> 처음부터</button>
          </div>
          <div className="flex gap-1.5 px-5 pt-6 sm:px-8" aria-label={`체험 ${stage + 1}단계 / 4단계`}>
            {STAGES.map((item, index) => <div key={item} className="min-w-0 flex-1"><div className={`h-1.5 rounded-full transition-colors duration-300 ${index <= stage ? "bg-[#3068d9]" : "bg-[#e9edf4]"}`} /><p className={`mt-2 truncate text-center text-[10px] font-bold sm:text-xs ${index === stage ? "text-[#3068d9]" : "text-slate-400"}`}>{item}</p></div>)}
          </div>
          <div key={`${stage}-${passed}`} className="tw-stage-entrance min-h-[350px] px-5 pb-8 pt-8 sm:px-8 sm:pb-8">
            {stage === 0 && <>
              <div className="mb-5 flex items-center gap-3"><img src={WICKY_POSES.search} alt="윅키" className="h-[76px] w-[76px] object-contain" /><div><p className="text-xs font-extrabold text-[#3068d9]">윅키의 소개</p><h3 className="mt-1 text-[19px] font-extrabold tracking-tight text-[#132d4e]">이번 소개가 도착했어요</h3></div></div>
              {!passed ? <div className="overflow-hidden rounded-[22px] border border-[#e4eaf3] bg-[#f8faff]">
                <div className="flex gap-4 p-4 sm:gap-5 sm:p-5"><div className="relative h-32 w-[108px] shrink-0 overflow-hidden rounded-2xl bg-[#dfe5ea] sm:h-40 sm:w-[132px]"><img src="/image/twoweeks/landing/profiles/profile-blurred-02.webp" alt="소개 체험용 가상 프로필 사진" className="h-full w-full object-cover" /><span className="absolute bottom-2 left-2 rounded-full bg-white/90 px-2 py-1 text-[10px] font-bold text-slate-600">예시 사진</span></div><div className="min-w-0 pt-1"><p className="text-xl font-extrabold text-[#132d4e]">33세 · 회사원</p><p className="mt-1.5 text-sm font-semibold text-[#667b93]">강남·서초 생활권</p><p className="mt-3 text-sm font-semibold text-[#31598b]">평일 저녁 만남 가능</p><div className="mt-3 flex flex-wrap gap-1.5"><span className="tw-chip">생활권이 비슷해요</span><span className="tw-chip">시간대가 맞아요</span></div></div></div>
              </div> : <div className="rounded-[22px] bg-[#f8faff] p-8 text-center"><FiHeart className="mx-auto text-3xl text-[#3068d9]" /><h3 className="mt-3 text-lg font-extrabold">이번 소개는 패스했어요.</h3><p className="mt-2 text-sm text-slate-500">언제나 직접 선택할 수 있어요.</p><button type="button" onClick={() => setPassed(false)} className="mt-5 text-sm font-bold text-[#3068d9] underline underline-offset-4">프로필 다시 보기</button></div>}
              {!passed && <div className="mt-6 grid grid-cols-2 gap-2"><button type="button" onClick={() => setPassed(true)} className="tw-btn-secondary">이번엔 패스</button><button type="button" onClick={() => setStage(1)} className="tw-btn-primary"><FiHeart />만남 수락</button></div>}
            </>}
            {stage === 1 && <div className="py-7 text-center"><img src={WICKY_POSES.success} alt="기뻐하는 윅키" className="tw-celebrate mx-auto h-32 w-32 object-contain" /><span className="mt-2 inline-block rounded-full bg-[#e7efff] px-4 py-2 text-xs font-extrabold text-[#3068d9]">상호수락 체험</span><h3 className="mt-4 text-[23px] font-extrabold leading-tight tracking-[-0.04em] text-[#132d4e]">두 분 모두 만남을 원해요</h3><p className="mt-3 text-sm text-slate-500">실제로는 두 분 모두 수락한 뒤 이용료·보증금 확인을 거쳐 일정 조율을 시작해요.</p><button type="button" onClick={() => setStage(2)} className="tw-btn-primary mx-auto mt-7 w-full max-w-[270px]">약속 정하러 가기 <FiArrowRight /></button></div>}
            {stage === 2 && <><p className="text-xs font-extrabold text-[#3068d9]">약속 조율 체험</p><h3 className="mt-2 text-[22px] font-extrabold text-[#132d4e]">날짜와 카페를 정해볼까요?</h3><p className="mt-2 text-sm text-slate-500">실제로는 먼저 선택하는 분이 일시·장소 후보를 각각 3개 제안하고, 상대가 최종 1개씩 선택해요.</p>
              <Choice label="01 날짜" values={DAYS} value={day} setValue={setDay} /><Choice label="02 시간" values={TIMES} value={time} setValue={setTime} /><Choice label="03 카페" values={CAFES} value={cafe} setValue={setCafe} />
              <div className="mt-7 flex gap-3"><button type="button" onClick={() => setStage(1)} className="tw-btn-secondary w-24"><FiArrowLeft /> 이전</button><button type="button" onClick={() => setStage(3)} className="tw-btn-primary flex-1">이 약속으로 선택 <FiArrowRight /></button></div>
            </>}
            {stage === 3 && <div className="py-4 text-center"><div className="tw-celebrate mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-[#e7efff] text-[#3068d9]"><FiCheck className="text-5xl" /></div><p className="mt-5 text-xs font-extrabold text-[#3068d9]">약속 확정 체험</p><h3 className="mt-2 text-[24px] font-extrabold text-[#132d4e]">약속이 준비됐어요</h3><div className="mt-6 space-y-3 rounded-[22px] bg-[#f7f9fd] p-5 text-left text-sm font-bold text-[#36516d]"><p className="flex items-center gap-3"><FiCalendar className="text-[#3068d9]" />{currentLabel || `${DAYS[day]} · ${TIMES[time]}`}</p><p className="flex items-center gap-3"><FiMapPin className="text-[#3068d9]" />{CAFES[cafe]}</p><p className="flex items-center gap-3"><FiCoffee className="text-[#3068d9]" />약 60분, 커피 한 잔의 만남</p></div><p className="mt-6 text-sm text-slate-500">실제 서비스에서는 양쪽의 선택과 입금 확인을 거쳐 최종 확정됩니다.</p><div className="mt-5 flex gap-3"><button type="button" onClick={reset} className="tw-btn-secondary"><FiRefreshCw /> 다시 체험</button><Link href={REGISTER_URL} className="tw-btn-primary flex-1">무료 소개받기 <FiArrowRight /></Link></div></div>}
          </div>
          <div className="border-t border-[#edf0f5] bg-[#fbfcff] px-5 py-3 text-center text-[11px] font-medium text-slate-500">(시뮬레이션 입니다. 실제 수락·예약·문자 발송은 발생하지 않아요.)</div>
        </div>
      </div>
    </section>
  );
}
function Choice({ label, values, value, setValue }) { return <div className="mt-6"><p className="mb-2 text-sm font-extrabold text-[#132d4e]">{label}</p><div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">{values.map((item, index) => <button type="button" aria-pressed={value === index} key={item} onClick={() => setValue(index)} className={`min-h-[46px] rounded-xl border px-3 py-2 text-xs border-solid font-bold transition sm:text-sm ${value === index ? "border-[#3068d9] bg-[#edf3ff] text-[#3068d9]" : "border-[#dde4ef] bg-white text-slate-600 hover:border-[#86a8f1]"}`}>{item}</button>)}</div></div>; }
