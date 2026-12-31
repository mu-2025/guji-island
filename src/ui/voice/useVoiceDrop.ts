import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";

export function useVoiceDrop(enabled: boolean) {
  const bin = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const [inside, setInside] = useState(false);
  const selected = useRef(false);

  const cancelFrame = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  };
  const clear = () => {
    cancelFrame();
    pointer.current = null;
    if (selected.current) setInside(false);
    selected.current = false;
  };

  // Pointer capture keeps events on the mic, even over the drop target.
  const hit = (x: number, y: number, preview: boolean) => {
    const target = bin.current;
    if (!target) return false;
    const rect = target.getBoundingClientRect();
    const distance = Math.hypot(x - rect.x - rect.width / 2, y - rect.y - rect.height / 2);
    const gap = distance - rect.width / 2;
    if (preview) {
      const proximity = String(1 - Math.round(Math.min(36, Math.max(0, gap)) / 3) / 12);
      if (target.style.getPropertyValue("--near") !== proximity)
        target.style.setProperty("--near", proximity);
    }
    return gap <= 0;
  };
  const preview = () => {
    const point = pointer.current;
    if (!point) return;
    const next = hit(point.x, point.y, true);
    if (next === selected.current) return;
    selected.current = next;
    setInside(next);
  };
  useLayoutEffect(() => {
    if (!enabled) return clear();
    preview();
    window.addEventListener("resize", preview);
    return () => {
      window.removeEventListener("resize", preview);
      cancelFrame();
    };
  }, [enabled]);

  const move = ({ clientX, clientY }: PointerEvent) => {
    pointer.current = { x: clientX, y: clientY };
    if (!bin.current || frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      preview();
    });
  };
  const releasedInside = (event: PointerEvent) => hit(event.clientX, event.clientY, false);
  return { bin, inside, move, releasedInside, clear };
}
