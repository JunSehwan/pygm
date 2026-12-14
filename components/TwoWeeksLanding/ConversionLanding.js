import useTwoWeeksPublicPricing from "./useTwoWeeksPublicPricing";
import { useEffect, useState } from "react";
import Link from "next/link";
import { FiArrowRight, FiArrowDown, FiCoffee, FiMapPin, FiShield, FiLock, FiHeart, FiUserCheck, FiCalendar, FiMessageCircle, FiSliders, FiImage, FiBriefcase } from "react-icons/fi";
import { GUIDE_URL, KAKAO_INQUIRY_URL } from "./constants";
import { WON } from "../../constants/pricing";
import { WICKY_POSES } from "../TwoWeeksShared/visualBrand";
import { trackTwoWeeksEvent } from "lib/gtag";
import { WICKY_IMAGE } from "./WickyVisual";
import IntroductionProfileExample from "./IntroductionProfileExample";
import { ScrollVisual } from "./ScrollEffects";
import cinema from "./ScrollCinema.module.css";
import styles from "./ConversionLanding.module.css";
import ApplyLink from "./ApplyLink";
export { default as ApplyLink } from "./ApplyLink";
export { default as CoffeeJourney } from "./ScrollStory";

export const FOUNDER_PHOTO = "/images/twoweeks/founder-photo.png";


export { default as ConversionHero } from "./ScrollHero";

const BENEFITS = [
  { Icon: FiMapPin, label: "생활권 매칭", title: "가까워야,\n만나기 쉬우니까", text: "활동지역과 가능한 시간을 함께 봐요." },
  { Icon: FiSliders, label: "취향·성향 매칭", title: "끌림에도,\n이유가 있으니까", text: "외모와 분위기, 생활습관·가치관을 살펴요." },
  { Icon: FiCalendar, label: "실제 만남 중심", title: "채팅에서,\n끝나지 않도록", text: "한 사람의 소개부터 날짜·카페 조율까지 함께해요." },
  { Icon: FiCoffee, label: "부담 없는 시작", title: "첫 만남은,\n다른약속에 방해없이", text: "긴 식사 대신 가까운 카페에서 약 60분." },
];
export function BenefitRail() {
  return <section id="why" className={styles.benefits} aria-labelledby="tw-benefits-title"><div className={styles.container}>
    <div className={styles.sectionIntro} data-reveal><p className={styles.eyebrow}>왜 투윅스인가요?</p><h2 id="tw-benefits-title">좋은 인연,<br/>실제로 만날 수 있게.</h2><p>어떤 사람인지부터 어디서 만날지까지.<br/>투윅스는 현실의 약속을 기준으로 살펴요.</p></div>
    <div className={styles.benefitGrid}>{BENEFITS.map(({ Icon, label, title, text }, index) => <ScrollVisual key={label} variant="card"><article className={styles.benefitCard} data-reveal style={{ "--reveal-delay": `${index % 2 * 70}ms` }}><div className={styles.benefitTop}><span className={styles.iconTile}><Icon aria-hidden="true"/></span><span>0{index + 1}</span></div><p className={styles.cardLabel}>{label}</p><h3>{title}</h3><p>{text}</p></article></ScrollVisual>)}</div>
  </div></section>;
}

export function ProfilePrivacySection() {
  const chips = [{ Icon: FiImage, text: "프로필 사진" }, { Icon: FiBriefcase, text: "직업·학력" }, { Icon: FiMapPin, text: "생활권·시간" }, { Icon: FiHeart, text: "가치관·생활습관" }];
  return <section id="profile-info" className={styles.profileSection} aria-labelledby="tw-profile-info-title"><div className={`${styles.container} ${styles.profileLayout}`}>
    <div className={styles.profileCopy} data-reveal><p className={styles.eyebrow}>매칭매니저 × 데이터 매칭</p><h2 id="tw-profile-info-title">사진부터 가치관까지,<br/><em>만나볼 이유를 한눈에.</em></h2><p>기술로 조건을 살피고, 매칭매니저의 경험으로<br/>두 사람이 잘 맞을 이유를 더해요.</p><div className={styles.profileChips}>{chips.map(({ Icon, text }) => <span key={text}><Icon aria-hidden="true"/>{text}</span>)}</div><div className={styles.privacyStrip}><p><FiLock aria-hidden="true"/><span><strong>연락처는 만남 후, 상호 동의할 때</strong>회사·학교명과 인증자료는 상대에게 공개하지 않아요.</span></p><p><FiShield aria-hidden="true"/><span><strong>선택은 편하게, 내 마음대로</strong>마음에 들지 않는 소개는 패스할 수 있어요.</span></p></div><div className={styles.safetyCompact} aria-label="안심 매칭 안내"><h3>설렘은 가볍게, 만남은 신중하게.</h3><p>본인확인·프로필 검토 · 같은 회사 재직자 제외<br/>불편한 상황은 신고하고 운영자와 확인해요.</p>
    {/* <small>회사·학교명은 매칭 검토에 활용하며 상대방에게 공개하지 않습니다. 회사 정보가 불확실하면 운영자가 먼저 확인합니다.</small> */}
    </div><ApplyLink location="profile_preview"/></div>
    <ScrollVisual className={cinema.profileVisual}><div className={styles.profilePreview} data-reveal><div className={styles.profilePreviewHeader}><span>2WEEKS · 나에게 도착할 소개</span><span className={styles.exampleBadge}>소개 예시</span></div><IntroductionProfileExample/></div></ScrollVisual>
  </div></section>;
}

