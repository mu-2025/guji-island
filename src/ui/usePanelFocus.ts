import { useEffect, useRef } from "react";

// Touch input can leave keyboard focus on a control without a visible focus ring.
export function usePanelFocus() {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const pane = el.closest<HTMLElement>(".shelf-body");
    if (!pane) return;
    let raf = 0;
    const recover = () => {
      if (document.activeElement !== el) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (document.activeElement !== el) return;
        const box = pane.getBoundingClientRect();
        const tabs = pane.querySelector(".world-tabs")?.getBoundingClientRect();
        const top = Math.max(0, box.top, tabs?.bottom ?? 0) + 7;
        const bottom = Math.min(innerHeight, box.bottom) - 7;
        const r = el.getBoundingClientRect();
        const row = el.closest(".setting-row, .built-in");
        const text = row?.querySelector("p")?.getBoundingClientRect();
        const end = Math.max(r.bottom, text?.bottom ?? 0);
        const height = bottom - top;
        const visibleEnd = end - r.top <= height ? end : r.bottom;
        if (r.top < top || visibleEnd > bottom) {
          pane.scrollTop += (r.top + visibleEnd - top - bottom) / 2;
        }
      });
    };
    const observer = new ResizeObserver(recover);
    function watch() {
      observer.observe(pane!);
      window.addEventListener("resize", recover);
      recover();
    }
    function stop() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", recover);
    }
    el.addEventListener("focus", watch);
    el.addEventListener("blur", stop);
    if (document.activeElement === el) watch();
    return () => {
      stop();
      el.removeEventListener("focus", watch);
      el.removeEventListener("blur", stop);
    };
  }, []);
  return ref;
}
