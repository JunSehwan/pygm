import { useEffect, useState } from "react";
import {
  hasRecentTwoWeeksDashboardSession,
  TWO_WEEKS_DASHBOARD_SESSION_KEY,
} from "../components/TwoWeeksShared/dashboardSessionHint.mjs";

// This only changes navigation labels; application access remains OTP/server-verified.
export default function useTwoWeeksDashboardSessionHint() {
  const [hasSession, setHasSession] = useState(false);
  useEffect(() => {
    const update = () => {
      const found = ["sessionStorage", "localStorage"].some((name) => {
        try { return hasRecentTwoWeeksDashboardSession(window[name].getItem(TWO_WEEKS_DASHBOARD_SESSION_KEY)); }
        catch { return false; }
      });
      setHasSession(found);
    };
    update();
    window.addEventListener("focus", update);
    window.addEventListener("pageshow", update);
    window.addEventListener("storage", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("pageshow", update);
      window.removeEventListener("storage", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return hasSession;
}
