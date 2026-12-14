import { useEffect } from "react";

// Enhance below-the-fold content only: the server HTML stays readable without JS.
export default function useLandingReveal(rootRef) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const elements = Array.from(root.querySelectorAll("[data-reveal], [data-reveal-mobile], [data-reveal-desktop]"));
    const desktop = window.matchMedia("(min-width: 1024px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const seen = new WeakSet();
    let observer;
    let sizeObserver;
    let frame = null;
    let generation = 0;
    let watchedHeader = null;
    let watchedDock = null;
    const clear = element => {
      element.removeAttribute("data-reveal-state");
      element.removeAttribute("data-reveal-instant");
    };
    const show = (element, immediate = false) => {
      if (immediate) element.setAttribute("data-reveal-instant", "true");
      element.setAttribute("data-reveal-state", "shown");
      seen.add(element);
      observer?.unobserve(element);
    };
    const setup = () => {
      const currentGeneration = ++generation;
      observer?.disconnect();
      if (reduced.matches || typeof window.IntersectionObserver !== "function") {
        elements.forEach(clear);
        return;
      }
      const header = root.querySelector(".tw-soft-nav");
      const dock = root.querySelector('.tw-promotion, aside[aria-label="무료 소개 신청"]');
      if (header !== watchedHeader) {
        if (watchedHeader) sizeObserver?.unobserve(watchedHeader);
        if (header) sizeObserver?.observe(header);
        watchedHeader = header;
      }
      if (dock !== watchedDock) {
        if (watchedDock) sizeObserver?.unobserve(watchedDock);
        if (dock) sizeObserver?.observe(dock);
        watchedDock = dock;
      }
      const top = Math.max(0, Math.ceil(header?.getBoundingClientRect().bottom || 0)) + 12;
      const dockRect = dock?.getBoundingClientRect();
      const dockVisible = dockRect && dockRect.height > 0 && dockRect.top < window.innerHeight && dockRect.bottom > 0;
      const bottom = Math.min(window.innerHeight - 16, dockVisible ? dockRect.top - 16 : window.innerHeight - 16);
      const enabled = elements.filter(element => element.hasAttribute("data-reveal") ||
        (desktop.matches ? element.hasAttribute("data-reveal-desktop") : element.hasAttribute("data-reveal-mobile")));
      const enabledSet = new Set(enabled);
      elements.forEach(element => { if (!enabledSet.has(element)) clear(element); });
      // Tiny viewports fail open rather than leave readable content hidden.
      if (bottom - top < 80) {
        enabled.forEach(element => show(element, true));
        return;
      }
      observer = new IntersectionObserver(entries => {
        if (currentGeneration !== generation) return;
        entries.forEach(({ target, isIntersecting }) => {
          if (!isIntersecting) return;
          show(target);
        });
      }, { threshold: .12, rootMargin: `-${top}px 0px -${Math.ceil(window.innerHeight - bottom)}px 0px` });
      enabled.forEach(element => {
        if (seen.has(element)) {
          // Keep an in-progress reveal running when a fixed control resizes.
          if (element.getAttribute("data-reveal-state") !== "shown") show(element, true);
        } else if (element.getBoundingClientRect().top < bottom) {
          // Never flash content already visible, already read, or reached by a hash link.
          show(element, true);
        } else {
          element.setAttribute("data-reveal-state", "pending");
          observer.observe(element);
        }
      });
    };
    const schedule = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => { frame = null; setup(); });
    };
    const revealFocused = event => {
      const pending = event.target instanceof Element && event.target.closest('[data-reveal-state="pending"]');
      if (pending && root.contains(pending)) show(pending, true);
    };
    sizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    setup();
    sizeObserver?.observe(root);
    const childrenObserver = typeof MutationObserver === "undefined" ? null : new MutationObserver(schedule);
    childrenObserver?.observe(root, { childList: true });
    desktop.addEventListener("change", schedule);
    reduced.addEventListener("change", schedule);
    window.addEventListener("resize", schedule);
    root.addEventListener("focusin", revealFocused);
    return () => {
      generation++;
      if (frame !== null) cancelAnimationFrame(frame);
      observer?.disconnect();
      sizeObserver?.disconnect();
      childrenObserver?.disconnect();
      desktop.removeEventListener("change", schedule);
      reduced.removeEventListener("change", schedule);
      window.removeEventListener("resize", schedule);
      root.removeEventListener("focusin", revealFocused);
      elements.forEach(clear);
    };
  }, [rootRef]);
}
