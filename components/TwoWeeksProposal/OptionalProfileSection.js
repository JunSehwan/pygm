import { useEffect, useRef, useState } from "react";
import { FiChevronDown } from "react-icons/fi";
import { ChoiceGrid, InterestPicker, MbtiPicker, AgeRangePicker } from "../TwoWeeksRegister/ConversationalRegisterFlow";
import {
  PREFERRED_STYLE_OPTIONS, JOB_CATEGORIES, SMOKING_PREFERENCE_OPTIONS,
  DRINKING_PREFERENCE_OPTIONS, RELIGION_OPTIONS, RELIGION_PREFERENCE_OPTIONS,
} from "../TwoWeeksRegister/constants";
import { trackTwoWeeksEvent } from "lib/gtag";
import styles from "./DashboardUI.module.css";
import experienceStyles from "../TwoWeeksShared/Experience.module.css";
import { buildProfileEditInitialForm, validateProfileEditForm } from "./helpers";

const field = experienceStyles.control + " mt-1.5 block min-h-11 w-full px-3 py-2 font-normal";

function OptionalSelect({ title, options, value, onChange }) {
  return (
    <label className="block min-w-0 text-sm font-semibold">
      {title}
      <select value={value || ""} onChange={(event) => onChange(event.target.value)} className={field}>
        <option value="">미입력</option>
        {options.map(({ value: option, label }) => <option key={option} value={option}>{label}</option>)}
      </select>
    </label>
  );
}

export default function OptionalProfileSection({ application, editable, saving, onSave }) {
  const [form, setForm] = useState(() => buildProfileEditInitialForm(application));
  const [message, setMessage] = useState("");
  const [hasError, setHasError] = useState(false);
  const lock = useRef(false);
  const trafficType = application?.testMode ? "test" : "external";

  useEffect(() => {
    trackTwoWeeksEvent("twoweeks_enrichment_open", { flow_version: "coffee_20261121", traffic_type: trafficType });
  }, [trafficType]);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const save = async (event) => {
    event.preventDefault();
    if (!editable || saving || lock.current) return;
    const firstError = Object.values(validateProfileEditForm(form))[0];
    setHasError(Boolean(firstError));
    setMessage(firstError || "");
    if (firstError) return;
    lock.current = true;
    try {
      if (await onSave?.(form, { inlineFeedback: true }) === false) return;
      trackTwoWeeksEvent("twoweeks_enrichment_save", { flow_version: "coffee_20261121", traffic_type: trafficType });
      setMessage("선택한 취향을 저장했어요.");
    } catch {
      setHasError(true);
      setMessage("저장하지 못했어요. 입력한 내용을 다시 저장해 주세요.");
    } finally {
      lock.current = false;
    }
  };

  return (
    <section className={styles.panel + " " + styles.preferences}>
      <p className={styles.copy}>
        {editable ? "관심사와 상대 선호는 원하는 항목만 입력할 수 있어요." : "진행 중인 만남이 끝나면 취향을 수정할 수 있어요."}
      </p>
      <form className="mt-5" onSubmit={save}>
        <fieldset disabled={saving || !editable} className="min-w-0 space-y-5">
          <div className={styles.editBlock + " space-y-5"}>
            <h2 className={styles.heading}>나를 더 알아가요</h2>
            <MbtiPicker value={form.mbti} draft={form.mbtiDraft} onChange={(values) => setForm((current) => ({ ...current, ...values }))} />
            <InterestPicker value={form.interests} onChange={(value) => update("interests", value)} />
          </div>
          <div className={styles.editBlock + " space-y-4"}>
            <h2 className={styles.heading}>만나고 싶은 사람</h2>
            <div>
              <h3 className="mb-2 text-sm font-semibold">희망 연령</h3>
              <AgeRangePicker min={form.preferredAgeMin} max={form.preferredAgeMax} onChange={(min, max) => setForm((current) => ({ ...current, preferredAgeMin: min, preferredAgeMax: max }))} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <OptionalSelect title="상대의 흡연 허용 범위" options={SMOKING_PREFERENCE_OPTIONS} value={form.smokingPreference} onChange={(value) => update("smokingPreference", value)} />
              <OptionalSelect title="상대의 음주 선호" options={DRINKING_PREFERENCE_OPTIONS} value={form.preferredDrinking} onChange={(value) => update("preferredDrinking", value)} />
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">마음이 가는 스타일 <span className="font-normal text-[var(--tw-dashboard-muted)]">최대 3개</span></h3>
              <ChoiceGrid options={PREFERRED_STYLE_OPTIONS} value={form.preferredStyles} multiple max={3} onChange={(value) => update("preferredStyles", value)} />
            </div>
            <details className="rounded-xl bg-[#f2f7fb]">
              <summary className={experienceStyles.cardHeading + " justify-between !min-h-11 !px-3 !py-2 text-sm font-semibold"}>
                직업·추가 희망조건 <FiChevronDown size={17} aria-hidden="true" />
              </summary>
              <div className="space-y-3 px-3 pb-3">
                <p className={styles.copy}>선호 직업군을 최대 2개 고를 수 있어요.</p>
                <ChoiceGrid options={JOB_CATEGORIES} value={form.preferredJobCategories} multiple max={2} onChange={(value) => update("preferredJobCategories", value)} />
                <label className="block text-sm font-semibold">
                  추가로 바라는 점
                  <textarea value={form.additionalPreference} onChange={(event) => update("additionalPreference", event.target.value)} maxLength={300} rows={3} className={field + " resize-y"} />
                </label>
              </div>
            </details>
            {application?.consents?.religionSensitive === true && (
              <div className="grid gap-3 sm:grid-cols-2">
                <OptionalSelect title="내 종교" options={RELIGION_OPTIONS} value={form.religion} onChange={(value) => update("religion", value)} />
                <OptionalSelect title="상대 종교 수용 범위" options={RELIGION_PREFERENCE_OPTIONS} value={form.religionPreference} onChange={(value) => update("religionPreference", value)} />
              </div>
            )}
          </div>
        </fieldset>
        {message && <p role={hasError ? "alert" : "status"} className={styles.copy + " mt-4"}>{message}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="submit" className={styles.primary + " w-full sm:w-auto"} disabled={saving || !editable}>{saving ? "저장 중…" : "취향 저장"}</button>
        </div>
      </form>
    </section>
  );
}
