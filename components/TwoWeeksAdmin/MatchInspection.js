import { useEffect, useRef, useState } from "react";
import { getFunctions, httpsCallable } from "firebase/functions";
import experience from "../../functions/shared/twoWeeksExperience";
import { formatAgeBirth, getMatchingAvailabilityBlockReason } from "./utils";
import { MATCHING_OPTION_LABELS } from "../TwoWeeksShared/matchingCompatibility";
const action =
  "min-h-10 rounded border border-slate-300 bg-white px-3 py-1 text-sm font-bold";
export function Dialog({ title, children, onClose, busy = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal?.();
    return () => d?.close?.();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto max-h-[92dvh] w-[min(94vw,54rem)] overflow-auto rounded-2xl bg-white p-4 text-slate-900 shadow-xl backdrop:bg-black/50"
    >
      <header className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{title}</h2>
        <button disabled={busy} onClick={onClose} className={action}>
          닫기
        </button>
      </header>
      {children}
    </dialog>
  );
}
function Member({ app, history }) {
  const b = app.basic || {},
    i = app.identity || {},
    p = app.matchingPreferences || {},
    extra = app.communityProfile || {},
    range = p.preferredAgeRange;
  const label = (key) => MATCHING_OPTION_LABELS[key]?.[p[key]] || p[key];
  const rows = [
    ["닉네임", b.nickname],
    [
      "나이 · 키",
      [formatAgeBirth(app), b.height && b.height + "cm"]
        .filter(Boolean)
        .join(" · "),
    ],
    ["활동지역", b.activityAreas?.join(" · ")],
    [
      "직업 · 학력",
      [i.jobCategory, i.educationLevel].filter(Boolean).join(" · "),
    ],
    ["회사 (운영자)", i.organizationName],
    [
      "흡연 / 상대 허용",
      [label("smoking"), label("smokingPreference")]
        .filter(Boolean)
        .join(" / "),
    ],
    [
      "결혼 · 자녀",
      [label("marriagePlan"), label("childrenPlan")]
        .filter(Boolean)
        .join(" · "),
    ],
    ["희망 연령", range && range.min + "~" + range.max + "세"],
    ["회원 지정 필수조건", extra.required?.join(", ")],
    ["이상형 우선순위", extra.priorities?.join(" → ")],
    [
      "선호 인상 · 성격",
      [...(extra.impressions || []), ...(p.preferredStyles || [])].join(", "),
    ],
    ["취미", (app.profileTraits?.interests || []).join(", ")],
    ["대화 스타일·추가 선호", p.additionalPreference],
    ["매력 유형", (extra.types || []).join(", ")],
    ["매력 스토리", Object.values(extra.stories || {}).join(" / ")],
    ["데이트코스", app.dateCourse?.name],
    [
      "상태",
      [
        app.reviewStatus === "approved" ? "승인" : app.reviewStatus,
        getMatchingAvailabilityBlockReason(app) || "매칭 가능",
        experience.isTestMember(app) ? "테스트 계정" : "",
      ]
        .filter(Boolean)
        .join(" · "),
    ],
  ];
  const previous = history.filter(
    (r) => r.maleApplicationId === app.id || r.femaleApplicationId === app.id,
  );
  return (
    <article className="min-w-0 rounded-xl border border-solid border-slate-200 p-3">
      <h3 className="font-bold">
        {b.name || b.nickname} · {b.nickname || "닉네임 미입력"}
      </h3>
      <dl>
        {rows.map(([key, val]) => (
          <div key={key} className="border-b border-solid border-slate-200 py-1">
            <dt className="text-xs text-slate-500">{key}</dt>
            <dd className="break-words text-sm">{val || "미입력"}</dd>
          </div>
        ))}
      </dl>
      <details className="mt-2">
        <summary>이전 제안 {previous.length}건</summary>
        {previous.map((r) => (
          <p className="text-sm" key={r.id}>
            {r.date?.slice(0, 10)} · {r.status} ·{" "}
            {r.maleApplicationId === app.id ? r.maleResponse : r.femaleResponse}{" "}
            {r.reasons
              ?.filter((x) => x.applicationId === app.id)
              .map((x) => x.label + " " + (x.detail || ""))
              .join(", ")}
          </p>
        ))}
      </details>
    </article>
  );
}
export function MatchInspection({ review, history, onClose, onConfirm }) {
  const [busy, setBusy] = useState(false),
    lock = useRef(false);
  const confirm = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={
        review.mode === "detail"
          ? "후보 상세"
          : review.mode === "compare"
            ? "남녀 프로필 비교"
            : "제안 대상 최종 확인"
      }
      onClose={onClose}
      busy={busy}
    >
      {review.pairs.map(({ male, female, score }, index) => (
        <div key={index} className="mb-4">
          <div className="grid grid-cols-1 gap-2 min-[520px]:grid-cols-2">
            {[male, female].filter(Boolean).map((a) => (
              <Member key={a.id} app={a} history={history} />
            ))}
          </div>
          {male &&
            female &&
            history.some(
              (r) =>
                r.maleApplicationId === male.id &&
                r.femaleApplicationId === female.id,
            ) && (
              <p className="bg-amber-50 p-2">
                두 회원 사이에 이전 제안 이력이 있습니다.
              </p>
            )}
          {score?.blockers?.map((b) => (
            <p className="bg-amber-50 p-2 font-bold" key={b.code}>
              {b.label}
            </p>
          ))}
        </div>
      ))}
      {["manual", "automatic"].includes(review.mode) && (
        <div className="sticky bottom-0 bg-white py-2">
          <p className="mb-2 text-sm">
            제안을 저장하면 양쪽에 안내 문자가 발송됩니다.
            {review.pairs.some(
              (p) => p.score?.sameCompany?.requiresConfirmation,
            )
              ? " 서로 다른 회사인지 확인한 후 진행해주세요."
              : ""}
          </p>
          <button disabled={busy} className={action} onClick={confirm}>
            {busy
              ? "제안 처리 중…"
              : review.pairs.length + "쌍 확인 · 제안 저장 및 문자 발송"}
          </button>
        </div>
      )}
    </Dialog>
  );
}
export function RecallList({ matches }) {
  const [item, setItem] = useState(null),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false),
    [checked, setChecked] = useState(false);
  const run = async (m, actionName) => {
    setBusy(true);
    try {
      const call = httpsCallable(
        getFunctions(undefined, "asia-northeast3"),
        "controlTwoWeeksProposalDispatch",
      );
      const { data } = await call({ matchId: m.id, action: actionName });
      setChecked(!data.reason && !data.recalled);
      setResult(
        data.recalled
          ? "회수했습니다. 두 회원의 진행 상태를 복원했어요."
          : data.reason ||
              "두 회원 모두 응답 전이며 문자 발송 전 또는 미발송으로 확인됐어요.",
      );
    } catch (e) {
      setChecked(false);
      setResult(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="rounded-xl border border-solid border-slate-200 bg-white p-3">
      <summary>진행 중인 제안 회수 검토</summary>
      {matches
        .filter((m) =>
          ["proposed", "mutualAccepted", "confirmed"].includes(m.status),
        )
        .map((m) => (
          <p key={m.id} className="mt-1 text-sm">
            {m.maleName} · {m.femaleName}{" "}
            <button
              className={action}
              disabled={busy}
              onClick={() => {
                setItem(m);
                setResult("");
                setChecked(false);
                run(m, "review");
              }}
            >
              회수 검토
            </button>
          </p>
        ))}
      {item && (
        <Dialog
          title="제안을 회수할까요?"
          onClose={() => setItem(null)}
          busy={busy}
        >
          <p>
            {item.maleName} · {item.femaleName}
          </p>
          <p role="status" className="my-3">
            {busy ? "상태 확인 중…" : result}
          </p>
          {checked && (
            <button
              disabled={busy}
              className={action}
              onClick={() => run(item, "recall")}
            >
              확인 후 회수
            </button>
          )}
        </Dialog>
      )}
    </details>
  );
}
