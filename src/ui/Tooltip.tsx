import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const selector = "[data-tip],button[aria-label],a[aria-label]";
function trigger(event: Event) {
  // These actions describe their own consequences. A duplicate bubble would
  // cover the scope and intercept the first Escape inside the modal.
  if (!(event.target instanceof Element) || event.target.closest(".confirm-delete")) return null;
  return event.target.closest<HTMLElement>(selector);
}

// One tooltip for the game, including controls inside native modal dialogs.
export function Tooltip() {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer = 0;
    let held: HTMLElement | null = null;
    function hide() {
      clearTimeout(timer);
      setTarget(null);
    }
    function show(event: PointerEvent | FocusEvent) {
      if (event instanceof PointerEvent && (event.pointerType === "touch" || event.buttons)) return;
      const item = trigger(event);
      if (!item || (event.relatedTarget instanceof Node && item.contains(event.relatedTarget))) return;
      const keyboard = event.type === "focusin";
      if (keyboard && (!item.matches(":focus-visible") || item.matches(".pane-head .fold"))) return;
      hide();
      timer = window.setTimeout(
        () => {
          if (item.isConnected && item.matches(keyboard ? ":focus-visible" : ":hover")) setTarget(item);
        },
        keyboard ? 0 : 420,
      );
    }
    function leave(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      const item = trigger(event);
      if (item && !(event.relatedTarget instanceof Node && item.contains(event.relatedTarget))) hide();
    }
    // Long-press on touch screens previews a control without firing it on release.
    function press(event: PointerEvent) {
      hide();
      held = null;
      const item = trigger(event);
      if (event.pointerType !== "touch" || !event.isPrimary || !item || item.closest(".scene, .mic")) return;
      timer = window.setTimeout(() => {
        if (!item.isConnected) return;
        held = item;
        setTarget(item);
      }, 550);
    }
    function release(event: PointerEvent) {
      if (event.pointerType !== "touch") return;
      clearTimeout(timer);
      if (held) timer = window.setTimeout(hide, 1700);
    }
    function cancelClick(event: MouseEvent) {
      if (held && event.detail && trigger(event) === held) {
        event.preventDefault();
        event.stopPropagation();
        held = null;
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && bubble.current && !document.querySelector(".confirm-delete[open]")) {
        event.stopPropagation();
        event.preventDefault();
        hide();
      }
    }
    const events = new AbortController();
    const options = { signal: events.signal, capture: true };
    document.addEventListener("pointerover", show, options);
    document.addEventListener("pointerout", leave, options);
    document.addEventListener("focusin", show, options);
    document.addEventListener("keydown", escape, options);
    document.addEventListener("pointerdown", press, options);
    document.addEventListener("pointerup", release, options);
    document.addEventListener("click", cancelClick, options);
    for (const name of ["pointercancel", "focusout", "scroll", "resize", "blur"])
      window.addEventListener(name, hide, options);
    return () => {
      clearTimeout(timer);
      events.abort();
    };
  }, []);
  useLayoutEffect(() => {
    const el = bubble.current;
    if (!target || !el) return;
    const rect = target.getBoundingClientRect();
    const center = rect.left + rect.width / 2;
    const left = Math.max(8, Math.min(center - el.offsetWidth / 2, innerWidth - el.offsetWidth - 8));
    const above = rect.top >= el.offsetHeight + 16;
    // Under the world launcher a bubble would cover the audio and guide buttons.
    const world = target.dataset.panel === "worlds" && !above;
    const clock = target.parentElement?.querySelector(".clock");
    const room = (clock?.getBoundingClientRect().left ?? innerWidth) - rect.right;
    if (world && room < el.offsetWidth + 12) {
      setTarget(null);
      return;
    }
    el.style.left = (world ? rect.right + 7 : left) + "px";
    el.style.top = (world ? rect.top + (rect.height - el.offsetHeight) / 2 :
      above ? rect.top - el.offsetHeight - 9 : rect.bottom + 9) + "px";
    el.dataset.side = world ? "right" : above ? "above" : "below";
    el.style.setProperty("--tip-x", Math.max(12, Math.min(center - left, el.offsetWidth - 12)) + "px");
    const previous = target.getAttribute("aria-describedby");
    target.setAttribute("aria-describedby", [previous, el.id].filter(Boolean).join(" "));
    const observer = new ResizeObserver(() => {
      if (!target.isConnected || !target.getClientRects().length) setTarget(null);
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
      if (previous) target.setAttribute("aria-describedby", previous);
      else target.removeAttribute("aria-describedby");
    };
  }, [target]);
  if (!target || target.closest(".compose.recording")) return null;
  return createPortal(
    <div ref={bubble} className="game-tip" role="tooltip" id="game-tip">
      {target.dataset.tip || target.getAttribute("aria-label")}
    </div>,
    target.closest("dialog") || document.body,
  );
}
