import Link from "next/link";
import { FiArrowRight } from "react-icons/fi";
import { LOGIN_URL, REGISTER_URL } from "./constants";
import LogoMark from "./LogoMark";
import useTwoWeeksDashboardSessionHint from "../../hooks/useTwoWeeksDashboardSessionHint";
import { trackTwoWeeksEvent } from "lib/gtag";
import styles from "./ConversionLanding.module.css";

export default function NavBar() {
  const existing = useTwoWeeksDashboardSessionHint();
  return <header className={`tw-soft-nav ${styles.nav}`}><div className={styles.navInner}>
    <Link href="/2weeks" className={styles.navLogo} aria-label="투윅스 홈"><LogoMark className="h-10 w-10 shrink-0"/><span>2WEEKS</span></Link>
    <nav aria-label="주요 메뉴"><a href="#why">왜 투윅스인가요?</a><a href="#how">진행 과정</a><a href="#profile-info">소개 정보</a><a href="#cost">이용 안내</a></nav>
    <div className={styles.navActions}>{!existing ? <Link href={LOGIN_URL} className={styles.navLogin}>내 신청현황</Link> : null}<Link href={existing ? LOGIN_URL : REGISTER_URL} onClick={() => trackTwoWeeksEvent("twoweeks_cta_click", { location: "nav", destination: existing ? "dashboard" : "register" })} className={`tw-nav-cta ${styles.navCta}`}>{existing ? "내 신청현황" : "무료 소개받기"}<FiArrowRight aria-hidden="true"/></Link></div>
  </div></header>;
}
