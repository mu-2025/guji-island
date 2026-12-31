import { ArrowDown, ArrowUp, LoaderCircle, Mic, X } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type PointerEvent } from "react";
import { VoiceBubble, type BubbleProps } from "./VoiceBubble";
import type { VoiceInput } from "./useVoiceInput";

const cancelHysteresisPx = 20;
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
  threshold: number;
  field?: HTMLTextAreaElement;
  long: boolean;
  cancel: boolean;
  events: AbortController;
};

export function VoiceControl({
  input,
  phase,
  label,
  tip,
  cancelLabel,
  status,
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
  const [gesture, setGesture] = useState<"mouse" | "touch" | "keyboard" | "cancel">("mouse");
  const dropping = gesture === "cancel";
  const waiting = phase === "waiting";
  const clear = () => {
    press.current?.events.abort();
    press.current = null;
  };
  useEffect(() => clear, []);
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
    const kind = !e ? "keyboard" : e.pointerType === "mouse" ? "mouse" : "touch";
    const p: Press = {
      id: e?.pointerId ?? "keyboard",
      x: e?.clientX ?? 0,
      y: e?.clientY ?? 0,
      threshold: kind === "mouse" ? 48 : 64,
      long: false,
      cancel: false,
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
      setGesture(kind);
      start(() => press.current === p);
    }, holdMs);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  };
  useImperativeHandle(input.hold, () => begin);

  const move = (e: PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const dy = p.y - e.clientY;
    if (!p.long) {
      if (Math.abs(e.clientX - p.x) > 18 || Math.abs(dy) > 18) clear();
      return;
    }
    const inCancelZone = p.cancel ? dy > p.threshold - cancelHysteresisPx : dy >= p.threshold;
    if (p.cancel !== inCancelZone) {
      p.cancel = inCancelZone;
      setGesture(inCancelZone ? "cancel" : e.pointerType === "mouse" ? "mouse" : "touch");
    }
  };
  const release = (e?: PointerEvent) => {
    if (e) move(e);
    const p = press.current;
    if (!p || p.id !== (e?.pointerId ?? "keyboard")) return;
    clear();
    if (!p.long) {
      if (p.field) p.field.focus();
      else input.hint();
      return;
    }
    if (waiting || phase === "review") return;
    if (!active) return cancel();
    if (
      p.cancel ||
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
  const hint = dropping
    ? "移回继续"
    : waiting
      ? "识别中…"
      : gesture === "keyboard"
        ? "松开发送 · Esc 取消"
        : gesture === "mouse"
          ? "松开发送 · 上拖取消"
          : "松开发送 · 上滑取消";

  return (
    <>
      {active && (
        <>
          <VoiceBubble
            phase={phase}
            level={level}
            status={status}
            transcript={transcript}
            interim={interim}
            dropping={dropping}
          />
          <span className="voice-action">
            {!waiting && (dropping ? <ArrowDown size={16} /> : <ArrowUp size={16} />)}
            {hint}
          </span>
          {phase === "listening" && <Elapsed />}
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
        ) : (
          <Mic size={24} />
        )}
      </button>
    </>
  );
}
