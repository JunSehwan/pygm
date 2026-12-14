import { createContext, useContext, useEffect, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import {
  FiAward, FiBookOpen, FiBriefcase, FiChevronDown, FiGlobe, FiHeart,
  FiMapPin, FiShield, FiStar, FiUpload,
} from "react-icons/fi";
import styles from "../TwoWeeksShared/Experience.module.css";
import ui from "./DashboardUI.module.css";
import policy from "../../functions/shared/twoWeeksExperience";
import { Chips, PriorityFields } from "../TwoWeeksShared/StoryFields";
import {
  getMemberServices,
  loadFeedbackPartnerProfile,
} from "./proposalService";
const Context = createContext({});
const button = ui.primary;
const quietButton = ui.secondary;
const field = styles.control + " mt-1.5 block min-h-11 w-full min-w-0 px-3 py-2 font-normal";
const label = "min-w-0 text-sm font-semibold text-slate-800";
const help = ui.copy;
export const STATUS = {
  pending: "검토 중",
  approved: "확인 완료",
  supplement: "보완 요청",
  rejected: "반려",
  revoked: "철회",
  held: "검토 보류",
  unverified: "미인증",
  cancelled: "신청 취소",
  disabled: "비활성",
  empty: "미작성",
  reviewing: "재검토",
};
export function ExperienceProvider({ application, matchId, children }) {
  const [current, setCurrent] = useState(null);
  const id = application?.id;
  useEffect(() => {
    let live = true,
      stop;
    setCurrent(null);
    if (id)
      getMemberServices(application)
        .then((s) => {
          if (live)
            stop = onSnapshot(
              doc(s.db, "twoweeksApplications", id),
              (snap) => {
                if (snap.exists()) setCurrent({ ...snap.data(), id });
              },
              () => {},
            );
        })
        .catch(() => {});
    return () => {
      live = false;
      stop?.();
    };
  }, [id, application?.uid]);
  return (
    <Context.Provider
      value={{ app: current?.id === id ? current : application, matchId }}
    >
      {children}
    </Context.Provider>
  );
}
function useSave(app) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    lock = useRef(false);
  const run = async (payload, done) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { functions } = await getMemberServices(app);
      await httpsCallable(functions, "manageTwoWeeksMemberExperience", {
        timeout: 95000,
      })({ ...payload, applicationId: app.id });
      setMessage("저장했어요.");
      done?.();
      return true;
    } catch (e) {
      setMessage(e?.message || "저장하지 못했어요. 다시 시도해주세요.");
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, message, run };
}
function StoryEditor({ app, save }) {
  const original = app.communityProfile || {};
  const [profile, setProfile] = useState(() => policy.storyProfile(original));
  const [revision] = useState(original.revision || "");
  const [hint, setHint] = useState("");
  const { busy, message, run } = save;
  const update = (key, value) => setProfile((current) => ({ ...current, [key]: value }));

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        run({ action: "story", profile, revision });
      }}
    >
      <fieldset className="min-w-0 space-y-6" disabled={busy}>
        <section aria-labelledby="tw-charm-title" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <h4 id="tw-charm-title" className="text-base font-bold">나는 어떤 사람인가요?</h4>
            <span className="text-xs font-semibold tabular-nums text-slate-600">최대 3개 · {profile.types.length}/3</span>
          </div>
          <p className={help}>나와 닮은 매력을 고르면 짧은 질문을 드려요.</p>
          <Chips items={Object.keys(policy.CHARMS)} selected={profile.types} onChange={(value) => update("types", value)} />
          {profile.types.map((charm) => (
            <label key={charm} className={styles.reveal + " block rounded-xl bg-[#f3f7fc] p-3.5"}>
              <span className="text-xs font-bold text-[#275db0]">{charm}</span>
              <span className="mt-1 block break-keep text-sm font-semibold leading-6">{policy.CHARMS[charm]}</span>
              <textarea
                className={field + " resize-y"}
                placeholder="편하게 한두 문장으로 적어주세요."
                value={profile.stories[charm] || ""}
                maxLength={180}
                rows={2}
                onChange={(event) => update("stories", { ...profile.stories, [charm]: event.target.value })}
              />
              <span className="mt-1 block text-right text-xs text-slate-600">{(profile.stories[charm] || "").length}/180</span>
            </label>
          ))}
          {profile.types.length > 0 && (
            <p className={help}>답변은 운영자 검토 후 상대에게 보여요. 연락처·회사명·학교명은 빼주세요.</p>
          )}
        </section>
        <section className="space-y-4 border-t border-solid border-slate-200 pt-5">
          <PriorityFields value={profile.priorities} onChange={(value) => update("priorities", value)} />
          <div>
            <h4 className="mb-2 text-sm font-semibold">어떤 인상에 끌리나요? <span className="font-normal text-slate-500 text-xs">선택</span></h4>
            <Chips items={policy.IMPRESSIONS} selected={profile.impressions} onChange={(value) => update("impressions", value)} />
          </div>
        </section>
        <section className="space-y-2 border-t border-solid border-slate-200 pt-5">
          <h4 className="text-sm font-semibold">꼭 맞아야 하는 조건이 있나요? <span className="font-normal text-slate-500 text-xs">선택</span></h4>
          <Chips
            items={["연령 범위", "비흡연"]}
            selected={profile.required}
            max={2}
            onChange={(value) => {
              setHint(value.length > profile.required.length
                ? "조건이 구체적일수록 소개 가능한 상대가 줄어들 수 있어요."
                : "소개 가능한 상대의 범위가 넓어질 수 있어요.");
              update("required", value);
            }}
          />
          <p className={help}>연령은 소개조건에 저장한 희망 범위를 사용해요.</p>
          {hint && <p className={help} role="status">{hint}</p>}
        </section>
        <button className={button + " w-full sm:w-auto"} type="submit">
          {busy ? "저장 중…" : "스토리와 소개조건 저장"}
        </button>
      </fieldset>
      <p className={help + (message ? " mt-2" : "")} role="status">{message}</p>
    </form>
  );
}
const courseGuide = "두 분이 만남을 수락하면, 일정 조율에서 운영자가 확인한 코스를 제안할 수 있어요.";

