import { FiCoffee, FiMapPin, FiClock, FiChevronDown } from "react-icons/fi";

export default function IntroductionConditionsCard({ form, compact = false }) {
  const areas=form.activityAreas||[], times=form.availableTimeSlots||[];
  const content=<div className="tw-condition-content"><p><FiMapPin aria-hidden="true"/><span>{areas.length?areas.join(" · "):"지역 미선택"}</span></p><p><FiClock aria-hidden="true"/><span>{times.length?times.join(" · "):"시간 미선택"}</span></p>{form.preferredStyles?.length ? <p><FiCoffee aria-hidden="true"/><span>{form.preferredStyles.join(" · ")}</span></p> : null}</div>;
  if(compact)return <details className="tw-condition-compact" aria-label="내 소개 조건"><summary><FiCoffee aria-hidden="true"/><span aria-live="polite">{areas[0]||"내 소개 조건"}{areas.length>1?` 외 ${areas.length-1}곳`:""}{times.length?` · ${times[0]}${times.length>1?` 외 ${times.length-1}개`:""}`:""}</span><FiChevronDown aria-hidden="true"/></summary>{content}</details>;
  return <aside className="tw-condition-card" aria-label="내 소개 조건"><strong><FiCoffee aria-hidden="true"/> 내 소개 조건</strong>{content}</aside>;
}
