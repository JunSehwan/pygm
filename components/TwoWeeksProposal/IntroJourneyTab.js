import { WICKY_POSES } from "../TwoWeeksShared/visualBrand";
import { useEffect, useState } from "react";
import Image from "next/image";
import { FiArrowRight, FiCheck, FiCheckCircle, FiChevronDown, FiChevronUp, FiClock, FiHeart, FiCalendar, FiMapPin, FiMessageCircle, FiX } from "react-icons/fi";
import ui from "./DashboardUI.module.css";
import { getSeoulDay, toMillis } from "./introJourneyState";

const STEPS = [
  { title: "소개 확인", Icon: FiHeart },
  { title: "상호수락", Icon: FiCheckCircle },
  { title: "일정 조율", Icon: FiCalendar },
  { title: "만남", Icon: FiMapPin },
  { title: "만남 결과", Icon: FiMessageCircle },
];

function conciseTime(ms) {
  if (!ms) return "";
  try { return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(ms)); }
  catch { return ""; }
}

// Keep the deadline visible beside the page title, not in a large status card.
// Uses the same Seoul-aware dueAt and nowMs already supplied by ProposalDashboard.
export function IntroDeadlinePill({ journey, nowMs }) {
  if (!["candidate", "schedule_action"].includes(journey?.phase)) return null;
  const dueMs = toMillis(journey?.dueAt);
  if (!dueMs) return null;

  const leftMs = Math.max(0, dueMs - nowMs);
  const totalMinutes = Math.ceil(leftMs / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const remaining = !leftMs ? "기한 종료" : [
    days ? `${days}일` : "",
    days || hours ? `${hours}시간` : "",
    `${minutes}분`,
  ].filter(Boolean).join(" ");
  const urgent = leftMs <= 6 * 3600000;
  const label = journey.phase === "candidate" ? "응답까지" : "일정 선택까지";

  return (
    <div
      role="timer"
      aria-label={`${label} ${remaining}`}
      className={`inline-flex max-w-full shrink-0 items-center gap-2 rounded-full border px-3 py-2 shadow-sm ${urgent ? "border-[#f3d7c7] bg-[#fff3eb] text-[#ad5736]" : "border-[#dce7f3] bg-white text-[#315d91]"}`}
    >
      <FiClock aria-hidden="true" className="shrink-0 text-[16px]" />
      <span className="text-[11px] font-bold">{label}</span>
      <strong className="whitespace-nowrap text-[12px] font-extrabold tabular-nums sm:text-[13px]">{remaining}</strong>
    </div>
  );
}

function ProfileReviewCard({ journey }) {
  return (
    <section aria-label="프로필 검토 현황" className="overflow-hidden rounded-[18px] border border-solid border-[var(--tw-dashboard-line)] bg-white">
      <div className="flex flex-col items-center gap-4 bg-[var(--tw-dashboard-soft)] px-5 py-6 text-center sm:flex-row-reverse sm:justify-between sm:gap-8 sm:px-8 sm:py-7 sm:text-left">
        <div aria-hidden="true" className="relative isolate flex h-[128px] w-[128px] shrink-0 items-center justify-center sm:h-[158px] sm:w-[158px]">
          <span className="absolute inset-2 -z-10 rounded-full bg-[#dfeaff] ring-8 ring-[#edf3ff]" />
          <Image src={WICKY_POSES.search} alt="" width={140} height={140} unoptimized
            className="tw-intro-wicky h-[116px] w-[116px] object-contain sm:h-[140px] sm:w-[140px]" />
        </div>
        <div>
          <h2 className={ui.heading}>{journey.title}</h2>
          {journey.description && <p className={ui.copy + " mt-1.5"}>{journey.description}</p>}
        </div>
      </div>
      <ol aria-label="소개 준비 단계" className="grid grid-cols-3 border-t border-[#e9eff7] px-2 py-4 text-center text-[11px] font-bold leading-4 sm:px-5 sm:text-[13px]">
        <li className="flex flex-col items-center gap-1.5 text-[#4d6580] sm:flex-row sm:justify-center sm:gap-2">
          <FiCheck aria-hidden="true" className="text-base text-[#257455]" />
          신청 완료
        </li>
        <li aria-current="step" className="flex flex-col items-center gap-1.5 border-x border-[#e9eff7] text-[#225bb0] sm:flex-row sm:justify-center sm:gap-2">
          <FiClock aria-hidden="true" className="text-base" />
          프로필 검토 중
        </li>
        <li className="flex flex-col items-center gap-1.5 text-[#62758c] sm:flex-row sm:justify-center sm:gap-2">
          <FiHeart aria-hidden="true" className="text-base" />
          소개 준비
        </li>
      </ol>
    </section>
  );
}

function Hero({ journey, onAction }) {
  if (journey.phase === "review") return <ProfileReviewCard journey={journey} />;
  return (
    <section className={ui.hero} aria-label="현재 소개 상태">
      <h2 className={ui.heading}>{journey.title}</h2>
      {journey.description ? <p className={ui.copy + " mt-1.5"}>{journey.description}</p> : null}
      {journey.startMs && ["confirmed", "meeting_day", "meeting_tomorrow", "meeting_soon"].includes(journey.phase) ? (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-[#f8fafc] px-3 py-3 text-sm font-bold text-[#31527a]"><FiCalendar className="shrink-0"/> {conciseTime(journey.startMs)}</p>
      ) : null}
      {journey.actionable && journey.cta && journey.phase !== "candidate" && journey.phase !== "schedule_action" ? <button type="button" onClick={onAction} className={ui.primary + " mt-4 w-full sm:w-auto"}>{journey.cta}<FiArrowRight aria-hidden="true"/></button> : null}
    </section>
  );
}

function JourneyProgress({ journey }) {
  if (!["candidate", "accepted", "mutual", "schedule_action", "schedule_wait", "confirmed", "meeting_tomorrow", "meeting_soon", "meeting_day", "feedback", "result", "result_waiting"].includes(journey.phase)) return null;
  const current = journey.step === 5 ? 5 : Math.max(1, journey.step || 1);
  return (
    <section className="rounded-[22px] border border-[#e5ebf5] bg-white px-3 py-5 sm:px-5" aria-label="소개 진행 단계">
      <h3 className="mb-4 px-2 text-[14px] font-extrabold text-[#183450]">우리의 만남 여정</h3>
      <ol className="grid grid-cols-5 gap-0.5">
        {STEPS.map(({title,Icon},i) => {
          const step = i + 1;
          const done = step < current || (current === 5 && journey.phase === "result");
          const active = step === current && journey.phase !== "result";
          return <li key={title} className="relative min-w-0 text-center">
            {i > 0 && <span aria-hidden="true" className={`absolute right-1/2 top-[19px] h-[2px] w-full -translate-y-1/2 ${done || active ? "bg-[#94b8fa]" : "bg-[#e4eaf3]"}`}/>}
            <span className={`relative z-10 mx-auto flex h-[38px] w-[38px] items-center justify-center rounded-full border ${done ? "border-[#256bd4] bg-[#256bd4] text-white" : active ? "border-[#256bd4] bg-[#edf4ff] text-[#256bd4] ring-[3px] ring-[#e4efff]" : "border-[#e1e8f1] bg-[#f7f9fc] text-[#8ea0b6]"}`}>
              {done ? <FiCheck aria-hidden="true"/> : <Icon aria-hidden="true"/>}
            </span>
            <span className={`mt-2 block break-keep text-[10px] font-bold leading-4 sm:text-[11px] ${active ? "text-[#225ebd]" : done ? "text-[#3d5c7b]" : "text-[#9aaabc]"}`}>{title}</span>
          </li>;
        })}
      </ol>
    </section>
  );
}

function PastIntroductions({ items = [], loading, error, onLoad }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  // These records are limited to terminal, participant-authorized match summaries.
  // An old match cannot be opened through the CURRENT match's ResultTab.
  const visibleItems = items.filter((item) => item?.id && item?.label);

  useEffect(() => {
    if (!selected) return undefined;
    const onEscape = (event) => { if (event.key === "Escape") setSelected(null); };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [selected]);

  if (!loading && !error && !visibleItems.length) return null;
  return (
    <>
      <section className={ui.panel}>
        <button type="button" aria-expanded={open} onClick={() => { const next = !open; setOpen(next); if (next) onLoad?.(); }} className="flex w-full items-center justify-between gap-3 text-left">
          <span className="text-[15px] font-extrabold text-[#183450]">지난 소개</span>
          {open ? <FiChevronUp className="text-[#7c90aa]"/> : <FiChevronDown className="text-[#7c90aa]"/>}
        </button>
        {open ? <div className="mt-4 border-t border-[#edf0f5] pt-3">
          {loading ? <p role="status" className="text-sm text-[#71839a]">지난 소개를 불러오고 있어요.</p> :
            error ? <p role="alert" className="text-sm text-[#a25b5b]">지난 소개를 불러오지 못했어요.</p> :
            !visibleItems.length ? <p className="text-sm text-[#71839a]">조회 가능한 기록이 없어요.</p> :
            <ul className="space-y-2">{visibleItems.slice(0, 3).map((item) =>
              <li key={item.id} className="flex items-center justify-between gap-2 rounded-xl bg-[#f7f9fc] px-3 py-3">
                <div className="min-w-0"><p className="text-[13px] font-bold text-[#294963]">{item.label}</p>
                  <p className="mt-1 text-xs text-[#748aa0]">{item.dateMs ? getSeoulDay(item.dateMs) : "일자 정보 없음"}</p>
                </div>
                <button type="button" onClick={() => setSelected(item)} className="shrink-0 rounded-lg px-2 py-2 text-xs font-extrabold text-[#286ad3] transition hover:bg-[#eaf2fe] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#286ad3]">
                  결과 보기 <FiArrowRight className="inline"/>
                </button>
              </li>)}</ul>}
        </div> : null}
      </section>
      {selected ? <div className="fixed inset-0 z-[10020] flex items-center justify-center bg-[#152b45]/55 px-4 py-6 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
        <div role="dialog" aria-modal="true" aria-labelledby="tw-history-result-title" className="w-full max-w-[380px] rounded-[22px] bg-white p-5 shadow-[0_24px_80px_rgba(0,0,0,.20)] sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h3 id="tw-history-result-title" className="text-lg font-black text-[#142c46]">지난 소개 결과</h3>
            <button type="button" autoFocus onClick={() => setSelected(null)} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f2f5f9] text-[#597089]" aria-label="결과 창 닫기"><FiX/></button>
          </div>
          <div className="mt-5 rounded-2xl bg-[#f4f7fb] px-4 py-4">
            <div className="text-xs font-semibold text-[#7990a7]">진행 결과</div>
            <div className="mt-1 text-xl font-extrabold text-[#203f60]">{selected.label}</div>
            <div className="mt-3 text-sm font-medium text-[#617c98]">{selected.dateMs ? getSeoulDay(selected.dateMs) : "일자 정보 없음"}</div>
          </div>
          <p className="mt-4 break-keep text-[13px] leading-6 text-[#637b94]">현재 확인할 수 있는 지난 소개 기록이에요. 상대방의 상세정보와 개인 피드백은 이 화면에 표시되지 않아요.</p>
          <button type="button" onClick={() => setSelected(null)} className="mt-5 h-12 w-full rounded-xl bg-[#286ad3] text-sm font-extrabold text-white transition hover:bg-[#195ab9]">확인</button>
        </div>
      </div> : null}
    </>
  );
}

function PostMeetingFeedbackGuide({ onOpenPartnerProfile, profileLoading = false, profileError = "", canViewPartnerProfile = false }) {
  return (
    <section className={ui.panel} aria-label="만남 후 진행 안내">
      <h3 className="text-[16px] font-extrabold text-[#163553]">만남 후, 이렇게 이어져요</h3>
      <p className="mt-2 break-keep text-[13px] leading-6 text-[#607891]">만남 결과와 다음 만남 의사를 48시간 안에 알려주세요.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {[
          ["01", "만남 여부 확인", "실제로 만났는지 알려주세요."],
          ["02", "호감 의사 선택", "다시 만나고 싶은지 선택해요."],
          ["03", "연락처 공개", "두 분 모두 희망·동의할 때만 공개해요."],
        ].map(([number,title,desc]) => (
          <div key={number} className="rounded-2xl bg-[#f5f8fd] px-4 py-3">
            <div className="text-[11px] font-black text-[#316bd2]">{number}</div>
            <div className="mt-1 text-[13px] font-extrabold text-[#203f5d]">{title}</div>
            <p className="mt-1 break-keep text-[12px] leading-5 text-[#71859b]">{desc}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[12px] leading-5 text-[#71859b]">상대의 선택은 공개되지 않으며, 한쪽이라도 동의하지 않으면 연락처를 공개하지 않아요. 불편하거나 만나지 못했다면 사실대로 선택해주세요.</p>
      {canViewPartnerProfile ? (
        <button type="button" onClick={onOpenPartnerProfile} disabled={profileLoading} className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-solid border-[#cbdcf4] bg-[#f4f8ff] px-4 text-[13px] font-extrabold text-[#2764ba] transition hover:bg-[#e8f1ff] disabled:opacity-60">
          <FiHeart aria-hidden="true"/> {profileLoading ? "프로필 불러오는 중..." : "오늘 만난 상대 프로필 다시 보기"}
        </button>
      ) : null}
      {profileError ? <p role="alert" className="mt-2 text-[12px] font-semibold text-rose-600">{profileError}</p> : null}
    </section>
  );
}

export default function IntroJourneyTab({ journey, application, activeTab, onChangeTab, onOpenFeedback, onGoMy, onOpenPartnerProfile, profileLoading, profileError, canViewPartnerProfile, children, historyItems, historyLoading, historyError, onLoadHistory }) {
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    const phases = ["mutual", "confirmed", "result"];
    if (!phases.includes(journey.phase) || !application?.id) return undefined;
    const key = `tw:intro:milestone:${application.id}:${journey.phase}`;
    try {
      if (window.sessionStorage.getItem(key)) return undefined;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Private browsing may disable session storage. UI works without the effect.
      return undefined;
    }
    setCelebrate(true);
    const timer = window.setTimeout(() => setCelebrate(false), 550);
    return () => window.clearTimeout(timer);
  }, [application?.id, journey.phase]);
  const currentIsResult = journey.phase === "result" || journey.phase === "result_waiting" || journey.phase === "feedback";
  const showCandidate = journey.phase === "candidate" || journey.phase === "accepted" || journey.phase === "mutual";
  const showSchedule = ["deposit_pending", "mutual", "schedule_action", "schedule_wait", "confirmed", "meeting_tomorrow", "meeting_soon", "meeting_day"].includes(journey.phase);
  const showResult = currentIsResult && journey.phase !== "feedback";
  const requestedDetail = activeTab === "schedule" ? (showSchedule ? "schedule" : "") : activeTab === "result" ? (showResult ? "result" : "") : activeTab === "candidate" ? (showCandidate ? "candidate" : "") : "";
  const defaultDetail = showSchedule ? "schedule" : showCandidate ? "candidate" : showResult ? "result" : "";
  const detail = requestedDetail || defaultDetail;
  const handleAction = () => {
    if (journey.target === "feedback") return onOpenFeedback?.();
    if (journey.target === "deposit" || journey.target === "status" || journey.target === "profile") return onGoMy?.(journey.target);
    const desired = journey.target === "result" ? "result" : journey.target === "schedule" ? "schedule" : "candidate";
    onChangeTab?.(desired);
    // The hero button only navigates. The actual arrival report is submitted with a venue photo.
    window.requestAnimationFrame?.(() => window.requestAnimationFrame?.(() => {
      const targetId = journey.phase === "meeting_day" && journey.cta === "현장 도착 알리러 가기"
        ? "tw-meeting-arrival" : "tw-intro-detail";
      document.getElementById(targetId)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }));
  };
  return (
    <div className="space-y-4 pb-4">
      {journey.phase !== "deposit_pending" ? <div className={celebrate ? "tw-intro-celebrate" : ""}><Hero journey={journey} onAction={handleAction}/></div> : null}

      {journey.phase === "feedback" ? <PostMeetingFeedbackGuide onOpenPartnerProfile={onOpenPartnerProfile} profileLoading={profileLoading} profileError={profileError} canViewPartnerProfile={canViewPartnerProfile}/> : null}
      {showSchedule && detail !== "schedule" ? <button type="button" onClick={() => onChangeTab?.("schedule")} className={ui.secondary + " w-full"}>일정·약속 보기 <FiArrowRight className="inline"/></button> : null}
      {showCandidate && !showSchedule && detail !== "candidate" ? <button type="button" onClick={() => onChangeTab?.("candidate")} className={ui.secondary + " w-full"}>상대 프로필 확인 <FiArrowRight className="inline"/></button> : null}
      {detail ? <div id="tw-intro-detail" className="tw-intro-detail scroll-mt-32">{children?.[detail] || null}</div> : null}
      <PastIntroductions items={historyItems} loading={historyLoading} error={historyError} onLoad={onLoadHistory}/>
      <style jsx global>{`.tw-intro-wicky{animation:tw-intro-float 2.4s ease-in-out 2;transform-origin:50% 85%}@keyframes tw-intro-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}.tw-intro-detail > section{border-radius:18px;border-color:var(--tw-dashboard-line)}.tw-intro-celebrate{animation:tw-intro-welcome .45s ease-out both}@keyframes tw-intro-welcome{from{transform:scale(.985);opacity:.7}to{transform:scale(1);opacity:1}}@media(prefers-reduced-motion:reduce){.tw-intro-wicky,.tw-intro-celebrate{animation:none}}`}</style>
    </div>
  );
}
