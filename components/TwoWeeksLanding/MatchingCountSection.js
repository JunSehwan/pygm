import { useEffect, useRef, useState } from "react";
import metricPolicy from "../../functions/shared/twoWeeksPublicMetricPolicy";
import styles from "./ConversionLanding.module.css";

const { BASE_PROPOSAL_COUNT } = metricPolicy;

export default function MatchingCountSection({total=BASE_PROPOSAL_COUNT}) {
  const sectionRef = useRef(null);
  const displayedRef = useRef(0);
  const [displayed, setDisplayed] = useState(0);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) { setInView(true); return undefined; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setInView(true); observer.disconnect(); }
    }, { threshold: 0.2 });
    if (sectionRef.current) observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) return undefined;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const start = displayedRef.current;
    const startedAt = performance.now();
    let frame;
    const update = (value) => {
      displayedRef.current = value;
      setDisplayed(value);
    };
    const stop = () => { cancelAnimationFrame(frame); update(total); };
    const tick = (now) => {
      const progress = Math.min(1, (now - startedAt) / 1300);
      update(Math.round(start + (total - start) * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    const preferenceChanged = () => { if (motion.matches) stop(); };
    if (motion.matches || start === total) stop();
    else frame = requestAnimationFrame(tick);
    motion.addEventListener("change", preferenceChanged);
    return () => { cancelAnimationFrame(frame); motion.removeEventListener("change", preferenceChanged); };
  }, [total, inView]);

  return <section ref={sectionRef} className={styles.matchingCount} aria-labelledby="tw-matching-count-title">
    <div>
      <p className={styles.eyebrow}>소개에서 약속까지, 한 사람씩 신중하게</p>
      <h2 id="tw-matching-count-title" aria-label={`누적 소개 제안 ${total.toLocaleString("ko-KR")}건`}>
        누적 소개 제안 <strong data-matching-count aria-hidden="true">{displayed.toLocaleString("ko-KR")}<small>건</small></strong>
      </h2>
    </div>
  </section>;
}