export function OfflineMeetingSection() {
  return <section id="offline" className={styles.offline} aria-labelledby="tw-offline-title"><div className={`${styles.container} ${styles.offlineLayout}`}>
    <ScrollVisual variant="image"><div className={styles.offlinePhoto} data-reveal><img src="/images/twoweeks/landing/coffee-meeting-snap.webp" width="1280" height="960" loading="lazy" decoding="async" alt="얼굴을 모자이크한 두 사람이 카페에서 대화하는 만남 분위기 이미지"/><span><FiCoffee aria-hidden="true"/>카페에서, 한 사람과 약 한 시간</span></div></ScrollVisual>
    <div className={styles.offlineCopy} data-reveal><p className={styles.eyebrow}>온라인의 호감을, 현실의 약속으로</p><h2 id="tw-offline-title">진짜 매력은,<br/>마주 앉은 다음.</h2><p>프로필에 다 담기지 않는 말투와 웃음.<br/>커피 한 잔 앞에서 편하게 알아가세요.</p><div className={styles.trustCards}><div><FiUserCheck aria-hidden="true"/><span><strong>만나기 전, 한 번 더 확인</strong>본인인증과 직업자료·프로필을 검토해요.</span></div><div><FiCalendar aria-hidden="true"/><span><strong>약속 준비는 투윅스와 함께</strong>가능한 날짜와 만날 카페를 조율해요.</span></div><div><FiHeart aria-hidden="true"/><span><strong>만남 이후도 서로의 선택으로</strong>두 사람 모두 원할 때 연락처를 연결해요.</span></div></div></div>
  </div></section>;
}

export function CostsAndTrust() {
  const pricing = useTwoWeeksPublicPricing();
  return <div className={styles.costs} data-reveal><span className={styles.costLabel}>투윅스 이용 안내</span><h3>가입부터 소개 확인까지<br/>가볍게 시작하세요.</h3><dl className={styles.costSummary}><div><dt>가입·소개 확인·수락</dt><dd>무료</dd></div><div><dt>상호 수락 후 매칭비</dt><dd>{pricing ? WON(pricing.fee) : "적용 금액 확인"}<small> / 1회</small></dd></div><div><dt>노쇼방지 만남 보증금</dt><dd>별도</dd></div></dl><p className={styles.costTiming}>양측 수락 후 일정 조율 전에 입금을 안내해요.<br/>입금 확인 후 약속을 준비하며, 음료는 각자 결제해요.</p><details className={styles.costDetails}><summary>보증금·혜택·환불 안내 <FiArrowDown aria-hidden="true"/></summary><div>{pricing ? <p>현재 신규 일반 가입 기준 보증금은 남성 {WON(pricing.maleDeposit)}·여성 {WON(pricing.femaleDeposit)}이며, 첫 입금액은 이용료 포함 남성 {WON(pricing.maleDeposit + pricing.fee)}·여성 {WON(pricing.femaleDeposit + pricing.fee)}이에요.</p> : <p>가입·소개 확인은 무료예요. 양측 수락 시 적용 혜택을 반영한 이용료와 보증금을 안내합니다.</p>}<p>보증금은 이용료와 따로 관리해요. 정상 만남 후 잔액은 반환을 신청하거나 다음 만남에 재사용할 수 있어요. 기존 잔액·이월 이용료·승인 혜택에 따라 실제 입금액이 달라질 수 있어요.</p><p>프립에서 선결제하고 운영자가 승인한 첫 만남은 이용료 추가 결제와 보증금이 면제돼요. 미사용 이용료 이월·환불과 보증금 반환은 <Link href="/about/refund">환불정책</Link>을 따릅니다.</p></div></details></div>;
}
export function ComparisonSection() {
  const rows = [["시작 비용", "200만~500만원", "가입·소개 확인 무료"], ["이용료 방식", "가입비·횟수제 등", "상호 수락 후 1회 이용료"], ["소개 방식", "매니저·매칭 시스템", "매칭매니저·조건과 가치관 검토"], ["약속 준비", "프로그램별 만남 조율", "가능한 일정·동네 카페까지 안내"]];
  return <section id="cost" className={styles.valueSection} aria-labelledby="tw-cost-title"><div className={styles.container}><div className={styles.sectionIntro} data-reveal><p className={styles.eyebrow}>만남 준비는 꼼꼼하게, 시작은 가볍게</p>
  <h2 id="tw-cost-title">가격부담 최소화,<br/>오프라인 만남중심</h2></div><div className={styles.valueLayout}><CostsAndTrust/><div className={styles.comparison} data-reveal><h3>어떤 점이 다른가요?</h3><div className={styles.compareTable}><table><caption className={styles.srOnly}>결혼정보회사와 투윅스 이용 방식 비교</caption><thead><tr><th scope="col">비교 항목</th><th scope="col">결혼정보회사</th><th scope="col">투윅스</th></tr></thead><tbody>{rows.map(([label, other, ours]) => <tr key={label}><th scope="row">{label}</th><td>{other}</td><td>{ours}</td></tr>)}</tbody></table></div><p className={styles.compareNote}>결혼정보회사는 업체·프로그램에 따라 비용과 제공 범위가 다릅니다.</p></div></div></div></section>;
}

