import { useEffect, useState } from "react";

export default function useLandingMedia() {
  const [media, setMedia] = useState({ desktop: false, reduced: false });
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setMedia({ desktop: desktop.matches, reduced: reduced.matches });
    update();
    desktop.addEventListener("change", update);
    reduced.addEventListener("change", update);
    return () => {
      desktop.removeEventListener("change", update);
      reduced.removeEventListener("change", update);
    };
  }, []);
  return media;
}
