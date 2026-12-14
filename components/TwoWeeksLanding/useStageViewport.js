import { useEffect, useState } from "react";

// Measure the space people can actually read, including the live promotion dock.
export default function useStageViewport() {
  const [viewport, setViewport] = useState({ top: 84, height: 560, ready: false });
  useEffect(() => {
    const root = document.querySelector(".tw-landing");
    if (!root) return undefined;
    let frame;
    let header;
    let dock;
    const sizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    function update() {
      frame = null;
      const nextHeader = root.querySelector(".tw-soft-nav");
      const nextDock = root.querySelector('.tw-promotion, aside[aria-label="무료 소개 신청"]');
      if (header !== nextHeader) {
        if (header) sizeObserver?.unobserve(header);
        if (nextHeader) sizeObserver?.observe(nextHeader);
        header = nextHeader;
      }
      if (dock !== nextDock) {
        if (dock) sizeObserver?.unobserve(dock);
        if (nextDock) sizeObserver?.observe(nextDock);
        dock = nextDock;
      }
      const screenHeight = Math.min(window.innerHeight, window.visualViewport?.height || window.innerHeight);
      const top = Math.ceil(header?.getBoundingClientRect().height || 64) + 12;
      const dockRect = dock?.getBoundingClientRect();
      const bottom = dockRect && dockRect.height > 0 && dockRect.top < screenHeight && dockRect.bottom > 0
        ? dockRect.top - 14 : screenHeight - 14;
      const height = Math.max(0, Math.floor(bottom - top));
      setViewport(previous => previous.top === top && previous.height === height && previous.ready
        ? previous : { top, height, ready: true });
    }
    function schedule() { if (frame == null) frame = requestAnimationFrame(update); }
    const childrenObserver = typeof MutationObserver === "undefined" ? null : new MutationObserver(schedule);
    childrenObserver?.observe(root, { childList: true });
    update();
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    return () => {
      if (frame != null) cancelAnimationFrame(frame);
      sizeObserver?.disconnect();
      childrenObserver?.disconnect();
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
    };
  }, []);
  return viewport;
}
