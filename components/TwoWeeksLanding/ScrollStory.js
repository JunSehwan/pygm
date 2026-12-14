import { Fragment, useEffect, useRef, useState } from "react";
import { FiArrowRight, FiCheck, FiCheckCircle, FiClipboard, FiUserCheck, FiHeart, FiCalendar, FiCoffee, FiLock, FiMapPin, FiSliders, FiMessageCircle } from "react-icons/fi";
import useLandingMedia from "./useLandingMedia";
import useStageViewport from "./useStageViewport";
import styles from "./ConversionLanding.module.css";

const STEPS = [
  { title: "가입·프로필 등록", Icon: FiClipboard, headline: "나를 알려주면,\n소개가 시작돼요.", text: "본인인증 후 사진과 직업,\n활동지역·가능한 시간을 등록해요.", tags: ["사진 3장 이상", "직업 인증자료"] },
  { title: "매칭매니저 검토", Icon: FiUserCheck, headline: "조건을 넘어,\n잘 맞을 이유를 찾아요.", text: "생활권과 취향·가치관을 함께 살펴,\n매칭매니저가 소개를 검토해요.", tags: ["데이터 매칭", "매니저의 검토"] },
  { title: "소개 제안 도착", Icon: FiHeart, headline: "어떤 사람인지,\n알고 선택해요.", text: "사진과 프로필, 소개 이유를 확인해요.\n마음에 들면 수락, 아니면 패스.", tags: ["사진·직업·가치관", "수락과 패스는 자유"] },
  { title: "일정·카페 조율", Icon: FiCalendar, headline: "두 사람의 선택이,\n하나의 약속으로.", text: "서로 수락하고 입금을 확인하면,\n날짜와 카페를 함께 정해요.", tags: ["양측 수락 후 입금 안내", "가능한 일정·생활권 조율"] },
  { title: "카페에서 첫 만남", Icon: FiCoffee, headline: "화면 밖에서,\n진짜 매력을 만나요.", text: "가까운 카페에서 약 60분.\n긴 식사 부담 없이 대화를 나눠요.", tags: ["약 60분 커피 소개팅", "카페 음료는 각자 결제"] },
  { title: "피드백·연락처 연결", Icon: FiMessageCircle, headline: "다음 만남도,\n서로 원할 때만.", text: "만남 후 피드백을 남겨주세요.\n두 사람 모두 동의할 때 연락처를 연결해요.", tags: ["만남 후 피드백", "상호 동의 시 연락처 연결"] },
];
const THUMBS = ["portrait", "outdoor", "cafe"];
function StepVisual({ index }) {
  if (index === 0) return <div className={styles.sceneForm} aria-hidden="true"><div className={styles.sceneLabel}><FiClipboard/>내 프로필 준비<FiCheckCircle/></div><div className={styles.scenePhotos}>{THUMBS.map(name => <img key={name} src={`/images/twoweeks/landing/intro-example-man-${name}-thumb.webp`} width="180" height="240" alt="" loading="lazy"/>)}</div><div className={styles.sceneFields}><span>활동지역</span><b>강남·서초</b><span>가능한 시간</span><b>토요일 낮</b></div><div className={styles.sceneSuccess}><FiCheck/>본인인증·프로필 등록</div></div>;
  if (index === 1) return <div className={styles.sceneReview} aria-hidden="true"><div><FiMapPin/><span>생활권·시간</span><FiSliders/><span>취향·가치관</span></div><span className={styles.reviewLine}/><div className={styles.managerNode}><FiUserCheck/><strong>매칭매니저 검토</strong><span>조건 너머, 만나볼 이유까지</span></div></div>;
  if (index === 2) return <div className={styles.sceneProposal} aria-hidden="true"><div className={styles.sceneLabel}>나에게 도착할 소개<span>소개 예시</span></div><div className={styles.proposalPerson}><img src="/images/twoweeks/landing/intro-example-man-portrait-thumb.webp" width="180" height="240" alt="" loading="lazy"/><div><strong>서초산책러</strong><p>34세 · 178cm</p><p>중견기업 회사원</p></div></div><div className={styles.sceneTags}><span>강남·서초</span><span>비흡연</span><span>산책·전시</span></div><p className={styles.proposalReason}><FiCheck/>가까운 생활권, 겹치는 시간</p></div>;
  if (index === 3) return <div className={styles.sceneSchedule} aria-hidden="true"><div className={styles.sceneLabel}><FiCalendar/>가능한 일정을 맞춰요</div><div className={styles.dateOptions}><span>토요일 낮<FiCheck/></span><span>토요일 저녁</span><span>일요일 낮</span></div><div className={styles.appointment}><strong>토요일 <b>14:00</b></strong><span><FiMapPin/>서로 편한 동네 카페</span></div></div>;
  if (index === 4) return <div className={styles.sceneMeeting} aria-hidden="true"><FiCoffee/><strong>60<span>분</span></strong><p>커피 한 잔, 한 사람과.</p><span>부담은 가볍게, 대화는 편안하게.</span></div>;
  return <div className={styles.sceneConnection} aria-hidden="true"><div><span>나의 마음<FiHeart/>다시 만나고 싶어요</span><span>상대의 마음<FiHeart/>다시 만나고 싶어요</span></div><p><FiLock/>두 사람 모두 원할 때</p><strong>연락처 연결<FiCheckCircle/></strong></div>;
}

