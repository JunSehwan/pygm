import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "firebaseConfig";
import { FiArrowRight } from "react-icons/fi";
import { WON } from "../../constants/pricing";
import useTwoWeeksDashboardSessionHint from "../../hooks/useTwoWeeksDashboardSessionHint";
import { LOGIN_URL, REGISTER_URL, REGULAR_MATCHING_FEE } from "./constants";
import useTwoWeeksPublicPricing from "./useTwoWeeksPublicPricing";
import RecruitmentCountdown from "./RecruitmentCountdown";
import { trackTwoWeeksEvent } from "lib/gtag";
import policy from "../../functions/shared/twoWeeksExperience";

export default function RecruitmentDock({ total }) {
  const existing = useTwoWeeksDashboardSessionHint();
  const pricing = useTwoWeeksPublicPricing();
  const ref = useRef(null);
  const [end, setEnd] = useState(policy.DEFAULT_END_DATE);
  const [now, setNow] = useState(0);
  const deadline = Date.parse(end + "T00:00:00+09:00") + 86400000;

  useEffect(() => onSnapshot(doc(db, "twoweeksPublicConfig", "recruitment"), (snapshot) => {
    const endDate = snapshot.data()?.endDate;
    if (policy.validDate(endDate)) setEnd(endDate);
  }, () => {}), []);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const element = ref.current;
    const landing = element?.closest(".tw-landing");
    if (!landing) return;
    const resize = () => landing.style.setProperty("--tw-promotion-space", `${element.offsetHeight + 32}px`);
    resize();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      landing.style.removeProperty("--tw-promotion-space");
    };
  }, []);

  const active = now > 0 && now < deadline;
  const showDiscount = process.env.NEXT_PUBLIC_TWOWEEKS_SHOW_MATCHING_FEE_DISCOUNT === "true" &&
    active && pricing?.fee > 0 && pricing.fee < REGULAR_MATCHING_FEE;
  const discountPercent = showDiscount
    ? Math.floor(((REGULAR_MATCHING_FEE - pricing.fee) / REGULAR_MATCHING_FEE) * 100)
    : 0;
  const actionLabel = existing ? "내 신청현황" : active ? "얼리버드 신청" : "무료 소개받기";

  return (
    <aside ref={ref} className="tw-promotion tw-recruitment-dock" aria-label="투윅스 신청">
      <div className="tw-promotion-inner">
        <div className="tw-promotion-copy">
          <div className="tw-promotion-label">
            <span>누적 소개 제안 {total.toLocaleString("ko-KR")}건</span>
            {active && <span>{end.slice(5).replace("-", ".")} 23:59 마감</span>}
          </div>
          {pricing ? (
            <>
              <p className="tw-promotion-title tw-promotion-price-line">
                <span>상호 수락 후 매칭비</span>
                <span className="tw-promotion-prices">
                  {discountPercent > 0 && (
                    <>
                      <del aria-label={`정상 매칭비 ${WON(REGULAR_MATCHING_FEE)}`}>{WON(REGULAR_MATCHING_FEE)}</del>
                      <span className="tw-promotion-discount">{discountPercent}% 할인</span>
                    </>
                  )}
                  <span className="tw-promotion-amount"><strong>{WON(pricing.fee)}</strong><span> / 1회</span></span>
                </span>
              </p>
              <p className="tw-promotion-note">가입·소개 확인 무료 · 만남 보증금 별도</p>
            </>
          ) : <p className="tw-promotion-title">가입·소개 확인은 무료</p>}
        </div>
        <div className="tw-promotion-actions">
          {active && <RecruitmentCountdown deadline={deadline} compact showSeconds={false} className="tw-promotion-countdown" />}
          <Link
            href={existing ? LOGIN_URL : REGISTER_URL}
            className="tw-promotion-cta"
            onClick={() => trackTwoWeeksEvent("twoweeks_cta_click", { location: "recruitment_dock", destination: existing ? "dashboard" : "register" })}
          >
            {actionLabel}<FiArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </aside>
  );
}
