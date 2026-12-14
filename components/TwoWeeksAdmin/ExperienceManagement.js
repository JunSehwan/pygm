import { useEffect, useRef, useState } from "react";
import { getFunctions, httpsCallable } from "firebase/functions";
import { doc, getDoc } from "firebase/firestore";
import { db } from "firebaseConfig";
import experienceStyles from "../TwoWeeksShared/Experience.module.css";
import p from "../../functions/shared/twoWeeksExperience";
const control =
  experienceStyles.control + " min-h-10 min-w-0 max-w-full px-3 disabled:opacity-50";
const panel = experienceStyles.card + " min-w-0 space-y-3 p-4";
const status = {
  approved: "승인",
  pending: "심사 대기",
  supplement: "보완 요청",
  revoked: "철회",
  rejected: "반려",
  cancelled: "취소",
  disabled: "비활성",
  held: "보류",
};
function callable(name) {
  return httpsCallable(getFunctions(undefined, "asia-northeast3"), name, {
    timeout: 95000,
  });
}
const dateKST = (d = new Date()) =>
  new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 10);
export function ExitAnalysis() {
  const [from, setFrom] = useState(
      dateKST(new Date(Date.now() - 29 * 86400000)),
    ),
    [to, setTo] = useState(dateKST()),
    [test, setTest] = useState(false),
    [end, setEnd] = useState(p.DEFAULT_END_DATE),
    [data, setData] = useState(null),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  const view = async (action) => {
    setBusy(true);
    setMsg("");
    try {
      const r = await callable("manageTwoWeeksExitSurvey")({
        from,
        to,
        includeTest: test,
        action,
        endDate: end,
      });
      if (action === "deadline") setMsg("종료일을 저장했어요.");
      else setData(r.data);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    let here = true;
    getDoc(doc(db, "twoweeksPublicConfig", "recruitment"))
      .then((s) => {
        if (here && p.validDate(s.data()?.endDate)) setEnd(s.data().endDate);
      })
      .catch(() => {});
    view("list");
    return () => {
      here = false;
    };
  }, []);
  return (
    <div className={panel}>
      <h2 className="font-bold">가입 이탈 분석</h2>
      <p className="text-sm">
        직접 응답한 건수입니다. 무응답 이탈은 포함하지 않습니다.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label>
          시작{" "}
          <input
            className={control}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          종료{" "}
          <input
            className={control}
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={test}
            onChange={(e) => setTest(e.target.checked)}
          />{" "}
          테스트 포함
        </label>
        <button
          disabled={busy}
          className={control}
          onClick={() => view("list")}
        >
          기간 조회
        </button>
      </div>
      {data && (
        <>
          <p>
            재방문 응답 {data.repeats}건 · 기간 내 테스트 응답 {data.tests}건
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {["landing", "register"].map((s) => {
              const rows = Object.entries(data.groups)
                  .map(([k, n]) => [...JSON.parse(k), n])
                  .filter((x) => x[0] === s),
                total = data.totals[s];
              const sum = (i) =>
                rows.reduce(
                  (acc, r) => ({ ...acc, [r[i]]: (acc[r[i]] || 0) + r[4] }),
                  {},
                );
              return (
                <section className={panel} key={s}>
                  <h3>
                    {s === "landing" ? "랜딩" : "회원가입"} · {total}건
                  </h3>
                  {Object.entries(sum(1))
                    .sort((a, b) => b[1] - a[1])
                    .map(([r, n]) => (
                      <div key={r} className="text-sm">
                        {r} · {n}건 ({Math.round((n / total) * 100)}%)
                        <progress
                          className="block w-full"
                          value={n}
                          max={total}
                        />
                      </div>
                    ))}
                  <small>
                    단계{" "}
                    {Object.entries(sum(2))
                      .map(([k, n]) => k + " " + n + "건")
                      .join(" / ") || "—"}
                    <br />
                    기기{" "}
                    {Object.entries(sum(3))
                      .map(
                        ([k, n]) =>
                          (k === "mobile" ? "모바일" : "PC") + " " + n + "건",
                      )
                      .join(" / ") || "—"}
                  </small>
                </section>
              );
            })}
          </div>
          <details>
            <summary>최근 주관식 의견 (최대 100개)</summary>
            {data.comments.map((c, i) => (
              <p className="my-1 break-words text-sm" key={i}>
                {c.surface === "landing" ? "랜딩" : "가입"} ·{" "}
                {dateKST(new Date(c.at))} · {c.comment}
              </p>
            ))}
          </details>
        </>
      )}
      <hr />
      <label>
        랜딩 이벤트 종료일 (한국시간){" "}
        <input
          className={control}
          type="date"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </label>{" "}
      <button
        disabled={busy}
        className={control}
        onClick={() => view("deadline")}
      >
        종료일 저장
      </button>
      <p role="status">{busy ? "처리 중…" : msg}</p>
    </div>
  );
}
export function MemberExperienceReview({ app, matches = [] }) {
  const [reason, setReason] = useState(""),
    [expires, setExpires] = useState(""),
    [asOf, setAsOf] = useState(""),
    [checked, setChecked] = useState({}),
    [read, setRead] = useState({}),
    [matchId, setMatchId] = useState(""),
    [rating, setRating] = useState(""),
    [history, setHistory] = useState(null);
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    lock = useRef(false);
  const invoke = async (action, extra = {}) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMsg("");
    try {
      const { data } = await callable("manageTwoWeeksMemberExperience")({
        applicationId: app.id,
        action,
        reason,
        ...extra,
      });
      if (action === "history") setHistory(data.items);
      else if (action === "readProof") {
        const raw = atob(data.base64),
          bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0)),
          url = URL.createObjectURL(new Blob([bytes], { type: data.type }));
        const link = document.createElement("a");
        link.href = url;
        link.download =
          "인증자료." +
          ({
            "application/pdf": "pdf",
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp",
          }[data.type] || "bin");
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        setRead((v) => ({ ...v, [extra.type]: extra.revision }));
        setMsg("파일을 내려받았습니다. 검토 후 로컬 사본을 삭제해주세요.");
      } else setMsg("처리했습니다.");
    } catch (e) {
      setMsg(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const selections = (action, obj) =>
    ["approved", "rejected", "disabled"].map((s) => (
      <button
        key={s}
        className={control}
        disabled={busy || (s !== "approved" && !reason)}
        onClick={() => invoke(action, { status: s, revision: obj.revision })}
      >
        {status[s]}
      </button>
    ));
  const c = app.dateCourse,
    profile = p.storyProfile(app.communityProfile || {});
  return (
    <section className={panel}>
      <h3 className="font-bold">스토리 · 코스 · 신뢰패스 심사</h3>
      <label className="block">
        조치 사유{" "}
        <input
          className={control}
          value={reason}
          maxLength={240}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <p>
        이상형 우선순위 {profile.priorities.join(" → ") || "미입력"} · 필수{" "}
        {profile.required.join(", ") || "없음"} · 인상{" "}
        {profile.impressions.join(", ") || "미입력"}
      </p>
      <div>
        {profile.types.map((t) => (
          <p key={t}>
            {t} · {profile.stories[t] || "설명 미작성"}
          </p>
        ))}
        {Object.keys(profile.stories).length > 0 && (
          <div>
            스토리 {status[app.storyReview?.status] || "미심사"}{" "}
            {selections("reviewStory", app.communityProfile)}
          </div>
        )}
      </div>
      {c && (
        <div>
          <p>
            코스 · {c.name} · {c.type} · {status[c.status]}
          </p>
          <p>
            만날 위치 · {c.venue}
          </p>
          <p>{c.address}</p>
          <p className="whitespace-pre-line break-words">{c.description}</p>
          {c.address && <a href={p.courseMapUrl(c.address)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex text-sm font-semibold text-blue-800 underline underline-offset-2">네이버지도 보기</a>}
          <p className="text-xs text-slate-600">첫 만남에 어울리는 공개 장소인지, 만날 위치와 개인정보 노출 여부를 확인하세요.</p>
          <div>{selections("reviewCourse", c)}</div>
        </div>
      )}
      {Object.entries(app.trustPass || {})
        .filter(([t]) => p.PROOFS[t])
        .map(([t, v]) => (
          <div key={t} className="space-y-2 border-t border-solid border-slate-200 pt-2">
            <h4>
              {p.BADGES[t]} · {status[v.status] || v.status}
            </h4>
            <p>{p.PROOFS[t]}</p>
            {v.status === "pending" && (
              <>
                <button
                  disabled={busy}
                  className={control}
                  onClick={() =>
                    invoke("readProof", { type: t, revision: v.revision })
                  }
                >
                  제출 파일 열람
                </button>
                {t === "marriage" && (
                  <label>
                    {" "}
                    서류 발급일{" "}
                    <input
                      type="date"
                      value={asOf}
                      onChange={(e) => setAsOf(e.target.value)}
                    />
                  </label>
                )}
                <label>
                  {" "}
                  유효 종료일 (선택){" "}
                  <input
                    type="date"
                    value={expires}
                    onChange={(e) => setExpires(e.target.value)}
                  />
                </label>
                <label className="block">
                  <input
                    type="checkbox"
                    checked={checked[t] === v.revision}
                    onChange={(e) =>
                      setChecked((s) => ({
                        ...s,
                        [t]: e.target.checked ? v.revision : "",
                      }))
                    }
                  />{" "}
                  서류와 신청인 일치, 항목별 기준·유효 상태 확인
                </label>
              </>
            )}
            {(v.status === "pending"
              ? ["approved", "supplement", "rejected"]
              : v.status === "approved"
                ? ["revoked"]
                : []
            ).map((s) => (
              <button
                className={control}
                key={s}
                disabled={
                  busy ||
                  (s === "approved"
                    ? checked[t] !== v.revision || read[t] !== v.revision
                    : !reason)
                }
                onClick={() =>
                  invoke("reviewProof", {
                    type: t,
                    status: s,
                    revision: v.revision,
                    checked: checked[t] === v.revision,
                    asOf,
                    expiresAt: expires,
                  })
                }
              >
                {status[s]}
              </button>
            ))}
          </div>
        ))}
      {matches.some(
        (m) =>
          [m.maleApplicationId, m.femaleApplicationId].includes(app.id) &&
          m.schedule?.placeChoices?.some((c) => c.kind === "course"),
      ) && (
        <details>
          <summary>데이트코스 제안·확정 이력</summary>
          {matches
            .filter(
              (m) =>
                [m.maleApplicationId, m.femaleApplicationId].includes(app.id) &&
                m.schedule?.placeChoices?.some((c) => c.kind === "course"),
            )
            .map((m) => (
              <div key={m.id} className="mt-2 border-t border-solid border-slate-200 p-2">
                <p>
                  {m.createdAtClient?.slice(0, 10)} · {m.id}
                </p>
                {m.schedule.placeChoices
                  .filter((c) => c.kind === "course")
                  .map((c) => (
                    <p key={c.id}>
                      {c.ownerId === app.id ? "본인" : "상대"} 제안 ·{" "}
                      {c.cafeName} ·{" "}
                      {m.finalMeeting?.finalPlaceChoice?.id === c.id
                        ? "확정"
                        : m.finalMeeting
                          ? "다른 장소 확정"
                          : "후보로 제안"}
                    </p>
                  ))}
              </div>
            ))}
        </details>
      )}
      <details>
        <summary>매너 배지 및 평가 정정</summary>
        <p>
          유효 평가 {app.trustPass?.manners?.count || 0}건 ·{" "}
          {status[app.trustPass?.manners?.status] || "미인증"}
        </p>
        {[
          ["hold", "보류"],
          ["revoke", "철회"],
          ["release", "해제·재계산"],
        ].map(([d, label]) => (
          <button
            className={control}
            disabled={busy || !reason}
            key={d}
            onClick={() => invoke("mannerHold", { decision: d })}
          >
            {label}
          </button>
        ))}
        <p>
          <input
            aria-label="정정할 매칭 ID"
            className={control}
            placeholder="매칭 ID"
            value={matchId}
            onChange={(e) => setMatchId(e.target.value)}
          />
          <select
            className={control}
            value={rating}
            onChange={(e) => setRating(e.target.value)}
          >
            <option value="">평가 취소</option>
            {[1, 2, 3, 4, 5].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button
            className={control}
            disabled={busy || !reason || !matchId}
            onClick={() =>
              invoke("correctRating", {
                matchId,
                score: rating ? Number(rating) : null,
              })
            }
          >
            기존 평가 정정
          </button>
        </p>
      </details>
      <button
        disabled={busy}
        className={control}
        onClick={() => invoke("history")}
      >
        심사·열람 이력
      </button>
      {history?.map((h, i) => (
        <p className="break-all text-xs" key={i}>
          {h.at} · {h.action} · {h.status || ""} · {h.reason || ""} · {h.uid}
        </p>
      ))}
      <p role="status">{busy ? "처리 중…" : msg}</p>
    </section>
  );
}
export function ExperienceQueue({ applications, matches }) {
  const [id, setId] = useState(""),
    [pending, setPending] = useState(true);
  const rows = applications.filter((a) => {
    const s = [
      a.storyReview?.status,
      a.dateCourse?.status,
      ...Object.values(a.trustPass || {}).map((v) => v.status),
    ];
    return pending ? s.includes("pending") : s.some(Boolean);
  });
  const selected = applications.find((a) => a.id === id);
  return (
    <div className={panel}>
      <h2 className="font-bold">프로필·인증 심사</h2>
      <label>
        <input
          type="checkbox"
          checked={pending}
          onChange={(e) => setPending(e.target.checked)}
        />{" "}
        심사 대기만
      </label>
      <ul>
        {rows.map((a) => (
          <li key={a.id}>
            <button className={control} onClick={() => setId(a.id)}>
              {a.basic?.nickname || a.basic?.name} ·{" "}
              {[
                a.dateCourse?.status === "pending" && "코스",
                a.storyReview?.status === "pending" && "스토리",
                ...Object.entries(a.trustPass || {})
                  .filter(([, v]) => v.status === "pending")
                  .map(([k]) => p.BADGES[k]),
              ]
                .filter(Boolean)
                .join(" · ") || "이력 보기"}
            </button>
          </li>
        ))}
      </ul>
      {!rows.length && <p>해당 요청이 없습니다.</p>}
      {selected && (
        <MemberExperienceReview key={id} app={selected} matches={matches} />
      )}
    </div>
  );
}
