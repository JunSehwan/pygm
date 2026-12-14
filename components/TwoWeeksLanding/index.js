import { useRef } from "react";
import ExitSurvey from "../TwoWeeksShared/ExitSurvey";
import useProposalTotal from "./useProposalTotal";
import NavBar from "./NavBar";
import ActivityTicker from "./ActivityTicker";
import MarketingStoriesSection from "./MarketingStoriesSection";
import LandingStyles from "./LandingStyles";
import FooterSection from "./FooterSection";
import RegionSurvey from "./RegionSurvey";
import CampaignAttributionTracker from "./CampaignAttributionTracker";
import { ConversionHero, BenefitRail, CoffeeJourney, OfflineMeetingSection, ProfilePrivacySection, ComparisonSection, FounderSection, ConversionFAQ, FinalApply } from "./ConversionLanding";
import MatchingCountSection from "./MatchingCountSection";
import RecruitmentDock from "./RecruitmentDock";
import { EDITORIAL_THEME } from "../TwoWeeksShared/editorialTheme";
import useLandingReveal from "./useLandingReveal";
import styles from "./ConversionLanding.module.css";
import useLandingReviews from "./useLandingReviews";
import { ReadingProgress } from "./ScrollEffects";

export default function TwoWeeksLanding() {
  const rootRef = useRef(null);
  const total=useProposalTotal();
  const reviews = useLandingReviews();
  useLandingReveal(rootRef);
  return <div ref={rootRef} className={`tw-landing ${styles.root}`} style={EDITORIAL_THEME}>
    <LandingStyles/><CampaignAttributionTracker/><NavBar/><ReadingProgress/>
    <main id="tw-main"><ConversionHero/><MatchingCountSection total={total}/><BenefitRail/><CoffeeJourney/><ProfilePrivacySection/><OfflineMeetingSection/><ActivityTicker/><MarketingStoriesSection reviews={reviews}/><ComparisonSection/><ConversionFAQ/><FounderSection/><FinalApply/><details className={styles.survey}><summary>다른 지역에서 만나고 싶으신가요?</summary><RegionSurvey/></details></main>
    <FooterSection compact/><RecruitmentDock total={total}/><ExitSurvey surface="landing"/>
  </div>;
}
