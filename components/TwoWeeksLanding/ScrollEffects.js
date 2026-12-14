import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import useLandingMedia from "./useLandingMedia";
import styles from "./ScrollCinema.module.css";

// Motion values update transforms directly, without React renders for every scroll pixel.
export function ScrollVisual({ children, className = "", variant = "float" }) {
  const ref = useRef(null);
  const { reduced } = useLandingMedia();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, .45, 1], variant === "image" ? [32, 0, -24] : [48, 0, -26]);
  const scale = useTransform(scrollYProgress, [0, .45, 1], variant === "card" ? [.94, 1, 1] : variant === "image" ? [1.08, 1, 1] : [.97, 1, 1]);
  const rotate = useTransform(scrollYProgress, [0, .45, 1], variant === "card" ? [1.6, 0, -.6] : [0, 0, 0]);
  const clipPath = useTransform(scrollYProgress, [0, .4, 1], ["inset(8% 5% 0% 5% round 18px)", "inset(0% 0% 0% 0% round 18px)", "inset(0% 0% 0% 0% round 18px)"]);
  return <div ref={ref} className={`${styles.visualTrack} ${className}`}><motion.div className={styles.visualInner} data-scroll-visual={variant} style={reduced ? undefined : { y, scale, rotate, ...(variant === "image" ? { clipPath } : {}) }}>{children}</motion.div></div>;
}

export function ReadingProgress() {
  const { reduced } = useLandingMedia();
  const { scrollYProgress } = useScroll();
  if (reduced) return null;
  return <motion.div aria-hidden="true" className={styles.readingProgress} style={{ scaleX: scrollYProgress }}/>;
}
