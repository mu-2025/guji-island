import { useEffect, useRef } from "react";
import { LockKeyhole } from "lucide-react";
import "./switch.css";

import { useSkin, type Skin as SwitchSkin } from "./Skin";
import { IslandFace } from "./IslandFace";

export { SkinProvider as SwitchSkinProvider, defaultSkin as defaultSwitchSkin, type Skin as SwitchSkin } from "./Skin";

type SwitchProps = {
  label: string;
  checked: boolean;
  disabled?: boolean;
  "aria-describedby"?: string;
  onCheckedChange: (checked: boolean) => void;
  skin?: SwitchSkin;
};

// Touch input can leave keyboard focus on a switch without a visible focus ring.
function usePanelFocus() {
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

export function Switch({ label, checked, onCheckedChange, skin, ...props }: SwitchProps) {
  const inherited = useSkin();
  const appearance = skin ?? inherited;
  const ref = usePanelFocus();
  return (
    <button
      {...props}
      ref={ref}
      type="button"
      className="switch"
      data-skin={appearance}
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
    >
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb">
          {props.disabled ? <LockKeyhole size={12} /> : appearance === "companion" && <IslandFace awake={checked} />}
        </span>
      </span>
    </button>
  );
}