const FAQ = [
  ["누가 신청할 수 있나요?", "남성 1987~1999년생, 여성 성인이면 연령 상한 없이 신청할 수 있어요. 미혼·싱글이며 교제 중인 상대가 없고, 강남·서초·동작·관악·영등포에서 만남이 가능한 분을 소개해요."],
  ["회원가입할 때 무엇이 필요한가요?", "본인인증과 기본 프로필, 프로필 사진, 직업 인증자료가 필요해요. 학력·학교명과 관계·생활 기준을 함께 확인하고, MBTI·관심사·상대 세부 선호는 접수 후 선택할 수 있어요."],
  ["소개받으면 꼭 만나야 하나요?", "수락과 패스는 자유예요. 제안 단계의 패스에는 보증금 차감이 없어요. 프로필에서 다 알 수 없는 매력은 직접 만났을 때 발견할 수 있어요. 다만 거절 의사가 반복될 경우 추후 매칭에 제한이 있을 수 있습니다."],
  ["2주마다 소개해주나요?", "투윅스의 2주는 매칭 시작 이후 약 2주 이내에 실제 만남을 조율하는 목표예요. 소개 가능한 상대와 양측 수락·일정에 따라 달라지며, 즉시·정기 소개나 2주 내 만남을 보장하지는 않아요."],
  ["사진과 개인정보는 어디까지 공개되나요?", "소개 단계에는 대표사진과 닉네임·나이·키·직업군·생활권 등 제한된 프로필을 보여줘요. 정확한 회사·학교명과 인증자료는 수락 전후 모두 상대방에게 공개하지 않아요. 직업군·회사 유형·학력 수준만 안내해요. 연락처는 실제 만남 후 양측이 공개에 동의해야 연결돼요."],
  ["회사 동료를 소개받을 수도 있나요?", "입력한 회사명과 등록된 별칭을 비교해 같은 회사로 판정되면 소개하지 않아요. 이름이 비슷하거나 회사 정보가 부족하면 운영자가 추가로 확인해요. 계열사는 별도 법인으로 구분해요."],
  ["아는 사람을 미리 제외할 수 있나요?", "현재 전화번호를 등록하는 사전 제외 설정은 제공하지 않아요. 소개에서 아는 사람을 만났다면 패스하거나 운영자에게 문의해주세요."],
  ["만남에서 불편한 일이 생기면 어떻게 하나요?", "내 신청현황의 ‘신고하기’에서 사유와 필요 시 증빙을 보내주세요. 상대에게 신고 내용은 공개하지 않으며 운영자가 검토합니다. 신고 접수만으로 제재가 확정되지는 않아요."],
  ["가입 중 나갔다 오면 처음부터 작성해야 하나요?", "인증된 세션에서 작성한 입력값은 7일 동안 임시저장해 이어쓸 수 있어요. 사진·인증자료는 새로고침 후 다시 첨부하고, 본인인증이 만료됐다면 다시 인증해주세요. 다른 기기나 계정에서는 작성본이 복원되지 않을 수 있어요."],
  ["약속을 취소하면 어떻게 되나요?", "일정 확정 전이나 실제 만남 시작 24시간 이상 전 취소는 보증금 차감이 없어요. 24시간 미만 일방 귀책 취소는 기준 보증금의 50%, 무단 노쇼는 100%까지 운영자 검토 후 차감될 수 있어요. 쌍방 합의·사고·질병 등 사유는 검토 후 조정합니다."],
];
export function ConversionFAQ() {
  return <section id="faq" className={styles.faq} aria-labelledby="tw-faq-title"><div className={`${styles.container} ${styles.faqLayout}`}><div className={styles.sectionIntro} data-reveal><p className={styles.eyebrow}>신청 전, 궁금한 이야기</p><h2 id="tw-faq-title">부담없는 첫만남,<br/>확인은 꼼꼼하게.</h2><a href={KAKAO_INQUIRY_URL} className={styles.textLink} target="_blank" rel="noopener noreferrer" onClick={() => trackTwoWeeksEvent("twoweeks_consultation_click", { location: "faq" })}>운영자에게 문의하기 <FiMessageCircle aria-hidden="true"/></a></div><div className={styles.faqList}>{FAQ.map(([q, a]) => <details key={q}><summary>{q}<span aria-hidden="true">+</span></summary><p>{a}</p></details>)}<Link href={GUIDE_URL} className={styles.textLink}>서비스 상세안내 <FiArrowRight aria-hidden="true"/></Link></div></div></section>;
}
export function FounderSection() {
  const expertise = [
    { Icon: FiUserCheck, title: "사람을 이해해온 경험", text: "인사·교육 현장에서 쌓은 관찰과 소통의 경험." },
    { Icon: FiHeart, title: "여러 만남에서 배운 감각", text: "차밍수프 매칭 운영과 소개팅·단체미팅에서 배운 대화와 생활의 결." },
    { Icon: FiCalendar, title: "소개에서 약속까지", text: "프로필을 살피고, 소개 이유를 더하고, 날짜와 카페까지 함께 조율해요." },
  ];
  return <section id="manager" className={cinema.managerSection} aria-labelledby="tw-founder-title"><div className={styles.container}>
    <div className={cinema.managerPanel}>
      <span className={cinema.managerWatermark} aria-hidden="true">2W</span>
      <div className={cinema.managerHeading} data-reveal><p className={styles.eyebrow}>데이터에, 사람의 안목을 더합니다.</p><h2 id="tw-founder-title">잘 맞을 이유,<br/><em>사람이 한 번 더 살핍니다.</em></h2><p>조건이 맞는 것과, 대화가 잘 통하는 것은 다르니까.<br/>두 사람의 실제 만남을 생각하며 소개합니다.</p></div>
      <ScrollVisual className={cinema.managerPortrait}><figure><img src={FOUNDER_PHOTO} width="1122" height="1402" loading="lazy" alt="투윅스 매칭매니저"/><figcaption><span>2WEEKS</span><strong>매칭매니저</strong></figcaption></figure></ScrollVisual>
      <div className={cinema.managerExpertise}>{expertise.map(({ Icon, title, text }, index) => <div key={title} data-reveal style={{ "--reveal-delay": `${index * 80}ms` }}><Icon aria-hidden="true"/><strong>{title}</strong><p>{text}</p></div>)}</div>
      <div className={cinema.managerFooter}><p>한 사람의 소개부터,<br className={cinema.mobileBreak}/> 가까운 카페에서의 첫인사까지.</p><ApplyLink location="manager"/></div>
    </div>
  </div></section>;
}
export function FinalApply() {
  return <section id="tw-final-apply" className={styles.finalApply} aria-labelledby="tw-final-title"><div className={styles.container} data-reveal><img src={WICKY_POSES.success} alt="" width="60" height="60" loading="lazy"/><p className={styles.eyebrow}>다음 만남은, 멀리 있지 않을지도.</p><h2 id="tw-final-title">내 스타일인 그 사람,<br/><em>동네 카페에서 만나요.</em></h2><p>소개부터 약속까지, 투윅스가 함께할게요.</p><ApplyLink location="final"/></div></section>;
}
export function CompactApplyDock() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let frame;
    const update = () => { frame = null; const hero = document.getElementById("tw-coffee-title"); const end = document.getElementById("tw-final-apply"); setVisible(Boolean(hero && hero.getBoundingClientRect().bottom < 0 && (!end || end.getBoundingClientRect().top > window.innerHeight))); };
    const schedule = () => { if (frame == null) frame = requestAnimationFrame(update); };
    update(); window.addEventListener("scroll", schedule, { passive: true }); window.addEventListener("resize", schedule);
    return () => { window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); if (frame != null) cancelAnimationFrame(frame); };
  }, []);
  if (!visible) return null;
  return <aside className={styles.dock} aria-label="무료 소개 신청"><div><img src={WICKY_IMAGE} alt="" width="40" height="40"/><p><strong>우리 동네에서 시작하는 설렘</strong><span>소개부터 실제 만남까지, 투윅스</span></p></div><ApplyLink location="compact_dock"/></aside>;
}
