import experience from "../../functions/shared/twoWeeksExperience";
import { Chips, PriorityFields } from "../TwoWeeksShared/StoryFields";
import styles from "../TwoWeeksShared/Experience.module.css";
import { useEffect, useState } from "react";
import { WICKY_POSES } from "../TwoWeeksShared/visualBrand";
import IntroductionConditionsCard from "./IntroductionConditionsCard";
import { FiArrowLeft, FiCheck, FiChevronDown, FiChevronRight, FiShield, FiMapPin, FiUser, FiCheckCircle, FiUploadCloud } from "react-icons/fi";
import ConsentAgreementPanel from "./ConsentAgreementPanel";
import PhotoUploadGrid from "./PhotoUploadGrid";
import { FieldError, useObjectUrl } from "./FormControls";
import {
  ACTIVITY_AREAS,
  COMPANY_SCALE_OPTIONS,
  CHILDREN_PLAN_OPTIONS,
  DRINKING_FREQUENCY_OPTIONS,
  EDUCATION_OPTIONS,
  INTEREST_GROUPS,
  JOB_CATEGORIES,
  MARRIAGE_PLAN_OPTIONS,
  PREFERRED_STYLE_OPTIONS,
  RELIGION_OPTIONS,
  RELIGION_PREFERENCE_OPTIONS,
  SELF_REPORTED_SOURCE_OPTIONS,
  SMOKING_OPTIONS,
  TIME_SLOTS,
} from "./constants";
import { formatFullAgeLabel, formatPhone } from "./helpers";
import { SCHOOL_NAME_SUGGESTIONS } from "./schoolOptions";
import { eligibleBirthYears, MIN_HEIGHT, MAX_HEIGHT, MIN_INTRO_LENGTH, MAX_INTRO_LENGTH, introCharacterCount } from "../TwoWeeksShared/registrationRules";

import { REGISTER_SCREENS, REGISTER_STAGES } from "./registrationFlowModel.mjs";
export { REGISTER_SCREENS };

const optionValue = (option) => typeof option === "string" ? option : option.value;
const optionLabel = (option) => typeof option === "string" ? option : option.label;