export function DateCourseEditor() {
  const { app } = useContext(Context);
  return app ? <MemberCourseEditor key={app.id} app={app} /> : null;
}

export function useDateCourseVersion() {
  const { app } = useContext(Context);
  return [app?.dateCourse?.revision, app?.dateCourse?.status].filter(Boolean).join(":");
}

function MemberCourseEditor({ app }) {
  const save = useSave(app);
  return <CourseEditor key={app.dateCourse?.revision || ""} old={app.dateCourse} save={save} />;
}

function CourseEditor({ old, save }) {
  const { COURSE_LIMITS, COURSE_TYPES, COURSE_RESERVATION_NOTE, courseMapUrl } = policy;
  const [editing, setEditing] = useState(!old);
  const original = {
    name: old?.name || "",
    type: old?.type || "",
    venue: old?.venue || "",
    address: old?.address || "",
    description: old?.description || "",
  };
  const [course, setCourse] = useState(original);
  const { busy, message, run } = save;
  const update = (key, value) => setCourse((current) => ({ ...current, [key]: value }));
  const remove = () => {
    if (window.confirm("저장한 코스를 삭제할까요?")) run({ action: "removeCourse", revision: old.revision });
  };
  const inRange = Object.entries(COURSE_LIMITS).every(([key, limit]) => course[key].trim().length <= limit);

  return (
    <div className="space-y-3.5">
      {old?.reason && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{old.reason}</p>}
      {editing ? (
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!inRange) return;
          run({ action: "course", course: { ...course, formatVersion: 2 }, revision: old?.revision });
        }}>
          <fieldset disabled={busy} className="grid min-w-0 gap-4">
            <p className={help}>공개 장소에서 1시간 정도 함께 즐길 수 있는, 내가 자신 있는 데이트 코스를 만들어주세요.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>
                코스 이름 <span className="font-normal text-slate-500 text-xs">({COURSE_LIMITS.name}자 이내)</span>
                <input className={field} required maxLength={COURSE_LIMITS.name} value={course.name} placeholder="예: 호수 한 바퀴와 커피" onChange={(event) => update("name", event.target.value)} />
              </label>
              <label className={label}>
                데이트 유형
                <select className={field} required value={course.type} onChange={(event) => update("type", event.target.value)}>
                  <option value="">유형을 골라주세요</option>
                  {COURSE_TYPES.map((type) => <option key={type}>{type}</option>)}
                </select>
              </label>
            </div>
            <label className={label}>
              만날 위치 <span className="font-normal text-slate-500 text-xs">({COURSE_LIMITS.venue}자 이내)</span>
              <input className={field} required maxLength={COURSE_LIMITS.venue} value={course.venue} placeholder="예: 일산호수공원 입구에서 봐요!" onChange={(event) => update("venue", event.target.value)} />
            </label>
            <div className="space-y-2">
              <label className={label + " block"}>
                장소 주소
                <input className={field} required maxLength={COURSE_LIMITS.address} value={course.address} placeholder="네이버지도에서 확인한 주소를 넣어주세요" onChange={(event) => update("address", event.target.value)} />
              </label>
              <a className={quietButton + " !min-h-10"} href={courseMapUrl(course.address) || "https://map.naver.com/"} target="_blank" rel="noopener noreferrer">
                <FiMapPin aria-hidden="true" /> 네이버지도에서 주소 찾기
              </a>
            </div>
            <label className={label}>
              코스 소개 <span className="font-normal text-slate-500 text-xs">({COURSE_LIMITS.description}자 이내)</span>
              <textarea className={field + " resize-y"} required rows={2} maxLength={COURSE_LIMITS.description} value={course.description} placeholder="예: 호수 산책로를 함께 걷고 근처 카페에서 얘기해요." onChange={(event) => update("description", event.target.value)} />
              <span className="mt-1 block text-right text-xs font-normal text-slate-500 ">{course.description.length}/{COURSE_LIMITS.description}</span>
            </label>
            <p className={help}>{COURSE_RESERVATION_NOTE}</p>
            {!inRange && <p role="alert" className="text-sm font-medium text-rose-700">기존 코스의 문구를 위에 표시된 글자 수에 맞게 줄여주세요.</p>}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={button} disabled={!inRange}>{busy ? "저장 중…" : old ? "수정하고 재심사 요청" : "코스 심사 요청"}</button>
              {old && <button type="button" className={quietButton} onClick={() => { setCourse(original); setEditing(false); }}>수정 취소</button>}
            </div>
          </fieldset>
        </form>
      ) : (
        <>
          <div className="space-y-2">
            <p className="text-xs font-bold text-[var(--tw-dashboard-accent,#175e8c)]">{old.type} · {STATUS[old.status] || "저장됨"}</p>
            <h4 className="break-words text-base font-bold">{old.name}</h4>
            <p className="whitespace-pre-line break-words text-sm leading-6">{old.description}</p>
            <p className={help}>만날 위치 · {old.venue}</p>
            <p className={help}>{old.address}</p>
            {old.address && <a className={quietButton + " !min-h-10"} href={courseMapUrl(old.address)} target="_blank" rel="noopener noreferrer"><FiMapPin aria-hidden="true" />네이버지도 보기</a>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy} onClick={() => setEditing(true)}>코스 수정</button>
            <button type="button" className={quietButton} disabled={busy} onClick={remove}>{busy ? "처리 중…" : "코스 삭제"}</button>
          </div>
        </>
      )}
      <p className={help} role="status">{message}</p>
    </div>
  );
}
function ProofForm({ app, type }) {
  const record = app.trustPass?.[type] || {},
    [file, setFile] = useState(null),
    [consent, setConsent] = useState(false),
    [reading, setReading] = useState(false),
    [error, setError] = useState(""),
    { busy, message, run } = useSave(app);
  const fileInput = useRef(null);
  const submit = async () => {
    if (!file || !consent || reading || busy) return;
    setReading(true);
    setError("");
    try {
      if (
        file.size > 4194304 ||
        !["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(
          file.type,
        )
      )
        throw Error("4MB 이하 PDF·JPG·PNG·WEBP 파일을 선택해주세요.");
      const base64 = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(",")[1]);
        r.onerror = () => reject(Error("파일을 읽을 수 없어요."));
        r.readAsDataURL(file);
      });
      await run({
        action: "submitProof",
        type,
        revision: record.revision,
        consent,
        file: { type: file.type, base64 },
      }, () => {
        setFile(null);
        setConsent(false);
        if (fileInput.current) fileInput.current.value = "";
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setReading(false);
    }
  };
  return (
    <div className="mt-3 space-y-3">
      <p className="text-sm font-medium">{policy.PROOFS[type]}</p>
      <p className={help}>
        주민등록번호·가족정보·상세 주소를 가려주세요. 원본은 운영자만 열람하며 심사 종료 시 삭제해요. 대기 자료는 최대 14일 후 파기 대상이 돼요.
      </p>
      {record.reason && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{record.reason}</p>}
      {record.expiresAt && <p className={help}>유효기간 {record.expiresAt.slice(0, 10)}</p>}
      <label className={styles.upload}>
        <FiUpload aria-hidden="true" size={19} />
        <span className="min-w-0">
          <span className="block text-sm font-bold">증빙자료 첨부</span>
          <span className="mt-0.5 block break-all text-xs text-slate-600">{file?.name || "4MB 이하 PDF·JPG·PNG·WEBP"}</span>
        </span>
        <input
          ref={fileInput}
          aria-label="증빙자료 첨부"
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          disabled={busy || reading}
          onChange={(event) => setFile(event.target.files[0] || null)}
        />
      </label>
      <label className="flex min-h-11 cursor-pointer items-start gap-2 text-sm leading-6">
        <input className="mt-1 h-4 w-4 shrink-0 accent-[#275db0]" type="checkbox" checked={consent} disabled={busy || reading} onChange={(event) => setConsent(event.target.checked)} />
        선택 인증을 위한 자료 처리와 확인 배지 공개에 동의합니다.
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={!file || !consent || busy || reading} onClick={submit}>
          {busy ? "자료 제출 중…" : reading ? "파일 읽는 중…" : "자료 제출"}
        </button>
        {record.revision && record.status !== "cancelled" && (
          <button type="button" className={quietButton} disabled={busy || reading} onClick={() => {
            if (window.confirm("이 인증을 취소할까요?")) run({ action: "cancelProof", type, revision: record.revision });
          }}>
            인증 취소
          </button>
        )}
      </div>
      <p className={help} role="status">{error || message}</p>
    </div>
  );
}
function ExperienceCard({ id, title, description, status, icon: Icon, children }) {
  return (
    <details id={id} className={styles.card}>
      <summary className={styles.cardHeading}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--tw-dashboard-soft)] text-[var(--tw-dashboard-accent)]">
          <Icon aria-hidden="true" size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold">{title}</span>
          <span className="mt-0.5 block break-keep text-xs leading-5 text-slate-600">{description}</span>
          {status && <span className="mt-1 inline-block rounded-full bg-[var(--tw-dashboard-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--tw-dashboard-accent)]">{status}</span>}
        </span>
        <FiChevronDown className="text-slate-600" size={20} aria-hidden="true" />
      </summary>
      <div className={styles.cardBody + " border-t border-solid border-slate-200 p-4 sm:p-5"}>{children}</div>
    </details>
  );
}

