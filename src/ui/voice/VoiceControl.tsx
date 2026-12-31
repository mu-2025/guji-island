import { LoaderCircle, Mic, X } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type PointerEvent } from "react";
import { VoiceBubble, type BubbleProps } from "./VoiceBubble";
import type { VoiceInput } from "./useVoiceInput";
import { useVoiceDrop } from "./useVoiceDrop";

const holdMs = 250;

function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(
      () => setSeconds(Math.round((performance.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  return (
    <time className="voice-time">
      {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}
    </time>
  );
}

type Props = BubbleProps & {
  input: VoiceInput;
  maySendAudio?: boolean;
  label: string;
  tip: string;
  cancelLabel: string;
  start: (held: () => boolean) => void;
  stop: () => void;
  cancel: () => void;
};

type Press = {
  id: number | "keyboard";
  x: number;
  y: number;
  field?: HTMLTextAreaElement;
  long: boolean;
  events: AbortController;
};

function movedBeforeHold(p: Press, e: PointerEvent) {
  return Math.abs(e.clientX - p.x) > 18 || Math.abs(e.clientY - p.y) > 18;
}

export function VoiceControl({
  input,
  phase,
  label,
  tip,
  cancelLabel,
  maySendAudio,
  level,
  transcript,
  interim,
  start,
  stop,
  cancel,
}: Props) {
  const active = phase !== "idle";
  const captureButton = useRef<HTMLButtonElement>(null);
  const press = useRef<Press | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const waiting = phase === "waiting";
  const draggable = active && !keyboard && !waiting && phase !== "review";
  const drop = useVoiceDrop(draggable);
  const dropping = draggable && drop.inside;
  const clear = () => {
    drop.clear();
    press.current?.events.abort();
    press.current = null;
  };
  useEffect(() => () => press.current?.events.abort(), []);
  useEffect(() => {
    if (phase === "listening") input.listening();
  }, [phase]);

  const begin = (e?: PointerEvent, field?: HTMLTextAreaElement) => {
    if (active || input.pending || press.current) return;
    if (e) {
      if (!e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      captureButton.current!.setPointerCapture(e.pointerId);
    }
    const p: Press = {
      id: e?.pointerId ?? "keyboard",
      x: e?.clientX ?? 0,
      y: e?.clientY ?? 0,
      long: false,
      field,
      events: new AbortController(),
    };
    press.current = p;
    const { signal } = p.events;
    // A touch can synthesize a click on a permission sheet opened under the finger.
    if (e?.pointerType === "touch") {
      e.target.addEventListener("touchstart", (event) => event.preventDefault(), {
        once: true,
        passive: false,
        signal,
      });
    }
    const interrupt = () => {
      clear();
      if (p.long) cancel();
    };
    window.addEventListener("blur", interrupt, { signal });
    window.addEventListener("pagehide", interrupt, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) interrupt();
      },
      { signal },
    );
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          interrupt();
        }
      },
      { signal, capture: true },
    );
    const timer = window.setTimeout(() => {
      if (document.hidden || (field && (field.value || field === document.activeElement)))
        return clear();
      p.long = true;
      setKeyboard(p.id === "keyboard");
      start(() => press.current === p);
    }, holdMs);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  };
  useImperativeHandle(input.hold, () => begin);

  const move = (e: PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    if (p.long) drop.move(e);
    else if (movedBeforeHold(p, e)) clear();
  };
  const release = (e?: PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== (e?.pointerId ?? "keyboard")) return;
    if (e && !p.long && movedBeforeHold(p, e)) return clear();
    const discard = e && drop.releasedInside(e);
    clear();
    if (!p.long) {
      if (p.field) p.field.focus();
      else input.hint();
      return;
    }
    if (waiting || phase === "review") return;
    if (!active) return cancel();
    if (
      discard ||
      phase === "starting" ||
      (e && (e.clientX < 0 || e.clientX >= innerWidth || e.clientY < 0 || e.clientY >= innerHeight))
    )
      return cancel();
    stop();
  };
  const interrupted = (e: PointerEvent) => {
    if (press.current?.id !== e.pointerId) return;
    clear();
    cancel();
  };
  const hint = keyboard ? "松开发送 · Esc 取消" : "松开发送 · 拖至垃圾桶取消";

  return (
    <>
      {active && (
        <>
          <VoiceBubble
            phase={phase}
            level={level}
            transcript={transcript}
            interim={interim}
            dropping={dropping}
            bin={draggable ? drop.bin : undefined}
          />
          {phase === "listening" && <Elapsed />}
          <span className="voice-action" role="status">
            {dropping ? (
              <>
                <span>松开取消</span> · 移出继续
              </>
            ) : waiting ? (
              "可取消识别"
            ) : phase === "starting" ? (
              "按住等待"
            ) : (
              <>
                {maySendAudio && <small>原声可能发给 AI</small>}
                {hint}
              </>
            )}
          </span>
          {waiting && (
            <button className="tool voice-cancel" aria-label={cancelLabel} onClick={cancel}>
              <X size={18} />
            </button>
          )}
        </>
      )}
      <button
        ref={captureButton}
        className="mic"
        aria-label={input.pending ? "取消授权等待" : label}
        aria-disabled={waiting || phase === "starting"}
        data-tip={active || input.pending ? undefined : tip}
        onPointerDown={(e) => (input.pending ? input.dismiss() : begin(e))}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={interrupted}
        onLostPointerCapture={interrupted}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key !== " " || input.pending) return;
          e.preventDefault();
          if (!e.repeat) begin();
        }}
        onKeyUp={(e) => {
          if (e.key === " ") release();
        }}
        onBlur={() => {
          if (press.current?.id === "keyboard") {
            clear();
            cancel();
          }
        }}
        onClick={(e) => {
          if (e.detail || active) return;
          if (input.pending) input.dismiss();
          else input.hint();
        }}
      >
        {input.pending ? (
          <X size={22} />
        ) : waiting || phase === "starting" ? (
          <LoaderCircle className="spin" />
        ) : !active ? (
          <Mic size={24} />
        ) : null}
      </button>
    </>
  );
}
