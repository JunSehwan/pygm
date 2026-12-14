import { useCallback, useState } from "react";
import Link from "next/link";
import { FiArrowUpRight } from "react-icons/fi";
import { MATCHING_FEE, WON } from "../../constants/pricing";
import { trackTwoWeeksEvent } from "lib/gtag";
import RecruitmentCountdown from "./RecruitmentCountdown";
import { RECRUITMENT_CONFIG } from "./constants";

export default function RecruitmentBanner({ href, hasExistingApplicationSession }) {
  const [expired, setExpired] = useState(false);
  const handleExpire = useCallback(() => setExpired(true), []);

  if (!RECRUITMENT_CONFIG.enabled || expired) return null;

  return (
    <aside className="tw-promotion" aria-label="11월 얼리버드 혜택">
      <div className="tw-promotion-inner">
        <div className="tw-promotion-copy">
          <div className="tw-promotion-label">
            <span>{RECRUITMENT_CONFIG.cohortLabel}</span>
            <span className="tw-promotion-deadline">{RECRUITMENT_CONFIG.deadlineLabel}</span>
          </div>
          <p className="tw-promotion-title">만남 성사 시에만, 매칭비 <strong>{WON(MATCHING_FEE)}</strong></p>
        </div>
        <div className="tw-promotion-actions">
          <div className="tw-promotion-clock">
            <span className="tw-promotion-clock-label">{RECRUITMENT_CONFIG.statusLabel}</span>
            <RecruitmentCountdown compact onExpire={handleExpire} className="tw-promotion-countdown" />
          </div>
          <Link
            href={href}
            className="tw-promotion-cta"
            onClick={() => trackTwoWeeksEvent("twoweeks_cta_click", {
              location: "recruitment_banner",
              destination: hasExistingApplicationSession ? "dashboard" : "register",
            })}
          >
            {hasExistingApplicationSession ? "내 신청현황" : "무료 신청"}
            <FiArrowUpRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </aside>
  );
}