export default function CoffeeJourney() {
  const listRef = useRef(null);
  const anchors = useRef([]);
  const cards = useRef([]);
  const geometry = useRef({ top: 84, header: 32 });
  const { desktop, reduced } = useLandingMedia();
  const viewport = useStageViewport();
  const pinned = viewport.ready && viewport.height >= 280 && !reduced;
  const compact = !desktop && viewport.height < 550;
  const [activeIndex, setActiveIndex] = useState(0);
  useEffect(() => {
    if (!pinned) { setActiveIndex(0); return undefined; }
    let frame;
    const update = () => {
      frame = null;
      const first = cards.current[0];
      if (!first) return;
      const top = parseFloat(getComputedStyle(first).top) || 84;
      const header = first.querySelector("button").getBoundingClientRect().height;
      geometry.current = { top, header };
      let next = 0;
      anchors.current.forEach((anchor, index) => {
        if (anchor && anchor.getBoundingClientRect().bottom <= top + index * header + 2) next = index;
      });
      setActiveIndex(current => current === next ? current : next);
    };
    const schedule = () => { if (frame == null) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (listRef.current) observer?.observe(listRef.current);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [pinned, viewport.top, viewport.height, compact]);
  const goToStep = index => {
    const anchor = anchors.current[index];
    if (!anchor) return;
    const offset = pinned ? geometry.current.top + index * geometry.current.header : 84;
    const anchorTop = pinned ? anchor.getBoundingClientRect().bottom : cards.current[index].getBoundingClientRect().top;
    window.scrollTo({ top: anchorTop + window.scrollY - offset + 1, behavior: reduced ? "instant" : "smooth" });
  };
  return <section id="how" className={styles.journey} data-story-mode={pinned ? "pinned" : "flow"} data-story-compact={compact || undefined} style={{ "--story-top": `${viewport.top}px`, "--story-height": `${viewport.height}px` }} aria-labelledby="tw-journey-title"><div className={`${styles.container} ${styles.journeyLayout}`}>
    <div className={styles.journeyAside}><p className={styles.eyebrow}>소개부터 실제 만남까지</p><h2 id="tw-journey-title">소개부터,<br/>진짜 만남까지.</h2><p>한 사람을 소개받고,<br/>서로의 마음으로 다음 단계를 정해요.</p><div className={styles.journeyProgress} aria-label={`현재 ${activeIndex + 1}단계, 전체 6단계`}><strong>0{activeIndex + 1}</strong><span>/ 06</span><div><span style={{ width: `${(activeIndex + 1) / STEPS.length * 100}%` }}/></div></div><p className={styles.journeyGoal}>매칭 시작 후 약 2주 내 만남을 목표로 조율해요.</p></div>
    <div ref={listRef} className={styles.journeyList}>{STEPS.map(({ title, Icon, headline, text, tags }, index) => {
      const inactive = pinned && index !== activeIndex;
      return <Fragment key={title}><span ref={el => { anchors.current[index] = el; }} className={styles.processAnchor} data-process-anchor={index} aria-hidden="true"/><article ref={el => { cards.current[index] = el; }} className={styles.processCard} style={{ "--step-index": index }} data-process-step={index} data-current={!pinned || index === activeIndex} data-past={pinned && index < activeIndex}>
        <h3><button type="button" className={styles.processHeader} id={`tw-process-header-${index}`} aria-controls={`tw-process-body-${index}`} aria-expanded={!inactive} onClick={() => goToStep(index)}><span className={styles.processNumber}>0{index + 1}</span><Icon aria-hidden="true"/><span>{title}</span><span className={styles.processHeaderState} aria-hidden="true">{pinned && index < activeIndex ? <FiCheck/> : <FiArrowRight/>}</span></button></h3>
        <div id={`tw-process-body-${index}`} role="region" aria-labelledby={`tw-process-header-${index}`} aria-hidden={inactive || undefined} inert={inactive || undefined} className={styles.processBody}><div className={styles.processBodyInner}><div className={styles.processCopy}><h4>{headline}</h4><p>{text}</p><div className={styles.processTags}>{tags.map(tag => <span key={tag}>{tag}</span>)}</div>{index === 2 ? <a href="#profile-info" className={styles.textLink}>전체 프로필 예시 보기 <FiArrowRight aria-hidden="true"/></a> : null}</div><div className={styles.processVisual}><StepVisual index={index}/></div></div></div>
      </article></Fragment>;
    })}<div className={styles.processEnd} aria-hidden="true"/></div>
  </div></section>;
}
