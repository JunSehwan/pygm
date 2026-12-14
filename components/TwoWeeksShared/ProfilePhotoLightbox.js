import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { FiChevronLeft, FiChevronRight, FiX } from "react-icons/fi";

/** Full-size presentation of photos already authorized for this viewer. */
export default function ProfilePhotoLightbox({ photos = [], index = 0, onChange, onClose }) {
  const closeRef = useRef(null);
  const startXRef = useRef(null);
  const items = Array.isArray(photos) ? photos.filter((photo) => photo?.url || photo?.previewUrl) : [];
  const activeIndex = Math.max(0, Math.min(Number(index) || 0, items.length - 1));
  const active = items[activeIndex];

  const handlersRef = useRef({ onClose, onChange, activeIndex, count: items.length });
  handlersRef.current = { onClose, onChange, activeIndex, count: items.length };

  useEffect(() => {
    if (!active) return undefined;
    const lastFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event) => {
      const { onClose: close, onChange: change, activeIndex: currentIndex, count } = handlersRef.current;
      if (event.key === "Escape") close?.();
      else if (event.key === "Tab") {
        // Keep keyboard focus inside this simple, modal photo viewer.
        event.preventDefault();
        closeRef.current?.focus();
      } else if (event.key === "ArrowRight" && count > 1) change?.((currentIndex + 1) % count);
      else if (event.key === "ArrowLeft" && count > 1) change?.((currentIndex - 1 + count) % count);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (lastFocus?.isConnected && typeof lastFocus.focus === "function") lastFocus.focus();
    };
  }, [Boolean(active)]);

  if (!active || typeof document === "undefined") return null;
  const url = active.url || active.previewUrl;
  const move = (step) => onChange?.((activeIndex + step + items.length) % items.length);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="프로필 사진 전체보기"
      className="fixed inset-0 z-[10050] flex items-center justify-center bg-black/95 px-3 py-16 text-white"
      onClick={onClose}
    >
      <button
        type="button"
        ref={closeRef}
        onClick={(event) => { event.stopPropagation(); onClose?.(); }}
        aria-label="전체 사진 닫기"
        className="absolute right-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      >
        <FiX size={22} />
      </button>
      {items.length > 1 ? (
        <div className="absolute left-1/2 top-7 -translate-x-1/2 text-sm font-semibold text-white/85" aria-live="polite">
          {activeIndex + 1} / {items.length}
        </div>
      ) : null}
      {items.length > 1 ? (
        <button type="button" aria-label="이전 사진" onClick={(event) => { event.stopPropagation(); move(-1); }} className="absolute left-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-white/20 sm:left-5"><FiChevronLeft size={24}/></button>
      ) : null}
      <img
        key={url}
        src={url}
        alt={active.label || `프로필 사진 ${activeIndex + 1}`}
        draggable={false}
        onClick={(event) => event.stopPropagation()}
        onTouchStart={(event) => { startXRef.current = event.touches[0]?.clientX ?? null; }}
        onTouchEnd={(event) => {
          const start = startXRef.current;
          startXRef.current = null;
          const end = event.changedTouches[0]?.clientX;
          if (items.length > 1 && start !== null && typeof end === "number" && Math.abs(end - start) > 55) move(end < start ? 1 : -1);
        }}
        className="max-h-[calc(100dvh-130px)] max-w-[calc(100vw-24px)] select-none object-contain sm:max-w-[min(95vw,1100px)]"
      />
      {items.length > 1 ? (
        <button type="button" aria-label="다음 사진" onClick={(event) => { event.stopPropagation(); move(1); }} className="absolute right-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-white/20 sm:right-5"><FiChevronRight size={24}/></button>
      ) : null}
    </div>,
    document.body
  );
}
