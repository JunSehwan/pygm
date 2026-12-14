import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/router";
import { httpsCallable, getFunctions } from "firebase/functions";
import { auth } from "firebaseConfig";
import { trackTwoWeeksEvent } from "lib/gtag";
import { FiArrowRight, FiCheck } from "react-icons/fi";
import { WICKY_IMAGE } from "./visualBrand";
import { EDITORIAL_THEME } from "./editorialTheme";
import policy from "../../functions/shared/twoWeeksExperience";
const KEY = "tw-exit-survey-v1",
  windowMs = 30 * 86400000;
let memory;
function surveyId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
function history() {
  let data = memory;
  try {
    data = JSON.parse(localStorage.getItem(KEY)) || data;
  } catch {}
  return {
    visitor: data?.visitor || surveyId(),
    dates: (Array.isArray(data?.dates) ? data.dates : []).filter(
      (t) => t > Date.now() - windowMs,
    ),
  };
}
export function requestSurveyExit(action) {
  const event = new CustomEvent("tw-survey-exit", {
    cancelable: true,
    detail: action,
  });
  if (window.dispatchEvent(event)) action();
}
export default function ExitSurvey({ surface, stage = surface, test = false }) {
  const router = useRouter(),
    pending = useRef(null),
    timer = useRef(),
    seq = useRef(0);
  const dialogRef = useRef(null);
  const titleId = useId();
  const [state, setState] = useState("");
  const [selected, setSelected] = useState("");
  const [otherOpen, setOtherOpen] = useState(false);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const open = Boolean(state);
  const saving = state === "saving";
  function leave() {
    const action = pending.current?.action;
    pending.current = null;
    seq.current++;
    clearTimeout(timer.current);
    setState("");
    setSelected("");
    setOtherOpen(false);
    setNote("");
    setMessage("");
    action?.();
  }
  useEffect(() => {
    function intercept(action) {
      if (pending.current) return true;
      const h = history();
      if (h.dates.length >= 2) return false;
      const record = { visitor: h.visitor, dates: [...h.dates, Date.now()] };
      memory = record;
      try {
        localStorage.setItem(KEY, JSON.stringify(record));
      } catch {}
      pending.current = {
        action,
        visitor: h.visitor,
        eventId: surveyId(),
        stage,
      };
      setState("ask");
      return true;
    }
    function onExit(e) {
      if (typeof e.detail === "function" && intercept(e.detail))
        e.preventDefault();
    }
    function onClick(e) {
      const link = e.target.closest?.("a[href]");
      if (
        !link ||
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        link.target === "_blank" ||
        link.hasAttribute("download")
      )
        return;
      const url = new URL(link.href, location.href);
      if (
        url.origin !== location.origin ||
        url.pathname === location.pathname ||
        /\/2weeks\/(register|proposal)(\/|$)|\/about\//.test(url.pathname)
      )
        return;
      if (intercept(() => router.push(url.pathname + url.search + url.hash))) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    const onHide = () =>
      trackTwoWeeksEvent("twoweeks_page_exit", { surface, stage });
    window.addEventListener("tw-survey-exit", onExit);
    document.addEventListener("click", onClick, true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("tw-survey-exit", onExit);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("pagehide", onHide);
    };
  }, [surface, stage, router]);
  useEffect(
    () => () => {
      seq.current++;
      clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);

  async function choose(reason) {
    if (!pending.current || pending.current.saving) return;
    const p = pending.current,
      id = ++seq.current;
    p.saving = true;
    setSelected(reason);
    setState("saving");
    setMessage("");
    try {
      const { data } = await httpsCallable(
        getFunctions(auth.app, "asia-northeast3"),
        "recordTwoWeeksExitSurvey",
        { timeout: 8500 },
      )({
        surface,
        stage: p.stage,
        reason,
        visitor: p.visitor,
        eventId: p.eventId,
        device: matchMedia("(max-width:767px)").matches ? "mobile" : "desktop",
        test,
        comment: reason === policy.EXIT_OTHER_REASON ? note.trim() : "",
      });
      if (id !== seq.current) return;
      if (data?.limited === true) {
        leave();
        return;
      }
      if (data?.saved !== true)
        throw new Error("Exit survey response was not saved.");
      setState("thanks");
      timer.current = setTimeout(leave, 850);
    } catch {
      if (id === seq.current) {
        p.saving = false;
        setMessage("저장하지 못했어요. 다시 선택하거나 바로 나가실 수 있어요.");
        setState("ask");
      }
    }
  }
  if (!open) return null;

  const title =
    state === "thanks"
      ? "알려주셔서 감사해요"
      : surface === "register"
        ? "가입을 멈춘 이유가 있나요?"
        : "가입을 미룬 이유가 있나요?";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      style={EDITORIAL_THEME}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      className="exit-survey fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none overflow-auto overscroll-contain rounded-t-3xl border-0 bg-white px-5 pt-5 text-[var(--tw-ink)] shadow-2xl sm:inset-0 sm:m-auto sm:w-[calc(100%-2rem)] sm:max-w-[28rem] sm:rounded-2xl sm:px-6 sm:pt-6"
    >
      {state === "thanks" ? (
        <div role="status" className="py-6 text-center">
          <Image
            src={WICKY_IMAGE}
            width={50}
            height={50}
            unoptimized
            alt=""
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
            className="exit-survey-thanks mx-auto mb-3 h-[50px] w-[50px] object-contain"
          />
          <h2 id={titleId} className="text-lg font-bold">
            {title}
          </h2>
        </div>
      ) : (
        <>
          <h2 id={titleId} className="text-xl font-bold tracking-tight">
            {title}
          </h2>
          <div className="mb-3 mt-1 min-h-5 text-sm leading-5">
            {saving ? (
              <p role="status" className="font-medium text-[var(--tw-accent)]">
                의견을 저장하고 있어요
              </p>
            ) : message ? (
              <p role="alert" className="text-[var(--tw-accent)]">
                {message}
              </p>
            ) : (
              <p className="text-[var(--tw-muted)]">
                가장 가까운 이유 하나만 골라주세요.
              </p>
            )}
          </div>
          {saving && (
            <div
              role="progressbar"
              aria-label="의견 저장 중"
              className="mb-3 h-1 overflow-hidden rounded-full bg-[var(--tw-accent-soft)]"
            >
              <div
                aria-hidden="true"
                className="exit-survey-progress h-full w-1/3 rounded-full bg-[var(--tw-accent)]"
              />
            </div>
          )}
          <div aria-busy={saving} className="space-y-1.5">
            {policy.EXIT_REASONS[surface].map((reason) => (
              <button
                type="button"
                disabled={saving}
                key={reason}
                onClick={() => choose(reason)}
                className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-solid px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--tw-accent)] ${
                  saving && selected === reason
                    ? "border-[var(--tw-accent)] bg-[var(--tw-accent-soft)] text-[var(--tw-accent)]"
                    : "border-[var(--tw-line)] hover:enabled:bg-[var(--tw-soft)] disabled:opacity-60"
                }`}
              >
                {reason}
                {saving && selected === reason ? (
                  <FiCheck aria-hidden="true" className="shrink-0" />
                ) : (
                  <FiArrowRight
                    aria-hidden="true"
                    className="shrink-0 text-[var(--tw-muted)]"
                  />
                )}
              </button>
            ))}
          </div>
          {otherOpen ? (
            <form
              className="mt-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (note.trim()) choose(policy.EXIT_OTHER_REASON);
              }}
            >
              <label className="block text-sm font-medium">
                다른 이유
                <textarea
                  maxLength={300}
                  rows={2}
                  disabled={saving}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="개인정보는 빼고 적어주세요."
                  className="mt-1 exit-survey-note box-border block min-h-11 w-full rounded-lg border border-solid border-[var(--tw-line)] p-2.5 text-base"
                />
              </label>
              <button
                type="submit"
                disabled={saving || !note.trim()}
                className="mt-2 min-h-10 w-full rounded-lg bg-[var(--tw-accent)] px-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                의견 남기고 나가기
              </button>
            </form>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 border-t border-solid border-[var(--tw-line)] pt-1.5">
            {otherOpen ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => setOtherOpen(false)}
                className="min-h-11 text-sm text-[var(--tw-muted)]"
              >
                직접 입력 닫기
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => setOtherOpen(true)}
                className="min-h-11 text-sm text-[var(--tw-muted)] underline underline-offset-4"
              >
                다른 이유 적기
              </button>
            )}
            <button
              type="button"
              onClick={leave}
              className="ml-auto min-h-11 text-sm font-semibold"
            >
              바로 나가기
            </button>
          </div>
        </>
      )}
      <style jsx>{`
        .exit-survey {
          max-height: calc(100dvh - 0.75rem);
          padding-bottom: calc(0.75rem + env(safe-area-inset-bottom));
        }
        .exit-survey-note:focus {
          border: 1px solid var(--tw-accent);
          outline: 2px solid var(--tw-accent);
          outline-offset: 2px;
          font-size: 1rem;
        }
        .exit-survey::backdrop {
          background: rgba(25, 25, 25, 0.5);
        }
        .exit-survey-progress {
          animation: exit-survey-saving 1s ease-in-out infinite alternate;
        }
        @media (prefers-reduced-motion: no-preference) {
          .exit-survey[open] {
            animation: exit-survey-open 200ms ease-out;
          }
          .exit-survey-thanks {
            animation: exit-survey-bow 0.6s ease-in-out;
          }
        }
        @keyframes exit-survey-open {
          from { opacity: 0.65; transform: translateY(5px); }
          to { opacity: 1; transform: none; }
        }
        @keyframes exit-survey-bow {
          50% {
            transform: translateY(4px) rotate(10deg);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .exit-survey-progress {
            animation: none;
            transform: translateX(100%);
          }
        }
        @keyframes exit-survey-saving {
          to {
            transform: translateX(200%);
          }
        }
      `}</style>
    </dialog>
  );
}