export function ExperienceEditors() {
  const { app } = useContext(Context);
  return app ? <MemberEditors key={app.id} app={app} /> : null;
}

function MemberEditors({ app }) {
  const storySave = useSave(app);
  return (
    <div className="space-y-3">
      <ExperienceCard id="tw-story-editor" title="나의 매력 스토리와 이상형"
        description="나를 소개하고, 만나고 싶은 사람을 알려주세요." icon={FiStar} status={STATUS[app.storyReview?.status]}>
        <StoryEditor key={app.communityProfile?.revision || ""} app={app} save={storySave} />
      </ExperienceCard>
      <ExperienceCard id="tw-course-editor" title="나만의 데이트 코스"
        description={courseGuide} icon={FiMapPin} status={STATUS[app.dateCourse?.status]}>
        <MemberCourseEditor key={app.id} app={app} />
      </ExperienceCard>
    </div>
  );
}

const BADGE_ICONS = {
  basic: FiShield,
  marriage: FiHeart,
  education: FiBookOpen,
  manners: FiStar,
  profession: FiBriefcase,
  creator: FiGlobe,
};

function TrustBadge({ type, name, app }) {
  const record = app.trustPass?.[type] || {};
  const isBasic = type === "basic";
  const isTest = policy.isTestMember(app);
  const status = isBasic
    ? policy.basicBadge(app) ? "approved" : "unverified"
    : record.status === "approved" && record.expiresAt && Date.parse(record.expiresAt) <= Date.now()
      ? "expired" : record.status;
  const verified = status === "approved";
  const statusLabel = status === "expired" ? "갱신 필요"
    : isBasic && isTest ? "테스트 계정"
      : STATUS[status] || "미인증";
  const Icon = BADGE_ICONS[type] || FiAward;

  return (
    <details>
      <summary className={ui.menuRow + " " + styles.cardHeading + " !min-h-[56px] !px-1 !py-2"}>
        <span className={ui.badgeIcon} data-verified={verified}>
          <Icon size={18} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 break-keep text-sm font-semibold">{name}</span>
        <span className={"shrink-0 text-xs font-semibold " + (verified ? "text-[var(--tw-dashboard-accent)]" : "text-[var(--tw-dashboard-muted)]")}>{statusLabel}</span>
        <FiChevronDown size={16} aria-hidden="true" className="text-[var(--tw-dashboard-muted)]" />
      </summary>
      <div className={styles.cardBody + " px-1 pb-3"}>
        {policy.PROOFS[type] ? <ProofForm type={type} app={app} /> : (
          <p className={help}>
            {isBasic
              ? isTest ? "테스트 계정에는 상대에게 공개되는 기본 배지를 표시하지 않아요."
                : "본인확인과 직업 서류 심사가 완료되면 표시돼요."
              : "서로 다른 5명 이상과 실제 만난 뒤 유효한 매너 평가 평균 4.5점 이상이면 표시돼요."}
          </p>
        )}
      </div>
    </details>
  );
}

