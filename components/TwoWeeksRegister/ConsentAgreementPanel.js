import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiCheck, FiChevronRight, FiGift, FiX } from "react-icons/fi";
import { OPTIONAL_CONSENTS, REQUIRED_CONSENTS } from "./constants";

const CONSENT_ITEMS = [...REQUIRED_CONSENTS, ...OPTIONAL_CONSENTS];
const CONSENT_KEYS = CONSENT_ITEMS.map((item) => item.key);

function ConsentItem({ item, checked, onChange, onDetails, marketing = false }) {
  const label = item.title.replace(/^\[(?:필수|선택)\]\s*/, "");
  return (
    <div className={marketing ? "rounded-xl border border-[#deded9] bg-white px-3.5 py-3" : "border-b border-solid border-[#deded9] py-3 last:border-b-0"}>
      <div className="flex items-center gap-2.5">
        <button type="button" aria-label={`${label} ${checked ? "동의 해제" : "동의"}`}
          aria-pressed={Boolean(checked)} onClick={() => onChange(!checked)}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border-2 border-solid transition ${checked ? "border-[#bd3e39] bg-[#bd3e39] text-white" : "border-[#deded9] bg-white text-transparent"}`}>
          <FiCheck size={17} strokeWidth={3} />
        </button>
        <button type="button" onClick={() => onChange(!checked)}
          className="min-w-0 flex-1 break-keep text-left text-[17px] font-bold leading-6 text-[#191919] sm:text-[17px]">{label}</button>
        <button type="button" onClick={() => onDetails(item)}
          aria-label={`${label} 약관 내용 보기`}
          className="flex shrink-0 items-center gap-1 rounded-lg px-1 py-2 text-[15px] font-semibold text-[#191919] hover:text-[#191919]">
          상세 <FiChevronRight />
        </button>
      </div>
    </div>
  );
}

function ConsentDetailModal({ item, onClose }) {
  const headingId = useId();
  const closeRef = useRef(null);
  useEffect(() => {
    if (!item) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [item, onClose]);
  if (!item) return null;
  const detailTitle = item.title.replace(/^\[(?:필수|선택)\]\s*/, "");
  const paragraphs = String(item.detail || "").split(/(?<=[.!?])\s+/).filter(Boolean);
  return createPortal(
    <div className="fixed inset-0 z-[10100] flex items-end justify-center bg-[#191919]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-5"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby={headingId}
        className="flex max-h-[88dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[24px] bg-white shadow-[0_24px_60px_rgba(15,42,67,0.2)] sm:max-h-[82dvh] sm:rounded-[22px]">
        <div className="flex shrink-0 items-start gap-3 border-b border-[#deded9] px-5 py-5 sm:px-6">
          <div className="min-w-0 flex-1">
            <span className="text-[15px] font-extrabold text-[#191919]">약관 상세</span>
            <h2 id={headingId} className="mt-1 break-keep text-[19px] font-extrabold leading-[1.4] text-[#191919] sm:text-[21px]">{detailTitle}</h2>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="약관 상세 닫기"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f5f5f1] text-[#191919]"><FiX size={19} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          {item.summary ? <p className="mb-4 break-keep rounded-[12px] bg-[#f5f5f1] p-4 text-[18px] font-bold leading-6 text-[#191919]">{item.summary}</p> : null}
          <div className="space-y-3 break-keep text-[16px] leading-[1.55] text-[#191919]">
            {paragraphs.map((part, index) => <p key={`${item.key}-${index}`}>{part}</p>)}
          </div>
        </div>
        <div className="shrink-0 border-t border-[#deded9] bg-white p-4 pb-[calc(16px+env(safe-area-inset-bottom))] sm:p-5">
          <button type="button" onClick={onClose} className="h-12 w-full rounded-xl bg-[#191919] text-[17px] font-bold text-white">내용 확인했어요</button>
        </div>
      </section>
    </div>,
    document.body
  );
}

/** 기존 consents 필드 5개를 그대로 사용하며, 전체 동의는 선택 동의를 포함합니다. */
export default function ConsentAgreementPanel({ consents, onChange, error, onlyReligion = false }) {
  const [detailItem, setDetailItem] = useState(null);
  const values = consents || {};
  const visibleKeys = CONSENT_KEYS.filter(key => key !== "religionSensitive");
  const allChecked = visibleKeys.every((key) => values[key] === true);

  if (onlyReligion) return <div>      <div className="rounded-[16px] border border-[#deded9] bg-white px-3.5 py-3 sm:px-4">
        {OPTIONAL_CONSENTS.filter((item) => item.key === "religionSensitive").map((item) => (
          <ConsentItem key={item.key} item={item} checked={values[item.key] === true} onChange={(checked) => onChange({ [item.key]: checked })} onDetails={setDetailItem} />
        ))}
      </div>
<ConsentDetailModal item={detailItem} onClose={() => setDetailItem(null)}/></div>;

  return (
    <div data-tw-field="true" className="space-y-5">
      <button
        type="button"
        aria-label="필수 및 혜택 소식 동의"
        aria-pressed={allChecked}
        onClick={() => onChange(Object.fromEntries(visibleKeys.map((key) => [key, !allChecked])))}
        className={`flex w-full items-center gap-3 rounded-[16px] border-2  px-4 py-4 text-left transition sm:px-5 ${allChecked ? "border-[#191919] bg-[#f5f5f1]" : "border-[#deded9] bg-[#f5f5f1] hover:border-[#191919]"}`}
      >
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border-solid border-2 ${allChecked ? "border-[#bd3e39] bg-[#bd3e39] text-white" : "border-[#deded9] bg-white text-transparent"}`}>
          <FiCheck size={21} strokeWidth={3} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-extrabold text-[#191919]">전체 동의</span>
          <span className="mt-0.5 block break-keep text-[15px] leading-6 text-[#666661]">필수 및 선택 동의 항목을 한 번에 확인해요.</span>
        </span>
      </button>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="text-[17px] font-extrabold text-[#191919]">필수 동의</div>
          {/* <span className="text-[15px] font-bold text-[#666661]">{requiredCount}/{REQUIRED_CONSENTS.length}</span> */}
        </div>
        <div className="border-t border-[#deded9] border-solid ">
          {REQUIRED_CONSENTS.map((item) => (
            <ConsentItem key={item.key} item={item} checked={values[item.key] === true} onChange={(checked) => onChange({ [item.key]: checked })} onDetails={setDetailItem} />
          ))}
        </div>
      </div>

      <div className="rounded-[16px] border border-[#deded9] bg-[#f5f5f1] px-3.5 py-4 sm:px-4">
        <div className="mb-2 flex items-center gap-2 text-[17px] font-extrabold text-[#191919]">
          <FiGift size={17} /> 투윅스 혜택 소식 <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-[15px] font-bold text-[#666661]">선택</span>
        </div>
        <p className="mb-3 break-keep text-[15px] leading-6 text-[#666661]">이벤트와 새로운 혜택을 놓치지 않고 받아보세요.</p>
        {OPTIONAL_CONSENTS.filter((item) => item.key === "marketing").map((item) => (
          <ConsentItem key={item.key} item={item} marketing checked={values[item.key] === true} onChange={(checked) => onChange({ [item.key]: checked })} onDetails={setDetailItem} />
        ))}
        <p className="mt-2 text-[15px] leading-6 text-[#191919]">선택 동의 없이도 가입할 수 있으며, 수신 동의는 추후 철회할 수 있어요.</p>
      </div>
      <ConsentDetailModal item={detailItem} onClose={() => setDetailItem(null)} />
      {error ? <p data-tw-error="true" className="text-[15px] font-semibold text-rose-600" role="alert">{error}</p> : null}
    </div>
  );
}
