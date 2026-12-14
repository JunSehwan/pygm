import Link from "next/link";
import { FiArrowRight } from "react-icons/fi";
import { REGISTER_URL, LOGIN_URL } from "./constants";
import useTwoWeeksDashboardSessionHint from "../../hooks/useTwoWeeksDashboardSessionHint";
import { trackTwoWeeksEvent } from "lib/gtag";
import styles from "./ConversionLanding.module.css";

export default function ApplyLink({ location, children, secondary = false }) {
  const existing = useTwoWeeksDashboardSessionHint();
  return <Link href={existing ? LOGIN_URL : REGISTER_URL} className={secondary ? styles.secondary : styles.primary} onClick={() => trackTwoWeeksEvent("twoweeks_cta_click", { location, destination: existing ? "dashboard" : "register", flow_version: "coffee_20261121" })}>{existing ? "내 신청현황" : children || "무료 소개받기"}<FiArrowRight aria-hidden="true"/></Link>;
}
