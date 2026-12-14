import { useEffect, useRef, useState } from "react";
import { FiArrowLeft, FiArrowRight, FiMessageCircle } from "react-icons/fi";
import useLandingMedia from "./useLandingMedia";
import base from "./ConversionLanding.module.css";
import styles from "./ScrollCinema.module.css";

export default function MarketingStoriesSection({ reviews = [] }) {
  const railRef = useRef(null);
  const { reduced } = useLandingMedia();
  const [current, setCurrent] = useState(0);
  const [limit, setLimit] = useState(0);
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return undefined;
    const update = () => {
      const card = rail.querySelector("[data-review-card]");
      if (!card) return;
      const step = card.getBoundingClientRect().width + parseFloat(getComputedStyle(rail).columnGap || 16);
      const max = Math.ceil(Math.max(0, rail.scrollWidth - rail.clientWidth) / step);
      setLimit(max);
      setCurrent(Math.min(max, Math.round(rail.scrollLeft / step)));
    };
    update();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(rail);
    rail.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => { observer?.disconnect(); rail.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, [reviews.length]);
  const move = index => {
    const rail = railRef.current;
    const card = rail?.querySelector("[data-review-card]");
    if (!card) return;
    const step = card.getBoundingClientRect().width + parseFloat(getComputedStyle(rail).columnGap || 16);
    rail.scrollTo({ left: step * Math.max(0, Math.min(limit, index)), behavior: reduced ? "instant" : "smooth" });
  };
  return <section id="reviews" className={styles.reviews} aria-labelledby="tw-reviews-title"><div className={base.container}>
    <div className={styles.reviewHeading} data-reveal><div><p className={base.eyebrow}>먼저 만나본 분들의 이야기</p><h2 id="tw-reviews-title">화면 밖에서 만난,<br/><em>진짜 이야기.</em></h2><p>카페에서 시작된 만남, 이렇게 느끼셨어요.</p></div><div className={styles.reviewControls}><span>{String(reviews.length ? current + 1 : 0).padStart(2, "0")} / {String(reviews.length).padStart(2, "0")}</span><button type="button" aria-label="이전 후기" disabled={current === 0} onClick={() => move(current - 1)}><FiArrowLeft/></button><button type="button" aria-label="다음 후기" disabled={current >= limit} onClick={() => move(current + 1)}><FiArrowRight/></button></div></div>
    <div ref={railRef} className={styles.reviewRail} tabIndex={0} aria-label="투윅스 만남 후기, 좌우로 이동" onKeyDown={event => { if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); move(current + (event.key === "ArrowRight" ? 1 : -1)); } }} data-reveal>
      {!reviews.length ? <p className="py-6 text-sm text-zinc-500">공개 가능한 후기를 확인하고 있어요.</p> : null}
      {reviews.map((review, index) => <article key={review.id} className={styles.reviewCard} data-review-card><div className={styles.reviewCardTop}><span>{String(index + 1).padStart(2, "0")}</span><FiMessageCircle aria-hidden="true"/></div><blockquote>“{review.content}”</blockquote><footer><strong>{review.displayLabel || "익명 회원"}{review.age ? ` · ${review.age}세` : ""}</strong><span>투윅스 만남 후기</span></footer></article>)}
    </div>
  </div></section>;
}
