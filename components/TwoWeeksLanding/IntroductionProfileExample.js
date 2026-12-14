import { useState } from "react";
import { FiArrowUpRight, FiCheck, FiMapPin, FiCalendar } from "react-icons/fi";
import ProfilePhotoLightbox from "../TwoWeeksShared/ProfilePhotoLightbox";
import styles from "./ConversionLanding.module.css";

// Fictional, static demo data. Never mixed into member feeds or matching records.
const PHOTOS = [
  { url: "/images/twoweeks/landing/intro-example-man-portrait.webp", thumbnail: "/images/twoweeks/landing/intro-example-man-portrait-thumb.webp", label: "소개 예시 남성의 얼굴 사진" },
  { url: "/images/twoweeks/landing/intro-example-man-outdoor.webp", thumbnail: "/images/twoweeks/landing/intro-example-man-outdoor-thumb.webp", label: "소개 예시 남성의 전신 사진" },
  { url: "/images/twoweeks/landing/intro-example-man-cafe.webp", thumbnail: "/images/twoweeks/landing/intro-example-man-cafe-thumb.webp", label: "소개 예시 남성의 일상 사진" },
];
const VALUES = [
  ["결혼 의향", "1~2년 내 결혼 희망"],
  ["자녀 계획", "상대와 상의하고 싶어요"],
  ["흡연", "비흡연"],
  ["음주", "월 1~2회"],
];

export default function IntroductionProfileExample() {
  const [selected, setSelected] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const photo = PHOTOS[selected];
  return <div className={styles.exampleProfile} data-introduction-example>
    <div className={styles.exampleOverview}>
      <div className={styles.exampleGallery}>
        <button type="button" className={styles.examplePhoto} onClick={() => setZoomOpen(true)} aria-label="소개 예시 프로필 사진 확대">
          <img src={photo.url} alt={photo.label} width="900" height="1200" loading="lazy" decoding="async" data-example-photo/>
          <span className={styles.examplePhotoCount}>{selected + 1} / {PHOTOS.length}</span><span className={styles.examplePhotoZoom}>확대 <FiArrowUpRight aria-hidden="true"/></span>
        </button>
        <div className={styles.exampleThumbnails} aria-label="소개 예시 사진 선택">{PHOTOS.map((item, index) => <button type="button" key={item.url} aria-label={`소개 예시 사진 ${index + 1} 보기`} aria-pressed={selected === index} onClick={() => setSelected(index)}><img src={item.thumbnail} width="180" height="240" alt="" loading="lazy" decoding="async"/></button>)}</div>
      </div>
      <div className={styles.exampleSummary}>
        <p className={styles.exampleSectionLabel}>사진과 기본 프로필</p><h4>서초산책러</h4><p className={styles.exampleAge}>34세 · 178cm · 남성</p>
        <dl className={styles.exampleFacts}>
          <div><dt>직업</dt><dd>중견기업 · 회사원</dd></div>
          <div><dt>학력</dt><dd>4년제 대학 졸업</dd></div>
          <div><dt><FiMapPin aria-hidden="true"/> 활동 지역</dt><dd>강남 · 서초</dd></div>
          <div><dt><FiCalendar aria-hidden="true"/> 가능한 시간</dt><dd>토요일 낮</dd></div>
        </dl>
        <div className={styles.exampleInterests} aria-label="성향과 관심사"><span>ENFJ</span><span>산책</span><span>전시</span><span>카페</span></div>
      </div>
    </div>
    <section className={styles.exampleValues} aria-label="예시 프로필의 가치관과 생활"><h5>가치관과 생활</h5><dl>{VALUES.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
    <section className={styles.exampleIntroduction} aria-label="예시 프로필의 자기소개"><h5>짧은 자기소개</h5><p>쉬는 날엔 전시를 보고 산책하는 걸 좋아해요.<br/>편하게 웃으며 대화할 분을 만나고 싶어요.</p></section>
    <section className={styles.exampleReasons} aria-label="예시 프로필을 소개한 이유"><h5>이런 점이 잘 맞아요</h5><ul><li><FiCheck aria-hidden="true"/> 가까운 생활권</li><li><FiCheck aria-hidden="true"/> 토요일 낮 가능</li><li><FiCheck aria-hidden="true"/> 비흡연 선호 일치</li></ul></section>
    {zoomOpen ? <ProfilePhotoLightbox photos={PHOTOS} index={selected} onChange={setSelected} onClose={() => setZoomOpen(false)}/> : null}
  </div>;
}
