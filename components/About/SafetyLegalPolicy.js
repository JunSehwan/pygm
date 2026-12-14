export const SAFETY_LEGAL_VERSION = 'safe_matching_20261124';
export const SAFETY_EFFECTIVE_DATE = process.env.NEXT_PUBLIC_TWOWEEKS_SAFETY_EFFECTIVE_DATE || '2026-12-01';
export const CLOSED_REPORT_DAYS = Number(process.env.NEXT_PUBLIC_TWOWEEKS_CLOSED_REPORT_DAYS || 90);
export function SafetyLegalNotice() {
  return <p className="mb-6 rounded-lg border border-solid border-zinc-200 bg-zinc-50 p-4 text-sm leading-6">{SAFETY_EFFECTIVE_DATE ? `개정 시행일: ${SAFETY_EFFECTIVE_DATE}` : '개정안 · 시행일은 공지를 통해 안내합니다.'} · 문서 버전 {SAFETY_LEGAL_VERSION}</p>;
}
