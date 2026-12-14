import { FiCheck } from "react-icons/fi";
import { getCustomerMatchingReasons } from "./matchingReasonDisplay.mjs";

export default function MatchingReasonCard({ score }) {
  const reasons = getCustomerMatchingReasons(score);
  if (!reasons.length) return null;

  return (
    <section aria-label="소개한 이유" className="rounded-2xl border border-[#dce8f6] bg-[#f4f8fd] px-4 py-4 sm:px-5">
      <h3 className="text-[15px] font-bold text-[#244d7c]">소개한 이유</h3>
      <ul className="mt-2 grid gap-2">
        {reasons.map((reason, index) => (
          <li key={`${reason}_${index}`} className="flex items-start gap-2.5">
            <FiCheck aria-hidden="true" className="mt-1.5 shrink-0 text-[#3576bf]" />
            <span className="break-keep text-[13px] font-medium leading-6 text-[#334c69]">{reason}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
