import { useEffect, useState } from "react";
import { FiChevronDown, FiMapPin } from "react-icons/fi";
import { httpsCallable } from "firebase/functions";
import policy from "../../functions/shared/twoWeeksExperience";
import styles from "../TwoWeeksShared/Experience.module.css";
import ui from "./DashboardUI.module.css";
import { DateCourseEditor, useDateCourseVersion } from "./ExperienceProfile";
import { getMemberServices } from "./proposalService";

export function useCourseOptions(app, matchId, enabled) {
  const [result, setResult] = useState(null);
  const [consented, setConsented] = useState([]);
  const [requestVersion, setRequestVersion] = useState(0);
  const applicationId = app?.id;
  const uid = app?.uid;
  const version = useDateCourseVersion();
  const key = JSON.stringify([applicationId, uid, matchId]);
  useEffect(() => { setConsented([]); }, [key]);

  useEffect(() => {
    if (!enabled || !applicationId || !matchId) return undefined;
    let live = true;
    let requestNumber = 0;
    const load = async () => {
      const request = ++requestNumber;
      try {
        const { functions } = await getMemberServices({ id: applicationId, uid });
        const response = await httpsCallable(functions, "getTwoWeeksDateCourseOptions")({ applicationId, matchId });
        if (!live || request !== requestNumber) return;
        const options = response.data.options || [];
        setResult({ key, options, failed: false });
        setConsented((choices) => choices.filter((id) => options.some((option) => option.id === id)));
      } catch {
        if (live && request === requestNumber) setResult((previous) => ({
          key, options: previous?.key === key ? previous.options : null, failed: true,
        }));
      }
    };
    load();
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
    };
  }, [key, uid, applicationId, matchId, enabled, version, requestVersion]);

  return {
    options: enabled && result?.key === key ? result.options : null,
    failed: enabled && result?.key === key && result.failed,
    consented,
    setConsented,
    reload: () => setRequestVersion((current) => current + 1),
  };
}

export function CourseOptionDetails({ course, viewerId }) {
  return (
    <div className="min-w-0 space-y-1.5 break-words">
      <p className="text-xs font-semibold text-[#175e8c]">
        {course.ownerId === viewerId ? "내가 제안한 코스" : "상대가 제안한 코스"}
        {course.type ? " · " + course.type : ""}
      </p>
      <p className="text-base font-bold text-slate-900">{course.courseName || course.cafeName}</p>
      {course.cafeReason && <p className="whitespace-pre-line text-sm leading-6 text-slate-700">{course.cafeReason}</p>}
      {course.meetingPoint && <p className="text-sm leading-6">만날 위치 · {course.meetingPoint}</p>}
      {course.address && <p className="text-xs leading-5 text-slate-600">{course.address}</p>}
    </div>
  );
}

export function CourseChoices({ options, failed, viewerId, selected, onChange, onRetry }) {
  return (
    <section aria-labelledby="tw-course-choices" className={styles.card + " my-4 min-w-0 space-y-3 p-3.5"}>
      <h3 id="tw-course-choices" className="text-base font-bold">나만의 데이트 코스 <span className="text-xs font-normal text-slate-600">선택</span></h3>
      <p className="break-keep text-sm leading-6 text-slate-600">
        마음에 드는 코스를 카페 후보 3곳에 더할 수 있어요. 상대가 고르면 그 코스로 만나요.
      </p>
      {options?.map((course) => {
        const checked = selected.includes(course.id);
        return (
          <article key={course.id} className={"min-w-0 rounded-xl border border-solid p-3 " + (checked ? "border-[#175e8c] bg-[#eaf5fd]" : "border-slate-200")}>
            <CourseOptionDetails course={course} viewerId={viewerId} />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold text-[#175e8c]">
                <input className="h-4 w-4 accent-[#175e8c]" type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked
                  ? [...selected, course.id] : selected.filter((id) => id !== course.id))} />
                {checked ? "후보에 추가됨" : "후보에 추가"}
              </label>
              {course.cafeMapUrl && <a className={ui.secondary + " !min-h-10"} href={course.cafeMapUrl} target="_blank" rel="noopener noreferrer">
                <FiMapPin aria-hidden="true" /> 네이버지도
              </a>}
            </div>
          </article>
        );
      })}
      {failed && <div className="flex flex-wrap items-center gap-2">
        <p role="status" className={ui.copy}>최신 코스를 확인하지 못했어요.</p>
        <button type="button" className={ui.secondary + " !min-h-10"} onClick={onRetry}>다시 확인</button>
      </div>}
      {!options && !failed && <p role="status" className={ui.copy}>선택할 수 있는 코스를 확인하고 있어요.</p>}
      {options?.length === 0 && <p className={ui.copy}>운영자가 확인한 코스가 여기에 표시돼요.</p>}
      {Boolean(options?.length) && <p className={ui.copy}>{policy.COURSE_RESERVATION_NOTE}</p>}
      <details className="rounded-xl border border-solid border-slate-200">
        <summary className={styles.cardHeading + " justify-between !min-h-11 !px-3 !py-2 text-sm font-semibold"}>
          내 코스 등록·수정 <FiChevronDown size={17} aria-hidden="true" />
        </summary>
        <div className={styles.cardBody + " border-t border-solid border-slate-200 p-3"}><DateCourseEditor /></div>
      </details>
    </section>
  );
}
