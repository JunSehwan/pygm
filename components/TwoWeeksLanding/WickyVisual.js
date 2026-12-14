import styles from "./ConversionLanding.module.css";
import { WICKY_IMAGE } from "../TwoWeeksShared/visualBrand";
export { WICKY_IMAGE };

export default function WickyVisual() {
  return <aside className={styles.heroVisual} aria-label="한 사람과 마주하는 커피 소개팅">
    <p className={styles.posterIndex} aria-hidden="true">
      <span>만나볼래요?</span>
      {/* ㅋ<span>01 / 2W</span> */}
      </p>
    <div className={styles.posterRatio} aria-hidden="true">1<span>:</span>1</div>
    <p className={styles.posterCaption}>커피 한 잔,<br/>한 사람과.</p>
    <div className={styles.posterFooter} aria-hidden="true"><img src={WICKY_IMAGE} width="80" height="80" alt=""/></div>
  </aside>;
}
