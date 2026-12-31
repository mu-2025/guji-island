import { ArrowDown, ArrowUp, LoaderCircle, Mic, Square, X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { VoiceBubble, type BubbleProps } from "./VoiceBubble";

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
  label: string;
  tip: string;
  stopLabel: string;
  cancelLabel: string;
  canHold?: boolean;
  start: () => void;
  stop: () => void;
  cancel: () => void;
};

export function VoiceControl({
  phase,
  label,
  tip,
  stopLabel,
  cancelLabel,
  status,
  level,
  transcript,
  interim,
  canHold = true,
  start,
  stop,
  cancel,
}: Props) {
  const active = phase !== "idle";
  const press = useRef<{
    id: number;
    x: number;
    y: number;
    at: number;
    threshold: number;
    cancel: boolean;
    dragged: boolean;
  } | null>(null);
  const handled = useRef(false);
  const [gesture, setGesture] = useState<"tap" | "mouse" | "touch" | "cancel">("tap");
  const held = gesture !== "tap";
  const dropping = gesture === "cancel";
  const busy = phase === "starting" || phase === "waiting";
  const clear = () => {
    press.current = null;
    setGesture("tap");
  };
  useEffect(() => {
    if (!active) clear();
  }, [active]);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || e.button !== 0 || press.current) return;
    handled.current = false;
    if (active || !canHold) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const mouse = e.pointerType === "mouse";
    press.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      at: e.timeStamp,
      threshold: mouse ? 48 : 64,
      cancel: false,
      dragged: false,
    };
    handled.current = true;
    setGesture(mouse ? "mouse" : "touch");
    start();
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const dy = p.y - e.clientY;
    if (Math.abs(e.clientX - p.x) > 18 || Math.abs(dy) > 18) p.dragged = true;
    const inCancelZone = p.cancel ? dy > p.threshold - cancelHysteresisPx : dy >= p.threshold;
    if (p.cancel !== inCancelZone) {
      p.cancel = inCancelZone;
      setGesture(inCancelZone ? "cancel" : e.pointerType === "mouse" ? "mouse" : "touch");
    }
  };
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    move(e);
    clear();
    if (!active) return;
    const tap = e.timeStamp - p.at < holdMs;
    if (
      p.cancel ||
      (tap && p.dragged) ||
      e.clientX < 0 ||
      e.clientX >= innerWidth ||
      e.clientY < 0 ||
      e.clientY >= innerHeight
    )
      return cancel();
    if (!tap) {
      if (phase === "starting") cancel();
      else stop();
    }
  };
  const interrupted = (e: PointerEvent<HTMLButtonElement>) => {
    if (press.current?.id !== e.pointerId) return;
    clear();
    cancel();
  };

  let hint = "点方块发送";
  if (dropping) hint = "移回继续";
  else if (held) hint = gesture === "mouse" ? "松开发送 · 上拖取消" : "松开发送 · 上滑取消";
  else if (phase === "limit") hint = "点箭头发送";
  else if (busy) hint = "点 × 取消";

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
            {held && (dropping ? <ArrowDown size={16} /> : <ArrowUp size={16} />)}
            {hint}
          </span>
          {phase === "listening" && <Elapsed />}
          {!held && (
            <button className="tool voice-cancel" aria-label={cancelLabel} onClick={cancel}>
              <X size={18} />
            </button>
          )}
        </>
      )}
      <button
        className="mic"
        aria-label={active ? stopLabel : label}
        aria-disabled={busy}
        data-tip={active ? undefined : tip}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={interrupted}
        onLostPointerCapture={interrupted}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          if (busy || press.current || (e.detail && handled.current)) return;
          if (active) stop();
          else start();
        }}
      >
        {busy ? (
          <LoaderCircle className="spin" />
        ) : !active || held ? (
          <Mic size={24} />
        ) : phase === "limit" ? (
          <ArrowUp size={21} />
        ) : (
          <Square size={16} fill="currentColor" />
        )}
      </button>
    </>
  );
}
