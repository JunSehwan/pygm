import { useEffect, useState } from "react";
import policy from "../../functions/shared/twoWeeksPublicMetricPolicy";
const { BASE_PROPOSAL_COUNT, totalProposalCount } = policy;
export default function useProposalTotal() {
  const [total, setTotal] = useState(BASE_PROPOSAL_COUNT);
  useEffect(() => {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECTID;
    const endpoint =
      process.env.NEXT_PUBLIC_TWOWEEKS_MATCHING_METRICS_URL ||
      (projectId
        ? `https://asia-northeast3-${projectId}.cloudfunctions.net/getTwoWeeksMatchingMetrics`
        : "");
    if (!endpoint) return undefined;
    let alive = true;
    let controller;
    const load = async () => {
      controller?.abort();
      const active = new AbortController();
      controller = active;
      try {
        const response = await fetch(endpoint, {
          signal: active.signal,
          headers: { Accept: "application/json" },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (
          alive &&
          !active.signal.aborted &&
          Number.isSafeInteger(data?.proposalCount) &&
          data.proposalCount >= 0
        ) {
          // Older API deployments return the raw count only. Both versions keep
          // the historical base separate from the stored proposal ledger.
          setTotal(totalProposalCount(data.proposalCount));
        }
      } catch {
        /* Keep the last valid aggregate when offline. */
      }
    };
    const visible = () => {
      if (document.visibilityState === "visible") load();
    };
    load();
    const timer = window.setInterval(visible, 60000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      alive = false;
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  return total;
}
