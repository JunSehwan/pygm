import { FiCheck, FiPlus } from "react-icons/fi";
import data from "../../functions/shared/twoWeeksExperience";
import styles from "./Experience.module.css";

export function Chips({ items, selected = [], onChange, max = 3 }) {
  const values = Array.isArray(selected) ? selected : [];
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => {
        const active = values.includes(item);
        return (
          <button
            type="button"
            key={item}
            aria-pressed={active}
            disabled={!active && values.length >= max}
            onClick={() => onChange(active ? values.filter((value) => value !== item) : [...values, item])}
            className={styles.chip}
          >
            {active ? <FiCheck aria-hidden="true" size={15} /> : <FiPlus aria-hidden="true" size={14} />}
            {item}
          </button>
        );
      })}
    </div>
  );
}

export function PriorityFields({ value = [], onChange }) {
  const selected = Array.isArray(value) ? value : [];
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-base font-bold">소개받을 때 중요한 점</legend>
      <p className="mb-3 text-[13px] leading-5 text-slate-600">중요한 순서대로 최대 3개를 골라주세요.</p>
      <div className="grid gap-2.5 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <label key={index} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 text-sm sm:grid-cols-1 sm:gap-1.5">
            <span className="font-semibold text-slate-700">{index + 1}순위</span>
            <select
              className={styles.control + " block min-h-11 w-full px-3"}
              value={selected[index] || ""}
              disabled={index > 0 && !selected[index - 1]}
              onChange={(event) => {
                const next = selected.filter((_, position) => position !== index);
                if (event.target.value) next.splice(index, 0, event.target.value);
                onChange(next);
              }}
            >
              <option value="">선택 안 함</option>
              {data.PRIORITIES.filter(
                (item) => !selected.includes(item) || selected[index] === item,
              ).map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
