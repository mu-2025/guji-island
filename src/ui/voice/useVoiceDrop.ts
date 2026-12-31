import { useEffect, useRef, useState, type PointerEvent } from "react";

export function useVoiceDrop(enabled: boolean) {
  const bin = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const [inside, setInside] = useState(false);
  const selected = useRef(false);

  const clear = () => {
    cancelAnimationFrame(frame.current);
    if (selected.current) setInside(false);
    selected.current = false;
  };
  useEffect(() => {
    if (!enabled) clear();
    return () => cancelAnimationFrame(frame.current);
  }, [enabled]);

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
  const move = ({ clientX, clientY }: PointerEvent) => {
    if (!bin.current) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const next = hit(clientX, clientY, true);
      if (next === selected.current) return;
      selected.current = next;
      setInside(next);
    });
  };
  const releasedInside = (event: PointerEvent) => hit(event.clientX, event.clientY, false);
  return { bin, inside, move, releasedInside, clear };
}
