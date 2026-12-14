import { WICKY_POSES } from "../TwoWeeksShared/visualBrand";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "firebaseConfig";
import { FiArrowRight, FiBriefcase, FiChevronDown, FiChevronLeft, FiChevronRight, FiCoffee, FiHeart, FiMapPin, FiMessageCircle, FiShield, FiUserCheck } from "react-icons/fi";
import { GUIDE_URL, KAKAO_INQUIRY_URL, REGISTER_URL } from "./constants";
import { MATCHING_FEE, DEPOSIT_MALE, DEPOSIT_FEMALE, WON } from "../../constants/pricing";

// Entrance animation only activates when content enters the viewport. No scroll hijacking.
function Reveal({children,className="",delay=0}) {
 const ref=useRef(null); const [seen,setSeen]=useState(false);
 useEffect(()=>{const el=ref.current;if(!el)return; if(typeof IntersectionObserver === "undefined"){setSeen(true);return;}
  const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setSeen(true);observer.disconnect();}},{threshold:0.08});
  observer.observe(el);return()=>observer.disconnect();},[]);
 return <div ref={ref} className={`tw-reveal ${seen?"tw-inview":""} ${className}`} style={{transitionDelay:`${delay}ms`}}>{children}</div>;
}

const meetingPrinciples = [
  {
    number: "01",
    title: "거리는 연애에서 중요합니다.",
    label: "생활권 매칭",
    description: "가까워야 만나기 쉬우니까. 활동지역과 가능한 시간을 함께 살펴요.",
    icon: FiMapPin,
  },
  {
    number: "02",
    title: "공감이 형성되어야 합니다.",
    label: "매력·취향 중심 매칭",
    description: "누구나 끌리는 포인트는 다르니까. 취향과 생활습관도 고려해요.",
    icon: FiHeart,
  },
  {
    number: "03",
    title: "직접 만나야 합니다.",
    label: "만남 준비·운영",
    description: "좋은 인연은 약속으로 이어져야 하니까. 날짜와 장소를 함께 조율해요.",
    icon: FiCoffee,
  },
  {
    number: "04",
    title: "부담스럽지 않아야 합니다.",
    label: "가벼운 시작",
    description: "식사 대신 1시간 카페에서 만나요. 가입과 소개 확인은 무료예요.",
    icon: FiMessageCircle,
  },
];

