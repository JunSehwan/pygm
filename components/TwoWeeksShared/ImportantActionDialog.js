import { useEffect, useId, useRef } from "react";
import { FiAlertCircle, FiCheckCircle, FiX } from "react-icons/fi";

/** Confirmation for actions that write a permanent choice or trigger a notification. */
export default function ImportantActionDialog({
  open = false,
  title = "",
  description = "",
  sections = [],
  notice = "",
  confirmLabel = "확인하고 진행",
  cancelLabel = "다시 확인",
  danger = false,
  busy = false,
  onClose,
  onConfirm,
}) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const busyRef = useRef(busy);
  const closeRef = useRef(onClose);
  busyRef.current = busy;
  closeRef.current = onClose;

  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    cancelRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        if (!busyRef.current) {
          event.preventDefault();
          closeRef.current?.();
        }
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusables = Array.from(dialogRef.current.querySelectorAll("button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])"));
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#14263c]/55 px-4 py-5 backdrop-blur-[2px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="max-h-[calc(100svh-40px)] w-full max-w-[460px] overflow-y-auto rounded-2xl border border-solid border-[#e2e8f0] bg-white p-5 shadow-[0_24px_70px_rgba(10,29,53,.24)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {danger ? <FiAlertCircle className="h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" /> : <FiCheckCircle className="h-5 w-5 shrink-0 text-[#2868b8]" aria-hidden="true" />}
            <h2 id={titleId} className="break-keep text-[19px] font-extrabold tracking-[-0.035em] text-[#182f4c]">{title}</h2>
          </div>
          <button ref={cancelRef} type="button" onClick={onClose} disabled={busy} aria-label="확인창 닫기" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#687b90] hover:bg-[#f3f6fa] disabled:opacity-40"><FiX aria-hidden="true" size={18}/></button>
        </div>
        {description ? <p id={descriptionId} className="mt-3 break-keep text-[13px] font-medium leading-6 text-[#526780]">{description}</p> : <p id={descriptionId} className="sr-only">선택 내용을 확인해 주세요.</p>}
        {sections.length ? (
          <div className="mt-4 space-y-3 rounded-xl border border-solid border-[#e1e8f1] bg-[#f7f9fc] p-4">
            {sections.map((section, index) => (
              <div key={`${section.label || 'section'}-${index}`}>
                <div className="text-[12px] font-bold text-[#527096]">{section.label}</div>
                <div className="mt-1.5 space-y-1.5">
                  {(Array.isArray(section.items) ? section.items : [section.value]).filter(Boolean).map((item, itemIndex) => (
                    <div key={itemIndex} className="break-keep text-[13px] font-semibold leading-5 text-[#1c334c]">{item}</div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}
        {notice ? (
          <div className={`mt-4 rounded-lg px-3.5 py-3 text-[12px] font-semibold leading-5 ${danger ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900'}`}>
            {notice}
          </div>
        ) : null}
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-[48px] rounded-xl border border-solid border-[#d8e1ec] bg-white px-2 text-[13px] font-bold text-[#50647b] transition hover:bg-[#f6f8fb] disabled:cursor-not-allowed disabled:opacity-50">{cancelLabel}</button>
          <button type="button" disabled={busy} onClick={onConfirm} className={`min-h-[48px] rounded-xl px-2 text-[13px] font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#2868b8] hover:bg-[#1e579d]'}`}>{busy ? "처리 중..." : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
