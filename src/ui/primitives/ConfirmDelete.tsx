import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import { SettingsButton } from "./configuration";
import "./confirm-delete.css";

type Props = {
  title: string;
  children: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  confirmName?: string;
  failure: string;
  onConfirm: () => Promise<void>;
  onClose: (completed: boolean) => void;
};

export function ConfirmDelete({
  title, children, cancelLabel, confirmLabel, confirmName, failure, onConfirm, onClose,
}: Props) {
  const id = useId();
  const modal = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const locked = useRef(false);
  const [phase, setPhase] = useState<"ask" | "busy" | "failed">("ask");
  const busy = phase === "busy";

  useLayoutEffect(() => {
    const node = modal.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useLayoutEffect(() => {
    if (phase !== "busy") cancel.current?.focus();
  }, [phase]);

  function dismiss() {
    if (!locked.current) onClose(false);
  }
  async function submit() {
    // A second activation can arrive before React paints the disabled state.
    if (locked.current) return;
    locked.current = true;
    setPhase("busy");
    try {
      await onConfirm();
    } catch {
      locked.current = false;
      setPhase("failed");
      return;
    }
    onClose(true);
  }

  return createPortal(
    <dialog
      ref={modal}
      className="repair confirm-delete"
      aria-labelledby={id}
      aria-describedby={id + "-detail"}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }}
      // A second press at the launch position may now hit the dialog or its actions.
      onMouseDownCapture={(event) => {
        if (event.detail > 1 || !(event.target as Element).closest("button")) event.preventDefault();
      }}
      onClickCapture={(event) => {
        if (event.detail > 1) event.stopPropagation();
      }}
      onKeyDown={(event) => {
        if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
      }}
    >
      <div className="repair-heading">
        <span className="delete-symbol"><Trash2 size={19} aria-hidden /></span>
        <h2 id={id}>{title}</h2>
      </div>
      <div className="repair-content" id={id + "-detail"} tabIndex={0}>
        {children}
      </div>
      {phase === "failed" && <p className="delete-error" role="alert">{failure}</p>}
      <div className="repair-actions">
        <SettingsButton ref={cancel} variant="pale" disabled={busy} onClick={dismiss}>
          {cancelLabel}
        </SettingsButton>
        <SettingsButton
          variant="danger"
          aria-label={busy ? undefined : confirmName}
          disabled={busy}
          onClick={() => void submit()}
        >
          {busy ? "处理中…" : confirmLabel}
        </SettingsButton>
      </div>
    </dialog>,
    document.body,
  );
}