export function ChoiceGrid({ options, value, onChange, multiple = false, max, columns = 2 }) {
  const values = multiple ? (Array.isArray(value) ? value : []) : [];
  return (
    <div className={`tw-choice-grid grid gap-2 ${columns === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
      {options.map((option) => {
        const itemValue = optionValue(option);
        const selected = multiple ? values.includes(itemValue) : value === itemValue;
        const disabled = multiple && !selected && max && values.length >= max;
        return (
          <button
            type="button"
            key={itemValue}
            disabled={disabled}
            aria-pressed={selected}
            onClick={() => {
              if (!multiple) return onChange(itemValue);
              onChange(selected ? values.filter((item) => item !== itemValue) : [...values, itemValue]);
            }}
            className={`tw-choice-button rounded-xl min-h-[44px] border px-3 py-2.5 text-left text-[length:var(--tw-picker-option-size,1rem)] font-bold border-solid transition active:scale-[0.99] ${selected ? "border-[var(--tw-picker-accent,#bd3e39)] bg-[var(--tw-picker-selected,#fbf0ee)] text-[var(--tw-picker-accent,#a6312d)]" : "border-[var(--tw-picker-line,#deded9)] bg-white text-[var(--tw-picker-ink,#191919)] hover:border-[var(--tw-picker-line,#deded9)] hover:bg-[var(--tw-picker-surface,#f5f5f1)]"} ${disabled ? "opacity-35" : ""}`}
          >
            <span className="flex items-center justify-between gap-2">{optionLabel(option)}<span aria-hidden="true" className={`tw-choice-indicator ${selected ? "is-selected" : ""}`}>{selected ? <FiCheck /> : null}</span></span>
          </button>
        );
      })}
    </div>
  );
}

function TextField({ value, onChange, placeholder, type = "text", inputMode, maxLength, disabled, error }) {
  return (
    <div data-tw-field="true">
      <input type={type} inputMode={inputMode} value={value || ""} maxLength={maxLength} disabled={disabled}
        onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder} aria-invalid={Boolean(error)}
        className={`min-h-[44px] w-full rounded-[10px] border bg-white px-4 text-[16px] font-semibold text-[#191919] outline-none transition placeholder:text-[#666661] focus:border-[#191919] focus:ring-2 focus:ring-[#191919]/10 ${disabled ? "border-[#deded9] bg-[#f5f5f1] text-[#191919]" : "border-[#deded9]"} ${error ? "border-rose-400" : ""}`} />
      <FieldError>{error}</FieldError>
    </div>
  );
}

// 선택형 관심사: 전체 50여 개를 한 번에 나열하지 않고 카테고리별로 보여줍니다.
function SlimSelect({ value, onChange, options, placeholder, error, suffix = "" }) {
 return <div data-tw-field="true">
   <div className="relative">
     <select value={value || ""} onChange={(event)=>onChange(event.target.value)}
       className={`min-h-[44px] w-full appearance-none rounded-md border bg-white px-4 pr-12 text-[16px] font-bold text-[#191919] outline-none transition focus:border-[#191919] focus:ring-2 focus:ring-[#191919]/10 ${error ? "border-rose-400" : "border-[#deded9]"}`}>
       <option value="">{placeholder}</option>
       {options.map((option)=><option key={option} value={String(option)}>{option}{suffix}</option>)}
     </select>
     <span aria-hidden="true" className="pointer-events-none absolute right-4 top-3.5 text-sm text-[#666661]">⌄</span>
   </div>
   <FieldError>{error}</FieldError>
 </div>;
}

export function InterestPicker({ value, onChange }) {
  const [activeCategory, setActiveCategory] = useState(0);
  const values = Array.isArray(value) ? value : [];
  const active = INTEREST_GROUPS[activeCategory];
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-sm font-bold text-[var(--tw-picker-ink,#191919)]">내 관심사 <span className="font-medium text-[var(--tw-picker-muted,#666661)]">(최대 3개)</span></span>
        <span className="text-sm font-extrabold text-[var(--tw-picker-ink,#191919)]">{values.length}/3</span>
      </div>
      {values.length > 0 ? (
        <div className="mb-4 flex flex-wrap gap-2" aria-label="선택한 관심사">
          {values.map((v) => <button type="button" key={v} onClick={() => onChange(values.filter((i) => i !== v))}
            className="rounded-full border border-[var(--tw-picker-line,#deded9)] bg-[var(--tw-picker-surface,#f5f5f1)] px-3 py-1.5 text-xs font-bold text-[var(--tw-picker-ink,#191919)]" aria-label={`${v} 선택 해제`}>{v} ×</button>)}
        </div>
      ) : null}
      <div className="interest-tabs -mx-1 mb-6 flex gap-2 overflow-x-auto px-1 pb-5" role="tablist" aria-label="관심사 카테고리">
        {INTEREST_GROUPS.map((category, idx) => <button type="button" key={category.name} role="tab" aria-selected={activeCategory === idx}
          onClick={() => setActiveCategory(idx)} className={`shrink-0 rounded-full border border-solid px-3.5 py-2 text-xs font-bold ${activeCategory === idx ? "border-[var(--tw-picker-accent,#bd3e39)] bg-[var(--tw-picker-selected,#fbf0ee)] text-[var(--tw-picker-accent,#a6312d)]" : "border-[var(--tw-picker-line,#deded9)] bg-white text-[var(--tw-picker-ink,#191919)]"}`}>{category.name}</button>)}
      </div>
      <div className="pt-2"><ChoiceGrid options={active.items} value={values} multiple max={3} onChange={onChange} /></div>
      <p className="mt-4 text-xs font-medium text-[var(--tw-picker-muted,#666661)]">선택한 항목을 다시 누르면 취소할 수 있어요.</p>
      <style jsx>{`.interest-tabs{scrollbar-width:none;} .interest-tabs::-webkit-scrollbar{display:none;}`}</style>
    </div>
  );
}

const MBTI_PAIRS = [
  { label: "에너지 방향", letters: ["E", "I"], hints: ["외향", "내향"] },
  { label: "정보를 보는 방식", letters: ["S", "N"], hints: ["감각", "직관"] },
  { label: "판단 기준", letters: ["T", "F"], hints: ["사고", "감정"] },
  { label: "생활 방식", letters: ["J", "P"], hints: ["계획", "즉흥"] },
];
export function MbtiPicker({ value, draft, onChange }) {
  const letters = /^[EI][SN][TF][JP]$/.test(draft || "") ? draft
    : /^[EI][SN][TF][JP]$/.test(value || "") ? value
      : /^[EI_][SN_][TF_][JP_]$/.test(draft || "") ? draft : "____";
  const count = letters.split("").filter((char) => char !== "_").length;
  const selectLetter = (index, letter) => {
    const next = letters.split("");
    next[index] = next[index] === letter ? "_" : letter;
    const result = next.join("");
    onChange({ mbtiDraft: result, mbti: result.includes("_") ? "" : result });
  };
  return (
    <div className="rounded-xl border border-[var(--tw-picker-line,#deded9)] bg-[var(--tw-picker-surface,#f5f5f1)] p-4">
      <div className="mb-3 flex items-center justify-between"><span className="text-sm font-bold text-[var(--tw-picker-ink,#191919)]">MBTI</span><span className="text-xs font-bold text-[var(--tw-picker-muted,#666661)]">{count === 4 ? letters : `${count}/4 선택`}</span></div>
      <div className="tw-mbti-pairs grid gap-2.5">
        {MBTI_PAIRS.map((pair, idx) => <div key={pair.label} className="flex items-center gap-3">
          <span className="min-w-0 flex-1 text-xs font-semibold text-[var(--tw-picker-ink,#191919)]">{pair.label}</span>
          <div className="tw-mbti-options grid w-[min(52%,190px)] grid-cols-2 gap-1.5">
            {pair.letters.map((letter, i) => <button key={letter} type="button" aria-pressed={letters[idx] === letter}
              onClick={() => selectLetter(idx, letter)}
              className={`flex h-11 flex-col items-center justify-center rounded-[9px] border border-solid transition ${letters[idx] === letter ? "border-[var(--tw-picker-accent,#bd3e39)] bg-[var(--tw-picker-selected,#fbf0ee)] text-[var(--tw-picker-accent,#a6312d)]" : "border-[var(--tw-picker-line,#deded9)] bg-white text-[var(--tw-picker-ink,#191919)]"}`}>
                <span className="text-sm font-extrabold leading-4">{letter}</span><span className="mt-0.5 text-[10px] leading-3 opacity-80">{pair.hints[i]}</span>
              </button>)}
          </div>
        </div>)}
      </div>
      <p className="mt-3 text-xs text-[var(--tw-picker-muted,#666661)]">잘 모르겠다면 선택하지 않아도 괜찮아요.</p>
    </div>
  );
}

// 주요 대학 로컬 추천: 외부 호출·서버 키가 필요 없고, 그 외 모든 학교는 직접 입력 허용.
function SchoolAutocomplete({ value, onChange, error }) {
  const [opened, setOpened] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const query = String(value || "").toLowerCase().replace(/\s/g, "").trim();
  const matched = query.length < 1 ? [] : SCHOOL_NAME_SUGGESTIONS.filter((item) => item.toLowerCase().replace(/\s/g, "").includes(query)).slice(0, 7);
  const choose = (item) => { onChange(item); setOpened(false); setFocusedIndex(-1); };
  const onKeyDown = (event) => {
    if (!opened || !matched.length) return;
    if (event.key === "ArrowDown") { event.preventDefault(); setFocusedIndex((idx) => (idx + 1) % matched.length); }
    if (event.key === "ArrowUp") { event.preventDefault(); setFocusedIndex((idx) => (idx - 1 + matched.length) % matched.length); }
    if (event.key === "Enter" && focusedIndex >= 0) { event.preventDefault(); choose(matched[focusedIndex]); }
    if (event.key === "Escape") setOpened(false);
  };
  return (
    <div className="relative" data-tw-field="true">
      <div className="mb-2 text-sm font-bold text-[#191919]">학교명 <span className="text-[#191919]">· 필수</span></div>
      <input type="text" value={value || ""} onFocus={() => setOpened(true)} onBlur={() => setTimeout(() => setOpened(false), 120)}
        onChange={(event) => { onChange(event.target.value); setOpened(true); setFocusedIndex(-1); }} onKeyDown={onKeyDown}
        autoComplete="off" maxLength={60} placeholder="예: 한국대학교" aria-autocomplete="list"
        className="h-14 w-full rounded-[10px] border border-[#deded9] bg-white px-4 text-[16px] font-semibold text-[#191919] outline-none focus:border-[#191919]" />
      {opened && matched.length > 0 ? <div role="listbox" aria-label="학교명 추천" className="absolute left-0 right-0 top-[92px] z-30 max-h-[260px] overflow-y-auto rounded-xl border border-[#deded9] bg-white py-1 shadow-[0_12px_30px_rgba(15,42,67,0.13)]">
        {matched.map((item, idx) => <button type="button" key={item} role="option" aria-selected={idx === focusedIndex}
          onMouseDown={(e) => e.preventDefault()} onClick={() => choose(item)}
          className={`block w-full px-4 py-3 text-left text-sm font-semibold ${idx === focusedIndex ? "bg-[#f5f5f1] text-[#191919]" : "text-[#191919] hover:bg-[#f5f5f1]"}`}>{item}</button>)}
      </div> : null}
      <FieldError>{error}</FieldError>
    </div>
  );
}

const AGE_MIN = 20;
const AGE_MAX = 55;
export function AgeRangePicker({ min, max, onChange }) {
  const direct = Boolean(min !== "" && max !== "" && min != null && max != null);
  const low = direct ? Math.min(AGE_MAX, Math.max(AGE_MIN, Number(min))) : 27;
  const high = direct ? Math.min(AGE_MAX, Math.max(low, Number(max))) : 42;
  const start = ((low - AGE_MIN) / (AGE_MAX - AGE_MIN)) * 100;
  const end = ((high - AGE_MIN) / (AGE_MAX - AGE_MIN)) * 100;
  return (
    <div>
      <div className="mb-5 grid grid-cols-2 gap-3">
        <button type="button" aria-pressed={!direct} onClick={() => onChange("", "")}
          className={`min-h-12 rounded-xl border border-solid text-sm font-bold ${!direct ? "border-[var(--tw-picker-accent,#191919)] bg-[var(--tw-picker-surface,#f5f5f1)] text-[var(--tw-picker-ink,#191919)]" : "border-[var(--tw-picker-line,#deded9)] text-[var(--tw-picker-ink,#191919)]"}`}>아직 정하지 않았어요</button>
        <button type="button" aria-pressed={direct} onClick={() => { if (!direct) onChange(String(low), String(high)); }}
          className={`min-h-12 rounded-xl border border-solid text-sm font-bold ${direct ? "border-[var(--tw-picker-accent,#191919)] bg-[var(--tw-picker-surface,#f5f5f1)] text-[var(--tw-picker-ink,#191919)]" : "border-[var(--tw-picker-line,#deded9)] text-[var(--tw-picker-ink,#191919)]"}`}>범위 선택하기</button>
      </div>
      {direct ? <div className="rounded-xl border border-[var(--tw-picker-line,#deded9)] bg-[var(--tw-picker-surface,#f5f5f1)] px-5 py-6">
        <div className="flex items-center justify-between gap-4 text-center">
          <div><div className="text-xs font-semibold text-[var(--tw-picker-muted,#666661)]">최소 나이</div><div className="mt-1 text-xl font-extrabold text-[var(--tw-picker-ink,#191919)]">{low}세</div></div>
          <div className="text-sm font-bold text-[var(--tw-picker-muted,#666661)]">~</div>
          <div><div className="text-xs font-semibold text-[var(--tw-picker-muted,#666661)]">최대 나이</div><div className="mt-1 text-xl font-extrabold text-[var(--tw-picker-ink,#191919)]">{high}세</div></div>
        </div>
        <div className="tw-age-range relative mb-7 mt-8 h-7" aria-label="희망 연령 범위">
          <div className="absolute inset-x-0 top-[12px] h-[5px] rounded-full bg-[var(--tw-picker-surface,#f5f5f1)]" />
          <div className="absolute top-[12px] h-[5px] rounded-full bg-[var(--tw-picker-accent,#191919)]" style={{ left: `${start}%`, width: `${Math.max(0, end - start)}%` }} />
          <input type="range" min={AGE_MIN} max={AGE_MAX} value={low} aria-label="희망 최소 나이" onChange={(e) => onChange(String(Math.min(Number(e.target.value), high)), String(high))}
            className="tw-age-input absolute inset-x-0 top-0 z-[5] w-full" />
          <input type="range" min={AGE_MIN} max={AGE_MAX} value={high} aria-label="희망 최대 나이" onChange={(e) => onChange(String(low), String(Math.max(Number(e.target.value), low)))}
            className="tw-age-input absolute inset-x-0 top-0 z-[6] w-full" style={{ zIndex: high - low < 2 ? 4 : 6 }} />
        </div>
        <div className="flex justify-between text-xs font-semibold text-[var(--tw-picker-muted,#666661)]"><span>{AGE_MIN}세</span><span>{AGE_MAX}세</span></div>
        <style jsx>{`
          .tw-age-input { appearance: none; -webkit-appearance: none; background: transparent; height: 30px; pointer-events: none; }
          .tw-age-input::-webkit-slider-thumb { appearance: none; -webkit-appearance: none; height: 22px; width: 22px; border-radius: 50%; background: #fff; border: 5px solid var(--tw-picker-accent,#191919); box-shadow: 0 2px 8px #102a4329; cursor: grab; pointer-events: auto; }
          .tw-age-input::-moz-range-thumb { height: 13px; width: 13px; border-radius: 50%; background: #fff; border: 5px solid var(--tw-picker-accent,#191919); box-shadow: 0 2px 8px #102a4329; cursor: grab; pointer-events: auto; }
          .tw-age-input::-moz-range-track { background: transparent; }
        `}</style>
      </div> : <p className="rounded-xl bg-[var(--tw-picker-surface,#f5f5f1)] px-4 py-3 text-sm font-medium leading-6 text-[var(--tw-picker-muted,#666661)]">연령을 지정하지 않으면 폭넓게 소개 후보를 검토할 수 있어요.</p>}
    </div>
  );
}

function ProfileSummary({ form, compact = false }) {
  const age = formatFullAgeLabel({ birth: form.identityVerifiedData?.birth, birthYear: form.birthYear });
  const photoUrl = useObjectUrl(form.representativePhoto);
  return (
    <div className="overflow-hidden rounded-2xl border border-[#deded9] bg-white shadow-[0_10px_28px_rgba(15,42,67,0.06)]">
      <div className="flex gap-4 bg-[#f5f5f1] p-4 sm:p-5">
        {photoUrl ? (
          <img src={photoUrl} alt="내 대표사진" className="h-[125px] w-[100px] shrink-0 rounded-xl object-cover sm:h-[145px] sm:w-[116px]" />
        ) : (
          <div className="flex h-[125px] w-[100px] shrink-0 items-center justify-center rounded-xl bg-[#f5f5f1] text-3xl">💙</div>
        )}
        <div className="flex min-w-0 flex-col justify-center gap-2">
          <span className="text-[11px] font-extrabold tracking-[0.15em] text-[#191919]">MY PROFILE</span>
          <div className="break-words text-xl font-extrabold text-[#191919]">{form.nickname || form.name || "나의 프로필"}</div>
          <div className="text-sm font-semibold text-[#666661]">{age}{form.height ? ` · ${form.height}cm` : ""}</div>
          {form.introduction ? <div className="line-clamp-2 text-xs leading-5 text-[#191919]">{form.introduction}</div> : null}
        </div>
      </div>
      <div className="grid gap-2.5 p-4 text-sm font-semibold text-[#191919] sm:p-5">
        {form.jobCategory ? <div>💼 {form.jobCategory}</div> : null}
        {form.activityAreas?.length ? <div>📍 {form.activityAreas.join(" · ")}</div> : null}
        {form.availableTimeSlots?.length ? <div>☕ {form.availableTimeSlots.join(" · ")}</div> : null}
        {!compact && form.preferredStyles?.length ? <div>💙 {form.preferredStyles.join(" · ")}</div> : null}
      </div>
    </div>
  );
}

function Frame({ screen, title, description, children, onBack, onNext, nextLabel = "다음", nextDisabled = false }) {
  useEffect(() => { document.getElementById("tw-register-title")?.focus({ preventScroll:true }); }, [screen]);
  const stageIndex=Math.max(0,REGISTER_STAGES.findIndex(stage=>stage.screens.includes(screen)));
  const stage=REGISTER_STAGES[stageIndex];
  const icons=[FiMapPin,FiShield,FiUser,FiCheckCircle];
  return <main className="tw-register-flow"><div className="tw-register-shell">
    <div className="tw-register-progress" aria-label="필수 신청 진행">
      <button type="button" onClick={onBack} aria-label={screen==="meeting"?"투윅스 홈으로":"이전 화면"}><FiArrowLeft/></button>
      <div><ol style={{"--tw-stage-progress":`${(stageIndex/(REGISTER_STAGES.length-1))*100}%`}}>{REGISTER_STAGES.map((item,i)=>{const Icon=icons[i];return <li key={item.label} aria-current={i===stageIndex?"step":undefined} className={i<stageIndex?"is-complete":i===stageIndex?"is-current":""}><span>{i<stageIndex?<FiCheck aria-label="완료"/>:<Icon aria-hidden="true"/>}</span><b>{item.label}</b></li>;})}</ol><p>{stage.label} · {stage.screens.indexOf(screen)+1}/{stage.screens.length}</p></div>
    </div>
    <section key={screen} className={`tw-register-panel register-panel-enter tw-register-screen-${screen}`}>
      {screen==="meeting"?<div className="tw-register-entry"><strong>무료 회원가입</strong><p>👤 남성 1987~1999년생 · 여성 성인 · 미혼·싱글</p></div>:null}
      <div className="tw-register-heading"><div><h1 tabIndex={-1} id="tw-register-title">{title}</h1>{description?<p>{description}</p>:null}</div><img src={screen === "identity" ? WICKY_POSES.phone : ["review","consent"].includes(screen) ? WICKY_POSES.success : screen === "occupation" ? WICKY_POSES.search : WICKY_POSES.welcome} width="43" height="43" alt=""/></div>
      <div className="tw-register-content">{children}</div>
      <div className="tw-register-actions">{onNext?<button type="button" disabled={nextDisabled} onClick={onNext} className="tw-register-next">{nextLabel}<FiChevronRight aria-hidden="true"/></button>:null}</div>
    </section>
  </div></main>;
}

function Group({ title, children }) {
  return <div className="tw-register-group"><h2>{title}</h2>{children}</div>;
}
function ValueSelect({ label, options, field, form, update, error }) {
  return <label className="tw-register-label" data-tw-field="true">{label}<select aria-invalid={Boolean(error)} value={form[field] || ""} onChange={e => update(field, e.target.value)}><option value="">선택해주세요</option>{options.map(item => <option key={optionValue(item)} value={optionValue(item)}>{optionLabel(item)}</option>)}</select><FieldError>{error}</FieldError></label>;
}

export default function ConversationalRegisterFlow({
  screen, form, setForm, errors, onBack, onNext, onIdentityVerify, identityLoading, identityError,
  existingApplication = false, existingApplicationReason = "phone", onOpenDashboard, onResetIdentity, onSubmit, submitting, onEdit,
}) {
  const update = (key, value) => setForm(prev => ({ ...prev, [key]: value }));
  const updateConsents = changes => setForm(prev => ({ ...prev, ...(changes.religionSensitive === false ? {religion:"",religionPreference:""} : {}), consents: { ...prev.consents, ...changes } }));
  const verified = form.phoneVerified === true && form.identityVerifiedData?.verified === true;
  const hasRequiredConsents = ["privacy", "profileContact", "noShowDeposit", "falseInfo"].every(key => form.consents?.[key] === true);
  const frame = { screen, onBack, onNext };

  if (screen === "meeting") return <Frame {...frame} title="어디에서 만나볼까요?" description="편하게 갈 수 있는 곳을 골라주세요." nextLabel="다음">
    <ChoiceGrid options={ACTIVITY_AREAS} value={form.activityAreas} multiple max={5} onChange={areas => setForm(prev => ({ ...prev, activityAreas: areas, preferredArea: areas.includes(prev.preferredArea) ? prev.preferredArea : (areas[0] || "") }))}/>
    <FieldError>{errors.activityAreas}</FieldError>
    {form.activityAreas?.length > 1 ? <Group title="그중 가장 편한 지역은?"><ChoiceGrid options={form.activityAreas} value={form.preferredArea} onChange={v => update("preferredArea", v)}/><FieldError>{errors.preferredArea}</FieldError></Group> : null}
  </Frame>;

  if (screen === "availability") return <Frame {...frame} title="언제 만나면 좋을까요?" description="실제로 가능한 시간대를 모두 골라주세요." nextLabel={verified ? "다음" : "본인인증하고 계속하기"}>
    <ChoiceGrid columns={2} options={TIME_SLOTS} value={form.availableTimeSlots} multiple onChange={v => update("availableTimeSlots", v)}/><FieldError>{errors.availableTimeSlots}</FieldError>
    <details className={styles.card + " mt-4"}>
      <summary className={styles.cardHeading + " justify-between !min-h-11 !p-3"}>
        <span className="text-sm font-bold">어떤 사람을 만나고 싶나요? <span className="text-xs font-normal text-[#666661]">선택</span></span>
        <FiChevronDown aria-hidden="true" />
      </summary>
      <div className={styles.cardBody + " space-y-4 border-t border-solid border-[#deded9] p-3"}>
        <PriorityFields value={form.idealPriorities} onChange={(value) => update("idealPriorities", value)} />
        {form.idealPriorities?.includes("외적 호감") && (
          <div>
            <p className="mb-2 text-sm font-semibold">어떤 인상에 끌리나요?</p>
            <Chips items={experience.IMPRESSIONS} selected={form.idealImpressions} onChange={(value) => update("idealImpressions", value)} />
          </div>
        )}
        <div className="space-y-2 border-t border-solid border-[#deded9] pt-3">
          <p className="text-sm font-semibold">꼭 맞아야 하는 조건이 있나요?</p>
          <Chips
            items={["연령 범위", "비흡연"]}
            selected={form.strictPreferences}
            max={2}
            onChange={(value) => setForm((current) => ({
              ...current,
              strictPreferences: value,
              ...(value.includes("연령 범위") ? {
                preferredAgeMin: current.preferredAgeMin || "20",
                preferredAgeMax: current.preferredAgeMax || "55",
              } : {}),
              rangeHint: value.length > (current.strictPreferences || []).length
                ? "조건이 구체적일수록 소개 가능한 상대가 줄어들 수 있어요."
                : "소개 가능한 상대의 범위가 넓어질 수 있어요.",
            }))}
          />
          {form.strictPreferences?.includes("연령 범위") && (
            <AgeRangePicker
              min={form.preferredAgeMin}
              max={form.preferredAgeMax}
              onChange={(min, max) => setForm((current) => ({
                ...current,
                preferredAgeMin: min,
                preferredAgeMax: max,
                rangeHint: Number(max) - Number(min) < Number(current.preferredAgeMax) - Number(current.preferredAgeMin)
                  ? "소개 가능한 상대가 줄어들 수 있어요."
                  : "소개 가능한 상대의 범위가 넓어질 수 있어요.",
              }))}
            />
          )}
          {form.rangeHint && <p role="status" className="text-xs leading-5 text-[#666661]">{form.rangeHint}</p>}
        </div>
      </div>
    </details>
    <IntroductionConditionsCard form={form} compact/>
  </Frame>;

  if (screen === "identity") return <Frame {...frame} title={verified ? "본인확인을 마쳤어요." : "내 소개를 준비해볼까요?"} description="안전한 만남을 위한 본인확인이에요." onNext={existingApplication ? undefined : verified ? onNext : onIdentityVerify} nextLabel={verified ? "프로필 작성하기" : identityLoading ? "인증 준비 중…" : "본인인증하고 계속하기"} nextDisabled={identityLoading}>
    <IntroductionConditionsCard form={form} compact/>
    {existingApplication ? <div className="tw-register-notice"><h2>{existingApplicationReason === "identity" ? "기존 신청 정보를 확인해야 해요." : "이미 신청한 연락처예요."}</h2><p>{existingApplicationReason === "identity" ? "신청한 기억이 없거나 연락처를 변경했다면 고객센터로 문의해주세요." : "기존 신청현황에서 이어서 확인할 수 있어요."}</p><div className="flex flex-wrap gap-4">{existingApplicationReason === "identity" ? <a href="https://open.kakao.com/o/sAJwMNCe" target="_blank" rel="noopener noreferrer">신청 내역 문의하기</a> : <button type="button" onClick={onOpenDashboard}>내 신청현황</button>}<button type="button" onClick={onResetIdentity}>번호 다시 입력</button></div></div>
    : <label className="tw-register-label">휴대폰 번호<TextField value={form.phone} onChange={v => update("phone", formatPhone(v))} placeholder="010-0000-0000" inputMode="tel" disabled={verified} error={errors.phone || errors.phoneVerify || identityError}/></label>}
    <div className="tw-register-privacy-capsules"><span><FiShield/> 실명·인증자료 비공개</span><span>🔒 연락처는 만남 후 상호 동의 시</span></div>
  </Frame>;

  if (screen === "basic") return <Frame {...frame} title="기본정보를 확인해주세요." description="인증으로 확인된 정보는 자동으로 채웠어요.">
    <div className="tw-register-identity-summary">
      {form.identityVerifiedData?.name ? <p>이름 <strong>{form.name}</strong></p> : <label className="tw-register-label">이름<TextField value={form.name} onChange={v => update("name", v)} placeholder="이름" error={errors.name}/></label>}
      {form.identityVerifiedData?.gender ? <p>성별 <strong>{form.gender === "male" ? "남성" : "여성"}</strong></p> : <Group title="성별"><ChoiceGrid options={[{label:"남성",value:"male"},{label:"여성",value:"female"}]} value={form.gender} onChange={v => setForm(prev => ({ ...prev, gender: v, birthYear: "" }))}/><FieldError>{errors.gender}</FieldError></Group>}
      {form.identityVerifiedData?.birth ? <p>출생연도 <strong>{form.birthYear}년생</strong><FieldError>{errors.birthYear}</FieldError></p> : <label className="tw-register-label">출생연도<SlimSelect value={form.birthYear} onChange={v => update("birthYear", v)} options={eligibleBirthYears(form.gender)} placeholder="출생연도 선택" error={errors.birthYear}/></label>}
    </div>
    <Group title="키"><SlimSelect value={form.height} onChange={v => update("height", v)} options={Array.from({length: MAX_HEIGHT - MIN_HEIGHT + 1}, (_, i) => MAX_HEIGHT - i)} placeholder="키 선택" suffix="cm" error={errors.height}/></Group>
    <label className="tw-register-checkbox"><input type="checkbox" checked={form.maritalStatus === "single"} onChange={e => update("maritalStatus", e.target.checked ? "single" : "")}/><span>미혼·싱글이며 현재 교제 중인 상대가 없습니다.</span></label><FieldError>{errors.maritalStatus}</FieldError>
  </Frame>;

  if (screen === "introduction") return <Frame {...frame} title="나를 소개해주세요." description="닉네임과 짧은 소개만 적어주세요. 회사·학교명과 연락처는 넣지 말아주세요.">
    <label className="tw-register-label">닉네임<TextField value={form.nickname} onChange={v => update("nickname", v)} placeholder="상대에게 보여줄 닉네임" maxLength={20} error={errors.nickname}/></label>
    <details className={styles.card + " my-4"}>
      <summary className={styles.cardHeading + " justify-between !min-h-11 !p-3"}>
        <span className="text-sm font-bold">나를 닮은 매력 고르기 <span className="text-xs font-normal text-[#666661]">선택 · 최대 3개</span></span>
        <FiChevronDown aria-hidden="true" />
      </summary>
      <div className={styles.cardBody + " border-t border-solid border-[#deded9] p-3"}>
        <Chips items={Object.keys(experience.CHARMS)} selected={form.charmTypes} onChange={(value) => update("charmTypes", value)} />
      </div>
    </details>
    <label className="tw-register-label" data-tw-field="true">자기소개<textarea value={form.introduction || ""} onChange={e => update("introduction", e.target.value)} maxLength={MAX_INTRO_LENGTH} rows={3} placeholder="예: 주말에는 동네 카페와 산책길을 찾아다녀요. 편안하게 대화할 분을 만나고 싶어요."/><span className="tw-register-hint">{introCharacterCount(form.introduction)}/{MAX_INTRO_LENGTH}자 · 최소 {MIN_INTRO_LENGTH}자</span><FieldError>{errors.introduction}</FieldError></label>
  </Frame>;

  if (screen === "profile") return <Frame {...frame} title="사진으로 먼저 인사해요." description="얼굴·전신·일상 사진, 3장 이상을 담아주세요."><PhotoUploadGrid compact representativePhoto={form.representativePhoto} additionalPhotos={form.additionalPhotos} setForm={setForm} error={errors.representativePhoto || errors.additionalPhotos}/></Frame>;

  if (screen === "occupation") return <Frame {...frame} title="직업과 학력을 알려주세요." description="정확한 회사·학교명과 인증자료는 운영자만 확인해요.">
    <div className="tw-occupation-grid"><ValueSelect label="직업군" options={JOB_CATEGORIES} field="jobCategory" form={form} update={update} error={errors.jobCategory}/>
    {form.jobCategory === "회사원" ? <ValueSelect label="회사 유형" options={COMPANY_SCALE_OPTIONS} field="companyScale" form={form} update={update} error={errors.companyScale}/> : null}
    <label className="tw-register-label tw-span-two">회사·기관·직업 상세<TextField value={form.organizationName} onChange={v => update("organizationName", v)} placeholder={form.jobCategory === "학생" ? "학교명" : "회사명 또는 활동명"} maxLength={60} error={errors.organizationName}/></label>
    <label className="tw-register-label tw-span-two" data-tw-field="true">직업 인증자료<span className="tw-document-upload"><FiUploadCloud aria-hidden="true"/><span><b>{form.verificationDocument ? "인증자료 변경" : "인증자료 첨부"}</b><small>{form.verificationDocument?.name || "눌러서 사진을 선택해주세요"}</small></span><input aria-label="직업 인증자료 첨부" type="file" accept="image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif,.heic,.heif" onChange={e => update("verificationDocument", e.target.files?.[0] || null)}/></span><span className="tw-register-hint">명함·사원증·학생증 등 · 큰 이미지는 자동으로 줄여요(원본 50MB까지). 불필요한 개인정보는 가려주세요.</span><FieldError>{errors.verificationDocument}</FieldError></label>
    <ValueSelect label="최종학력" options={EDUCATION_OPTIONS} field="educationLevel" form={form} update={update} error={errors.educationLevel}/><SchoolAutocomplete value={form.schoolName} onChange={v => update("schoolName", v)} error={errors.schoolName}/></div>
  </Frame>;

  if (screen === "values") return <Frame {...frame} title="관계와 생활을 함께 살펴요." description="내 생각과 평소 생활을 골라주세요.">
    <ValueSelect label="결혼 의향" options={MARRIAGE_PLAN_OPTIONS} field="marriagePlan" form={form} update={update} error={errors.marriagePlan}/>
    <ValueSelect label="자녀 계획" options={CHILDREN_PLAN_OPTIONS} field="childrenPlan" form={form} update={update} error={errors.childrenPlan}/>
    <ValueSelect label="내 흡연 여부" options={SMOKING_OPTIONS} field="smoking" form={form} update={update} error={errors.smoking}/>
    <ValueSelect label="내 음주 빈도" options={DRINKING_FREQUENCY_OPTIONS} field="drinkingFrequency" form={form} update={update} error={errors.drinkingFrequency}/>
    <p className="tw-register-hint">✨ 취향·상대 선호는 가입 후 더할 수 있어요.</p>
  </Frame>;

  if (screen === "optional") return <Frame {...frame} title="조금 더 알려주셔도 좋아요." description="선택 입력이에요. 건너뛰어도 가입할 수 있어요." nextLabel="다음"><details className="tw-register-details"><summary>종교·종교 선호 입력 <span>선택</span></summary><div><ConsentAgreementPanel onlyReligion consents={form.consents} onChange={updateConsents}/>{form.consents?.religionSensitive === true ? <><ValueSelect label="내 종교" options={RELIGION_OPTIONS} field="religion" form={form} update={update}/><ValueSelect label="상대 종교 수용 범위" options={RELIGION_PREFERENCE_OPTIONS} field="religionPreference" form={form} update={update}/></> : <p className="tw-register-hint">종교를 입력하려면 선택 동의를 확인해주세요. 동의 없이도 가입할 수 있어요.</p>}</div></details>
    <details className="tw-register-details"><summary>추천인·가입경로 입력 <span>선택</span></summary><div><ValueSelect label="알게 된 경로" options={SELF_REPORTED_SOURCE_OPTIONS} field="selfReportedSource" form={form} update={update}/>{form.selfReportedSource === "other" ? <TextField value={form.selfReportedSourceDetail} onChange={v => update("selfReportedSourceDetail", v)} placeholder="알게 된 경로" maxLength={60}/> : null}<label className="tw-register-checkbox"><input type="checkbox" checked={form.hasReferrer} onChange={e => update("hasReferrer", e.target.checked)}/><span>추천인이 있어요</span></label>{form.hasReferrer ? <><TextField value={form.referrerName} onChange={v => update("referrerName", v)} placeholder="추천인 이름·닉네임" maxLength={30}/><TextField value={form.referrerPhoneLast4} onChange={v => update("referrerPhoneLast4", v.replace(/\D/g, "").slice(0,4))} placeholder="추천인 연락처 뒤 4자리" inputMode="numeric"/></> : null}</div></details>
  </Frame>;

  if (screen === "consent") return <Frame {...frame} title="신청 전 약속을 확인해주세요." nextLabel="내 프로필 확인하기" nextDisabled={!hasRequiredConsents}>
    <div className="tw-register-privacy"><FiShield aria-hidden="true"/><p>서로 만나기로 했을 때만 매칭비가 발생해요. 양측 수락 후, 일정 조율 전에 입금액을 안내해요.</p></div>
    <ConsentAgreementPanel consents={form.consents} onChange={updateConsents} error={errors.consents}/>

  </Frame>;

  return <Frame {...frame} title="마지막으로 확인해주세요." description="접수 후 운영자가 프로필을 검토해요." onNext={onSubmit} nextLabel={submitting ? "안전하게 저장 중…" : "신청 접수하기"} nextDisabled={submitting}><ProfileSummary form={form}/><IntroductionConditionsCard form={form} compact/>
    <details className="tw-register-review"><summary>직업·생활 기준 확인하기</summary><dl>
      <div><dt>출생연도 · 키</dt><dd>{form.birthYear}년생 · {form.height}cm</dd></div>
      <div><dt>직업</dt><dd>{form.jobCategory} · {form.organizationName}</dd></div>
      <div><dt>학력</dt><dd>{form.educationLevel} · {form.schoolName}</dd></div>
      <div><dt>결혼 의향</dt><dd>{MARRIAGE_PLAN_OPTIONS.find(i => i.value === form.marriagePlan)?.label}</dd></div>
      <div><dt>자녀 계획</dt><dd>{CHILDREN_PLAN_OPTIONS.find(i => i.value === form.childrenPlan)?.label}</dd></div>
      <div><dt>흡연 · 음주</dt><dd>{SMOKING_OPTIONS.find(i => i.value === form.smoking)?.label} · {DRINKING_FREQUENCY_OPTIONS.find(i => i.value === form.drinkingFrequency)?.label}</dd></div>
      <div><dt>제출 자료</dt><dd>프로필 사진 {[form.representativePhoto,...(form.additionalPhotos || [])].filter(Boolean).length}장 · 인증자료 {form.verificationDocument ? "첨부" : "미첨부"}</dd></div>
    </dl><div className="flex flex-wrap gap-4">{[["basic","기본정보"],["occupation","직업·학력"],["values","생활 기준"]].map(([key,label]) => <button key={key} type="button" onClick={() => onEdit?.(key)}>{label} 수정</button>)}</div></details></Frame>;
}
