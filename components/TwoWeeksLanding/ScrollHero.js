import { useEffect, useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { FiArrowDown, FiClock, FiCoffee, FiMapPin } from "react-icons/fi";
import ApplyLink from "./ApplyLink";
import useLandingMedia from "./useLandingMedia";
import useStageViewport from "./useStageViewport";
import { CURATED_MEETING_REVIEWS } from "./useLandingReviews";
import base from "./ConversionLanding.module.css";
import styles from "./ScrollCinema.module.css";

export default function ScrollHero() {
  const ref = useRef(null);
  const restoredAnchor = useRef(false);
  const { reduced } = useLandingMedia();
  const viewport = useStageViewport();
  const pinned = viewport.ready && viewport.height >= 280 && !reduced;
  useEffect(() => {
    if (!viewport.ready || restoredAnchor.current) return undefined;
    restoredAnchor.current = true;
    let id;
    try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return undefined; }
    const target = id && document.getElementById(id);
    const root = ref.current?.closest(".tw-landing");
    if (!target || !root?.contains(target)) return undefined;
    let active = true;
    let frame;
    const timers = [];
    const intentEvents = ["wheel", "touchstart", "pointerdown", "keydown"];
    const align = () => {
      if (!active || frame != null) return;
      frame = requestAnimationFrame(() => { frame = null; if (active) target.scrollIntoView({ block: "start", behavior: "instant" }); });
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(align);
    const stop = () => {
      active = false;
      if (frame != null) cancelAnimationFrame(frame);
      observer?.disconnect();
      timers.forEach(clearTimeout);
      intentEvents.forEach(event => window.removeEventListener(event, stop, true));
      window.removeEventListener("load", settle);
    };
    // Follow only the initial layout settlement: the hero, story and member feed
    // can each change page height. Any user gesture immediately takes control.
    function settle() {
      align();
      [250, 600, 1100].forEach(delay => timers.push(setTimeout(align, delay)));
      timers.push(setTimeout(stop, 1200));
    }
    observer?.observe(root);
    intentEvents.forEach(event => window.addEventListener(event, stop, { capture: true, passive: true }));
    if (document.readyState === "complete") settle();
    else window.addEventListener("load", settle, { once: true });
    return stop;
  }, [viewport.ready]);
  const { scrollYProgress: progress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const firstOpacity = useTransform(progress, [0, .14, .29], [1, 1, 0]);
  const firstY = useTransform(progress, [0, .29], [0, -74]);
  const firstScale = useTransform(progress, [0, .29], [1, .96]);
  const veilOpacity = useTransform(progress, [0, .16, .4], [1, 1, 0]);
  const shadeOpacity = useTransform(progress, [0, .22, .41, .65, 1], [0, 0, .66, .66, 0]);
  const photoScale = useTransform(progress, [0, 1], [1.025, 1.12]);
  const photoOpacity = useTransform(progress, [0, .65, 1], [1, 1, 0]);
  const reviewOpacity = useTransform(progress, [0, .27, .43, .65, .84], [0, 0, 1, 1, 0]);
  const reviewY = useTransform(progress, [0, .27, .43, .65, .84], [95, 95, 0, 0, -65]);
  const exitOpacity = useTransform(progress, [.65, 1], [0, 1]);
  const lineScale = useTransform(progress, [0, 1], [.04, 1]);
  const review = CURATED_MEETING_REVIEWS[0];
  const returnToIntro = () => {
    if (pinned && progress.get() > .18 && ref.current) window.scrollTo({ top: ref.current.offsetTop - viewport.top + 12, behavior: "instant" });
  };
  return <section ref={ref} className={styles.heroTrack} data-hero-mode={pinned ? "pinned" : "flow"} aria-labelledby="tw-coffee-title" style={{ "--hero-nav": `${viewport.top - 12}px`, "--hero-safe": `${viewport.height}px` }}>
    <div className={styles.heroStage}>
      <motion.div className={styles.heroPhoto} data-hero-photo style={pinned ? { scale: photoScale, opacity: photoOpacity } : undefined}><picture><source media="(max-width: 767px)" srcSet="/images/twoweeks/landing/hero-cafe-atmosphere-v3-mobile.webp"/><img src="/images/twoweeks/landing/hero-cafe-atmosphere-v3.webp" width="1672" height="941" alt="" fetchPriority="high" decoding="async"/></picture></motion.div>
      <motion.div className={styles.heroVeil} style={pinned ? { opacity: veilOpacity } : undefined}/>
      <motion.div className={styles.heroShade} style={{ opacity: pinned ? shadeOpacity : 0 }}/>
      <div className={`${base.container} ${styles.heroContent}`}>
        <motion.div className={styles.heroIntro} data-hero-intro onFocusCapture={returnToIntro} style={pinned ? { opacity: firstOpacity, y: firstY, scale: firstScale } : undefined}>
          {/* <p className={base.eyebrow}>소개는 온라인에서. 만남은 우리 동네에서.</p> */}
          <h1 id="tw-coffee-title"><span>우리동네 사는</span><strong>내 스타일,</strong><span>이제 진짜 만나요.</span></h1>
          <p className={styles.heroLead}>채팅보다 실제 만남.<br/>소개부터 약속까지, 투윅스가 함께해요.</p>
          <div className={styles.heroTags} aria-label="서비스 요약"><span><FiMapPin aria-hidden="true"/>서울 남부</span><span><FiCoffee aria-hidden="true"/>1:1 커피 소개팅</span><span><FiClock aria-hidden="true"/>약 60분</span></div>
          <div className={styles.heroActions}><ApplyLink location="hero"/><a href="#how" className={base.textLink}>어떻게 만나나요? <FiArrowDown aria-hidden="true"/></a></div>
        </motion.div>
        <motion.div className={styles.heroReview} data-hero-review style={pinned ? { opacity: reviewOpacity, y: reviewY } : undefined}>
          <p>먼저 만나본 분의 이야기</p><span className={styles.quoteMark} aria-hidden="true">“</span>
          <blockquote>{review.content}</blockquote>
          <p className={styles.reviewBy}>{review.displayLabel} · {review.age}세<span>투윅스 만남 후기</span></p>
        </motion.div>
        <div className={styles.heroScrollCue} aria-hidden="true"><span>소개에서, 실제 만남으로</span><FiArrowDown/><div><motion.span style={{ scaleX: pinned ? lineScale : 1 }}/></div></div>
      </div>
      <motion.div className={styles.heroExit} style={{ opacity: pinned ? exitOpacity : 0 }}/>
    </div>
  </section>;
}