export function StorySection() {
  return (
    <section id="story" aria-labelledby="tw-values-title" className="tw-screen-section bg-[#e9f1fb]">
      <div className="mx-auto w-full max-w-5xl px-5 md:px-8">
        <div className="text-center">
          {/* <p className="text-[13px] font-extrabold tracking-[.12em] text-[#3068d9]">투윅스가 중요하게 생각하는 것</p> */}
          <h2 id="tw-values-title" className="tw-heading mx-auto mt-4 max-w-[780px]">좋은 인연을 실제로 만나보세요.</h2>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 md:mt-10">
          {meetingPrinciples.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.number} className="h-full rounded-[26px] border border-[#e1eaf5] bg-white px-6 py-7 shadow-[0_14px_38px_rgba(23,66,117,0.045)] md:px-7 md:py-8">
                <div className="flex items-start justify-between gap-4">
                  <span className="flex h-14 w-14 items-center justify-center rounded-[18px] bg-[#feedff] text-[#d93079]" aria-hidden="true"><Icon size={27} /></span>
                  <span className="text-[13px] font-extrabold tracking-[.14em] text-[#9aabc0]">{item.number}</span>
                </div>
                <h3 className="mt-6 break-keep text-[clamp(1.35rem,2.2vw,1.72rem)] font-black leading-[1.32] tracking-[-.055em] text-[#142d4c]">{item.title}</h3>
                <p className="mt-3 text-[14px] font-extrabold text-[#3068d9]">{item.label}</p>
                <p className="mt-2 break-keep text-[14px] leading-7 text-[#677e96]">{item.description}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

const processSteps = [
  ["01", "먼저 신청해두세요", "프로필과 희망조건을 등록하면, 소개 가능할 때 연락드려요."],
  ["02", "한 사람씩, 직접 결정해요", "프로필을 보고 마음에 들면 수락, 아니라면 패스해도 괜찮아요."],
  ["03", "마음이 통했다면 약속을 잡아요", "양쪽 수락 후 이용료·보증금 확인을 거쳐 날짜·카페를 조율해요."],
  ["04", "실제 만남에 집중하세요", "약속 안내와 도착확인, 만남 이후 피드백까지 도와드려요."],
];
export function ProcessSection() { return (
  <section id="how" className="tw-screen-section bg-[#eaf1f9]">
    <div className="mx-auto w-full max-w-5xl px-5 md:px-8">
      <Reveal className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="tw-heading">투윅스는, 소개를 실제 만남으로 잇는 서비스입니다.</h2>
          <p className="tw-lead mt-3">신청 후에는 일상대로. 필요한 순간에만 확인하세요.</p>
        </div>
        <a href={GUIDE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-bold text-[#3068d9]">이용방법 자세히 <FiArrowRight /></a>
      </Reveal>
      <div className="mt-8 grid gap-x-12 gap-y-1 sm:grid-cols-2">
        {[processSteps.slice(0, 2), processSteps.slice(2)].map((column, i) => (
          <div key={i} className="tw-timeline-rail relative">
            {column.map(([number, title, desc], j) => (
              <Reveal key={number} delay={j*70} className="relative flex gap-4 py-3">
                <span className="relative z-10 mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-solid border-[#dbe7fc] bg-white text-[12px] font-black text-[#3068d9]">{number}</span>
                <div className="min-w-0 pb-5">
                  <h3 className="text-[16px] font-extrabold text-[#183451]">{title}</h3>
                  <p className="mt-1.5 break-keep text-[13px] leading-6 text-[#687f95]">{desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        ))}
      </div>
    </div>
  </section>
); }
// 데모 대화는 설명용 가상 시나리오입니다. 고객 메시지나 상담 DB를 조회하지 않습니다.
const FIT_IN_DEMO = [
  {
    short: "희망조건 상담", title: "어떤 분을 찾으세요?",
    question: "강남·서초 근처에서 퇴근 후 만날 수 있는 분이면 좋겠어요.",
    reply: "좋아요! 희망 연령대와 중요하게 생각하는 가치관도 편하게 알려주세요.",
    foot: "원하는 만남을 구체적으로 이야기해요",
  },
  {
    short: "회원풀 검토", title: "조건을 함께 살펴봐요",
    question: "30대 중후반에 결혼 생각이 비슷한 분을 만나보고 싶어요.",
    reply: "현재 신청하신 분들 가운데 생활권과 희망조건이 맞는 분이 있는지 검토할게요.",
    foot: "실제 회원의 등록정보를 바탕으로 확인해요",
  },
  {
    short: "소개 준비", title: "인연이 있다면 한 분씩",
    question: "지금 조건이 맞는 분이 없으면 어떻게 되나요?",
    reply: "필요하면 추가 모집을 검토해요. 적합한 분이 있을 때 기존 소개 절차에 따라 제안드릴게요.",
    foot: "소개를 보장하거나 자동으로 연결하지 않아요",
  },
];

export function FitInSection() {
  const [step, setStep] = useState(0);
  const touchX = useRef(null);
  const active = FIT_IN_DEMO[step];
  const goTo = (next) => setStep(Math.max(0, Math.min(FIT_IN_DEMO.length - 1, next)));
  return (
    <section className="tw-screen-section py-16 md:py-20 bg-[#eaf1f9]" aria-labelledby="tw-fit-title">
      <div className="mx-auto grid w-full max-w-5xl items-center gap-10 px-5 md:px-8 lg:grid-cols-[1fr_390px] lg:gap-16">
        <Reveal>
          <div className="mx-auto max-w-[470px] lg:mx-0">
            <p className="text-[14px] font-bold text-[#3068d9]">여성 회원을 위한 FIT-IN 상담</p>
            <h2 id="tw-fit-title" className="tw-heading mt-4">원하는 스타일이<br />조금 더 분명하다면?</h2>
            <p className="tw-lead mt-5">퇴근 후 만날 수 있는 동네부터<br />중요하게 생각하는 가치관까지.<br />매니저에게 원하는 조건을 알려주세요.</p>
            <div className="mt-7 flex flex-wrap items-center gap-2 text-[14px] font-semibold text-[#526c89]">
              {['희망조건 상담', '회원 검토', '한 사람 제안'].map((label, i) => <span key={label} className="inline-flex items-center gap-2">{i > 0 && <FiChevronRight className="text-[#b6c4d6]" aria-hidden="true" />}{label}</span>)}
            </div>
            <a href={KAKAO_INQUIRY_URL} target="_blank" rel="noopener noreferrer" className="tw-btn-primary mt-8">오픈채팅에서 이야기하기 <FiArrowRight /></a>
            <p className="mt-4 max-w-[380px] text-[13px] leading-6 text-[#6d8199]">추가 모집이나 소개는 보장하지 않으며, 기존 매칭 기준에 따라 검토해요.</p>
          </div>
        </Reveal>
        <Reveal delay={110}>
          <div className="tw-fit-phone mx-auto w-full max-w-[354px] overflow-hidden rounded-[34px] bg-white shadow-[0_22px_70px_rgba(29,61,95,.12)]"
            onTouchStart={(event) => { touchX.current = event.touches[0]?.clientX ?? null; }}
            onTouchEnd={(event) => {
              if (touchX.current === null) return;
              const delta = (event.changedTouches[0]?.clientX ?? touchX.current) - touchX.current;
              if (Math.abs(delta) > 45) goTo(step + (delta < 0 ? 1 : -1));
              touchX.current = null;
            }}>
            <div className="flex items-center justify-between border-b border-solid border-[#e9eef5] px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#eaf2ff]"><img src={WICKY_POSES.phone} alt="" className="h-10 w-10 object-contain" /></div>
                <div><p className="text-[16px] font-extrabold text-[#193653]">윅키와 상담하기</p><p className="text-[12px] text-[#7489a0]">가상 대화 미리보기</p></div>
              </div>
              <span className="text-[13px] font-bold text-[#6485b0]">{step + 1} / {FIT_IN_DEMO.length}</span>
            </div>
            <div key={step} aria-live="polite" className="tw-fit-chat-enter flex min-h-[340px] flex-col justify-center gap-5 bg-[#f3f6fa] px-5 py-7">
              <p className="text-center text-[13px] font-semibold text-[#627e9d]">{active.title}</p>
              <div className="ml-auto max-w-[92%] rounded-[20px] rounded-tr-[5px] bg-[#dbe9ff] px-4 py-3.5 text-[15px] font-medium leading-[1.65] text-[#17344f]">{active.question}</div>
              <div className="flex items-start gap-2.5">
                <div className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-[11px] font-black text-[#3068d9]">2W</div>
                <div className="max-w-[86%] rounded-[20px] rounded-tl-[5px] bg-white px-4 py-3.5 text-[15px] leading-[1.65] text-[#29445f] shadow-[0_2px_12px_rgba(45,70,96,.045)]">{active.reply}</div>
              </div>
            </div>
            <div className="flex items-center justify-between px-5 py-4">
              <button type="button" aria-label="이전 상담 예시" disabled={step === 0} onClick={() => goTo(step - 1)} className="grid h-10 w-10 place-items-center rounded-full bg-[#f2f6fb] text-[#315677] disabled:opacity-30"><FiChevronLeft size={19} /></button>
              <div className="flex items-center gap-2" aria-label="상담 예시 단계">{FIT_IN_DEMO.map((item, i) => <button key={item.short} type="button" aria-label={`${i + 1}단계 ${item.short}`} aria-current={step === i ? "step" : undefined} onClick={() => goTo(i)} className={`h-2.5 rounded-full transition-all ${step === i ? "w-7 bg-[#3068d9]" : "w-2.5 bg-[#d3e0f0]"}`} />)}</div>
              <button type="button" aria-label="다음 상담 예시" disabled={step === FIT_IN_DEMO.length - 1} onClick={() => goTo(step + 1)} className="grid h-10 w-10 place-items-center rounded-full bg-[#f2f6fb] text-[#315677] disabled:opacity-30"><FiChevronRight size={19} /></button>
            </div>
          </div>
          <p className="mx-auto mt-3 max-w-[354px] text-center text-[13px] leading-5 text-[#6e8299]">설명용 가상 대화예요. 좌우로 넘겨보세요.</p>
        </Reveal>
      </div>
    </section>
  );
}

// These four anonymized excerpts were supplied by the service operator for landing-page use.
// Confirm public-display consent before deploying customer quotations to production.
const CURATED_MEETING_REVIEWS = [
  {
    id: "curated-kim-34", displayLabel: "김○○님", age: 34,
    content: "장소나 일정 부담 없이 알아서 선택까지 해줘서 만남이 편합니다.",
  },
  {
    id: "curated-park-37", displayLabel: "박○○님", age: 37,
    content: "괜찮은 분과 만남이 즐거웠어요. 지금까지 안 본 새로운 매칭 구조인 것 같은데, 알아서 한 번씩 소개해주니까 편했어요.",
  },
  {
    id: "curated-choi-31", displayLabel: "최○○님", age: 31,
    content: "괜찮은 사람이랑 만나서 재밌었어요! 1시간 만남이라 부담도 크게 없고, 약속 간 김에 근처 카페에서 만나 즐겁게 대화 나눴네요.",
  },
  {
    id: "curated-jeong-29", displayLabel: "정○○님", age: 29,
    content: "기분 좋게 만났네요 ㅋㅋㅋ 계속 소개 한 번 받아보려고요 ㅋㅋ 그리고 운영자님이 굉장히 친절해서 좋았어요.",
  },
];

export function AfterMeetingSection() {
  const [publishedReviews, setPublishedReviews] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lastStartIndex, setLastStartIndex] = useState(3);
  const listRef = useRef(null);

  // Preserve the existing admin-approved public-review feed; do not expose unapproved entries.
  useEffect(() => {
    let active = true;
    getDocs(query(collection(db, "twoweeksPublicReviews"),where("privacyPolicyVersion","==","private_org_v1")))
      .then((snapshot) => {
        if (!active) return;
        const approved = snapshot.docs
          .map((doc) => ({ id: doc.id, ...doc.data() }))
          .filter((review) => review.verified === true && String(review.content || "").trim())
          .sort((a, b) => String(b.publishedAtClient || "").localeCompare(String(a.publishedAtClient || "")));
        setPublishedReviews(approved);
      })
      .catch((error) => console.warn("[2WEEKS] public testimonials unavailable", error?.code || error?.message));
    return () => { active = false; };
  }, []);

  const normalizeReviewText = (content) => String(content || "").replace(/[\s.,!?…\"'“”]/g, "");
  const curatedContents = new Set(CURATED_MEETING_REVIEWS.map((review) => normalizeReviewText(review.content)));
  const otherPublished = publishedReviews.filter((review) => !curatedContents.has(normalizeReviewText(review.content))).slice(0, 8);
  const reviews = [...CURATED_MEETING_REVIEWS, ...otherPublished];

  // On wide screens several cards are visible; only move until the last card is in view.
  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const updateLimit = () => {
      const card = container.querySelector("[data-review-card]");
      const step = (card?.getBoundingClientRect().width || 0) + 16;
      const limit = step > 16 ? Math.ceil(Math.max(0, container.scrollWidth - container.clientWidth) / step) : 0;
      setLastStartIndex(limit);
      setActiveIndex((previous) => Math.min(previous, limit));
    };
    updateLimit();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateLimit);
      return () => window.removeEventListener("resize", updateLimit);
    }
    const observer = new ResizeObserver(updateLimit);
    observer.observe(container);
    return () => observer.disconnect();
  }, [reviews.length]);

  const scrollToReview = (index) => {
    const targetIndex = Math.max(0, Math.min(lastStartIndex, index));
    const container = listRef.current;
    const firstCard = container?.querySelector("[data-review-card]");
    if (container && firstCard) {
      const step = firstCard.getBoundingClientRect().width + 16;
      container.scrollTo({ left: step * targetIndex, behavior: "smooth" });
    }
    setActiveIndex(targetIndex);
  };

  return (
    <section id="reviews" className="tw-screen-section bg-white !py-16 md:!py-20" aria-labelledby="tw-reviews-title">
      <div className="mx-auto w-full max-w-6xl min-w-0 px-5 md:px-8">
        <Reveal>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex min-w-0 items-center gap-4 md:gap-6">
              <img src={WICKY_POSES.search} alt="" className="h-[76px] w-[76px] shrink-0 object-contain sm:h-[95px] sm:w-[95px]" />
              <div className="min-w-0">
                <h2 id="tw-reviews-title" className="tw-heading">먼저 만나본 분들의 <span className="text-[#3068d9]">이야기.</span></h2>
                <p className="tw-lead mt-3">카페에서 만나본 경험을 전해드려요.</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <span className="mr-2 text-[13px] font-semibold tabular-nums text-[#8193a8]">{String(activeIndex + 1).padStart(2, "0")} / {String(reviews.length).padStart(2, "0")}</span>
              <button type="button" onClick={() => scrollToReview(activeIndex - 1)} disabled={activeIndex === 0} aria-label="이전 후기" className="grid h-11 w-11 place-items-center rounded-full border border-solid border-[#dde6f0] bg-white text-[#315879] transition hover:bg-[#f3f7fc] disabled:cursor-not-allowed disabled:opacity-35"><FiChevronLeft size={20} /></button>
              <button type="button" onClick={() => scrollToReview(activeIndex + 1)} disabled={activeIndex >= lastStartIndex} aria-label="다음 후기" className="grid h-11 w-11 place-items-center rounded-full border border-solid border-[#dde6f0] bg-white text-[#315879] transition hover:bg-[#f3f7fc] disabled:cursor-not-allowed disabled:opacity-35"><FiChevronRight size={20} /></button>
            </div>
          </div>
        </Reveal>
        <div
          ref={listRef}
          className="tw-feedback-scroll mt-9 flex min-w-0 snap-x snap-mandatory gap-4 overflow-x-auto pb-6"
          tabIndex={0}
          aria-label="투윅스 이용 후기 카드. 좌우로 이동하여 읽을 수 있어요."
          onScroll={(event) => {
            const node = event.currentTarget;
            const firstCard = node.querySelector("[data-review-card]");
            if (!firstCard) return;
            const index = Math.round(node.scrollLeft / (firstCard.getBoundingClientRect().width + 16));
            setActiveIndex((previous) => previous === index ? previous : Math.max(0, Math.min(lastStartIndex, index)));
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
              event.preventDefault();
              scrollToReview(activeIndex + (event.key === "ArrowRight" ? 1 : -1));
            }
          }}
        >
          {reviews.map((review, index) => (
            <article key={review.id} data-review-card className="flex min-h-[250px] w-[88%] min-w-0 shrink-0 snap-start flex-col rounded-[23px] border border-[#e2eaf3] bg-white px-6 py-7 shadow-[2px_10px_10px_rgba(26,37,63,.125)] sm:w-[47%] lg:w-[31.5%] md:px-7">
              <div className="flex items-center justify-between">
                <span className="text-[16px] font-extrabold tabular-nums text-[#89a0bb]">{String(index + 1).padStart(2, "0")}</span>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#edf4ff] text-[#3068d9]"><FiMessageCircle size={19} aria-hidden="true" /></span>
              </div>
              <blockquote className="mt-6 flex-1 break-keep text-[16px] font-bold leading-[1.8] tracking-[-.02em] text-[#193953] md:text-[17px]">“{review.content}”</blockquote>
              <div className="mt-6 border-t border-solid border-[#edf1f6] pt-5">
                <p className="text-[15px] font-extrabold text-[#3068d9]">{review.displayLabel || "익명 회원"}{review.age ? ` · ${review.age}세` : ""}</p>
                <p className="mt-1 text-[13px] text-[#8395a8]">투윅스 만남 후기</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function TrustPriceSection() {
  const checks = [
    { icon: FiUserCheck, title: "본인 확인", desc: "본인인증 정보를 기준으로 확인" },
    { icon: FiBriefcase, title: "직업 자료 검토", desc: "제출 자료를 기준으로 확인" },
    { icon: FiShield, title: "운영자 매칭 검토", desc: "생활권·선호조건을 함께 검토" },
  ];
  return (
    <>
      <section id="trust" className="tw-screen-section bg-white !py-16 md:!py-20" aria-labelledby="tw-trust-title">
        <div className="mx-auto w-full max-w-5xl px-5 text-center md:px-8">
          <Reveal>
            <h2 id="tw-trust-title" className="tw-heading">처음 만나는 사이니까,<br />기본 확인부터 꼼꼼하게.</h2>
            <p className="tw-lead mt-4">본인·직업 정보를 확인하고, 운영자가 소개 가능 여부를 검토합니다.</p>
          </Reveal>
          <div className="mt-9 grid gap-4 sm:grid-cols-3">
            {checks.map(({icon: Icon, title, desc}) => (
              <div key={title} className="rounded-[22px] border border-solid border-[#e7edf5] bg-[#fcfdff] px-5 py-7 text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-[18px] bg-[#ffefed] text-[#d968c2]"><Icon size={25} aria-hidden="true" /></span>
                <h3 className="mt-5 text-[17px] font-extrabold text-[#183853]">{title}</h3>
                <p className="mt-2 break-keep text-[14px] leading-6 text-[#73869c]">{desc}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 text-[13px] text-[#8393a7]">심사와 인증 결과는 회원별로 다를 수 있으며, 모든 소개를 보장하지는 않습니다.</p>
        </div>
      </section>
      <section id="price" className="tw-screen-section bg-[#f8f6f2] !py-16 md:!py-20" aria-labelledby="tw-price-title">
        <div className="mx-auto w-full max-w-4xl px-5 text-center md:px-8">
          <Reveal>
            <p className="text-[15px] font-extrabold text-[#3068d9]">이용 요금 안내</p>
            <h2 id="tw-price-title" className="tw-heading mt-4">신청은 무료, 만남은 신중하게.</h2>
            <p className="tw-lead mt-4">프로필 등록·소개 확인·수락까지 비용이 들지 않아요.</p>
            <div className="mx-auto mt-8 grid max-w-[640px] gap-3 text-left sm:grid-cols-2">
              <div className="rounded-[20px] border border-solid border-[#e1e5ec] bg-white p-5">
                <p className="text-[13px] font-bold text-[#60758d]">만남 성사 시 매칭비 · 남녀 공통</p>
                <p className="mt-2 text-[30px] font-black text-[#3068d9]">{WON(MATCHING_FEE)}</p>
              </div>
              <div className="rounded-[20px] border border-solid border-[#e1e5ec] bg-white p-5">
                <p className="text-[13px] font-bold text-[#60758d]">만남 보증금 · 반환 가능</p>
                <p className="mt-3 text-[16px] font-extrabold text-[#183b61]">남성 {WON(DEPOSIT_MALE)} · 여성 {WON(DEPOSIT_FEMALE)}</p>
              </div>
            </div>
            <p className="mx-auto mt-5 max-w-[630px] break-keep text-[14px] leading-7 text-[#4e647d]">
              매칭비는 양쪽 수락 후 일정 조율 전에 입금하고, 실제 만남이 확인되면 사용돼요.
              만남이 성사되지 않으면 이월하거나 별도 환불을 신청할 수 있어요.
              만남 보증금과 카페 음료비는 별도예요.
            </p>
            <p className="mx-auto mt-3 max-w-[620px] break-keep text-[12px] leading-6 text-[#76889b]">
              신규 요금정책 기준이며, 실제 입금액은 가입 시 적용 정책·기존 혜택·보유 보증금·별도 플랫폼 승인 여부에 따라 달라질 수 있어요.
            </p>
          </Reveal>
        </div>
      </section>
    </>
  );
}

const FAQ_ITEMS = [
  ["언제 비용을 내나요?", [
    "가입과 소개 확인·수락까지 무료예요. 양쪽이 수락한 후 일정 조율 전에 입금하며, 매칭비는 실제 만남이 확인됐을 때만 사용돼요. 만남이 성사되지 않으면 이월하거나 별도 환불을 요청할 수 있어요.",
    `신규 요금 기준 이용료는 남녀 모두 ${WON(MATCHING_FEE)}, 보증금은 남성 ${WON(DEPOSIT_MALE)}·여성 ${WON(DEPOSIT_FEMALE)}이에요. 기존 혜택이나 보유 잔액에 따라 실제 금액은 달라질 수 있어요.`,
  ]],
  ["보증금은 왜 필요한가요?", [
    "약속을 책임 있게 지키도록 돕는 별도 예치금이에요. 정상 만남 후 반환을 신청할 수 있으며, 취소·노쇼 시에는 규정에 따라 차감될 수 있어요.",
  ]],
  ["소개받으면 반드시 만나야 하나요?", [
    "아니요. 상대 프로필을 보고 수락하거나 이번 소개를 패스할 수 있어요.",
  ]],
  ["만남은 어디서, 얼마나 진행하나요?", [
    "양쪽 수락 후 입금 확인과 일정·장소 조율을 거쳐 카페에서 약 60분 동안 만나요. 음료는 각자 주문해요.",
  ]],
  ["연락처는 언제 공개되나요?", [
    "만남 후 두 분 모두 다시 만나고 싶고 연락처 공개에 동의한 경우에만 공유돼요.",
  ]],
  ["가입 가능한 나이와 지역은 어떻게 되나요?", [
    "현재 서울 남부 생활권을 중심으로 운영해요. 자세한 모집 대상은 신청 화면에서 확인해주세요.",
  ]],
  ["원하는 스타일의 상대가 없다면요?", [
    "현재 회원 중 맞는 분이 있는지 살펴보고, 필요하면 추가 모집을 검토해요. 소개는 보장되지 않아요.",
  ]],
];

export function FAQSectionNew() {
  const [opened, setOpened] = useState(null);
  return (
    <section id="faq" className="tw-screen-section py-16 md:py-20">
      <div className="mx-auto w-full min-w-0 max-w-4xl px-5 md:px-8">
        <h2 className="tw-heading text-center">자주 묻는 질문</h2>
        <p className="tw-lead mt-3 text-center">신청하기 전에 궁금한 내용을 확인해보세요.</p>
        <div className="mt-8 grid w-full min-w-0 gap-3">
          {FAQ_ITEMS.map(([question, paragraphs], index) => {
            const isOpen = opened === index;
            return (
              <div key={question} className="tw-faq-card w-full min-w-0 overflow-hidden rounded-[18px] border border-solid border-[#e5ebf3] bg-white">
                <button type="button" id={`tw-faq-toggle-${index}`} aria-controls={`tw-faq-answer-${index}`} aria-expanded={isOpen}
                  onClick={() => setOpened(isOpen ? null : index)} className="flex w-full min-w-0 items-center justify-between gap-4 px-5 py-[19px] text-left md:px-7">
                  <span className="min-w-0 flex-1 break-keep text-[16px] font-extrabold leading-7 text-[#193853] md:text-[17px]">{question}</span>
                  <FiChevronDown className={`shrink-0 text-lg text-[#7591b1] transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                <div id={`tw-faq-answer-${index}`} role="region" aria-labelledby={`tw-faq-toggle-${index}`} hidden={!isOpen} className="w-full min-w-0 border-t border-solid border-[#edf1f6] bg-[#f8fbff] px-5 py-5 md:px-7">
                  <div className="space-y-4">{paragraphs.map((paragraph, paragraphIndex) => <p key={paragraphIndex} className="break-keep text-[15px] leading-[1.85] text-[#516a83] md:text-[16px]">{paragraph}</p>)}</div>
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-7 text-center text-[14px] leading-6 text-[#6d8199]">더 자세한 기준은 <Link href={GUIDE_URL} target="_blank" rel="noopener noreferrer" className="font-extrabold text-[#3068d9] underline underline-offset-4">서비스 상세안내</Link>에서 확인할 수 있어요.</p>
      </div>
    </section>
  );
}