export function TrustPass() {
  const { app } = useContext(Context);
  if (!app) return null;

  return (
    <div className="space-y-3">
      <section className={ui.panel}>
        <h2 className={ui.heading}>기본 확인</h2>
        <div className="mt-2"><TrustBadge key={app.id} type="basic" name={policy.BADGES.basic} app={app} /></div>
      </section>
      <section className={ui.panel}>
        <h2 className={ui.heading}>선택 인증과 배지</h2>
        <p className={ui.copy + " mt-1.5"}>아래 항목은 매칭 필수 조건이 아니며, 상대가 더 안심할 수 있도록 돕는 선택 항목이에요.</p>
        <div className={ui.menuGroup + " mt-3"}>
          {Object.entries(policy.BADGES).filter(([type]) => type !== "basic").map(([type, name]) => (
            <TrustBadge key={app.id + type} type={type} name={name} app={app} />
          ))}
        </div>
      </section>
    </div>
  );
}

export function PartnerExperience({ candidate }) {
  const { app, matchId } = useContext(Context),
    [displayed, setDisplayed] = useState(null);
  const extra = displayed?.candidateId === candidate?.id && displayed?.matchId === matchId && displayed?.viewerId === app?.id
    ? displayed?.value
    : null;
  useEffect(() => {
    let live = true;
    setDisplayed(null);
    if (!app?.id || !matchId || !candidate?.id) return;
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      loadFeedbackPartnerProfile({
        viewerApplicationId: app.id,
        matchId,
        viewerApplication: app,
      })
        .then((res) => {
          if (live && res?.id === candidate.id)
            setDisplayed({ candidateId: candidate.id, matchId, viewerId: app.id, value: res.publicExperience || null });
        })
        .catch(() => {
          if (live) setDisplayed(null);
        });
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [app?.id, matchId, candidate?.id]);
  if (!extra?.badges?.length && !extra?.types?.length) return null;
  return (
    <div className="my-4 space-y-3">
      {extra.badges?.map((b) => (
        <span
          key={b.key}
          className="mr-1 inline-block rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-800"
        >
          ✓ {b.label}
          {b.asOf ? " · " + b.asOf + " 기준" : ""}
        </span>
      ))}
      {extra.types?.map((t) => (
        <div key={t} className={styles.card + " p-3.5"}>
          <strong className="text-sm text-[#275db0]">{t}</strong>
          {extra.stories?.[t] && (
            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{extra.stories[t]}</p>
          )}
        </div>
      ))}
    </div>
  );
}
