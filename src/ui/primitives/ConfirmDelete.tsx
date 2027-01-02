import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import { SettingsButton } from "./configuration";
import { IslandFace } from "./IslandFace";
import { useSkin } from "./Skin";
import "./confirm-delete.css";

type Props = {
  title: string;
  children: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  confirmName?: string;
  guardOpeningTap?: boolean;
  failure: string;
  onConfirm: () => Promise<void>;
  onClose: (completed: boolean) => void;
};

export function ConfirmDelete({
  title, children, cancelLabel, confirmLabel, confirmName, guardOpeningTap = false, failure, onConfirm, onClose,
}: Props) {
  const skin = useSkin();
  const id = useId();
  const modal = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const locked = useRef(false);
  const closed = useRef(false);
  const touchStart = useRef<number | null>(null);
  const [phase, setPhase] = useState<"ask" | "busy" | "failed">("ask");
  const busy = phase === "busy";
  // Touchscreens can deliver two distinct single clicks across the dialog boundary.
  const [arming, setArming] = useState(guardOpeningTap);
  useLayoutEffect(() => {
    if (!guardOpeningTap) return;
    const timer = window.setTimeout(() => setArming(false), 550);
    return () => window.clearTimeout(timer);
  }, [guardOpeningTap]);

  useLayoutEffect(() => {
    const node = modal.current!;
    closed.current = false;
    node.showModal();
    return () => {
      closed.current = true;
      node.close();
    };
  }, []);
  useLayoutEffect(() => {
    if (phase !== "busy") cancel.current?.focus();
  }, [phase]);

  function finish(completed: boolean) {
    if (closed.current) return;
    closed.current = true;
    onClose(completed);
  }
  function dismiss() {
    if (!locked.current) finish(false);
  }
  async function submit() {
    // A second activation can arrive before React paints the disabled state.
    if (arming || locked.current) return;
    locked.current = true;
    setPhase("busy");
    try {
      await onConfirm();
    } catch {
      locked.current = false;
      const node = modal.current;
      if (node?.isConnected && !node.open) {
        try {
          node.showModal();
        } catch {}
      }
      setPhase("failed");
      return;
    }
    finish(true);
  }

  return createPortal(
    <dialog
      ref={modal}
      data-skin={skin}
      className="repair confirm-delete"
      data-guard={guardOpeningTap || undefined}
      aria-labelledby={id}
      aria-describedby={id + "-detail"}
      onClick={(event) => {
        if (!guardOpeningTap || event.target !== event.currentTarget) return;
        const r = event.currentTarget.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right ||
            event.clientY < r.top || event.clientY > r.bottom) dismiss();
      }}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }}
      onClose={() => {
        if (closed.current) return;
        const node = modal.current;
        if (locked.current) {
          if (node?.isConnected && !node.open) {
            try {
              node.showModal();
            } catch {}
          }
          return;
        }
        finish(false);
      }}
      // A second press at the launch position may now hit the dialog or its actions.
      onPointerDownCapture={(event) => {
        touchStart.current = event.pointerType === "touch" ? event.timeStamp : null;
      }}
      onMouseDownCapture={(event) => {
        if (event.detail > 1 || !(event.target as Element).closest("button")) event.preventDefault();
      }}
      onClickCapture={(event) => {
        // Keep long-press on the destructive action safe even in hosts without the game's Tooltip.
        const held = touchStart.current !== null && event.timeStamp - touchStart.current >= 550;
        touchStart.current = null;
        const destructive = event.target instanceof Element && !!event.target.closest(".danger");
        if (event.detail > 1 || (event.detail && held && destructive)) event.stopPropagation();
      }}
      onKeyDown={(event) => {
        if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
      }}
    >
      <div className="repair-heading">
        <span className="delete-symbol">
          {skin === "companion" ? <IslandFace awake calm /> : <Trash2 size={19} aria-hidden />}
        </span>
        <h2 id={id}>{title}</h2>
      </div>
      <div className="repair-content" id={id + "-detail"} tabIndex={0}>
        {children}
      </div>
      {phase === "failed" && <p className="delete-error" role="alert">{failure}</p>}
      <div className="repair-actions">
        <SettingsButton ref={cancel} variant={skin === "companion" ? "primary" : "pale"} disabled={busy} onClick={dismiss}>
          {cancelLabel}
        </SettingsButton>
        <SettingsButton
          variant="danger"
          aria-label={busy ? undefined : confirmName}
          disabled={busy || arming}
          onClick={() => void submit()}
        >
          {busy ? "处理中…" : confirmLabel}
        </SettingsButton>
      </div>
    </dialog>,
    document.body,
  );
}
