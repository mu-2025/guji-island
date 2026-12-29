import { useSyncExternalStore } from "react";
import { subscribeVoice, voiceProgress } from "../audio/voice";
import { LoaderCircle, Play, Square, Turtle, Volume2 } from "lucide-react";
import { pickVoice, readAloud, useReader, type Tone } from "../bridge/reader";
import type { Game } from "../engine/game";
export function Listen({
  g,
  text,
  slow = false,
  label,
  children,
}: {
  g: Game;
  text: string;
  slow?: boolean;
  label?: string;
  children?: string;
}) {
  const info = useReader();
  const progress = useSyncExternalStore(subscribeVoice, voiceProgress);
  const active = info.text === text && info.slow === slow && info.phase !== "idle";
  const title = active ? "停止朗读" : label || (slow ? "慢速朗读" : "朗读");
  const Icon = active ? (info.phase === "loading" ? LoaderCircle : Square) : slow ? Turtle : Volume2;
  return (
    <button
      type="button"
      className={"listen tool" + (children ? " long" : "")}
      aria-label={title}
      data-tip={label === "听咕叽说" && !active ? "朗读英文" : title}
      aria-pressed={active}
      disabled={g.recording}
      onClick={() => void readAloud(text, slow, g.toast)}
    >
      <Icon
        size={17}
        className={active && info.phase === "loading" ? "spin" : ""}
        fill={active && info.phase === "playing" ? "currentColor" : "none"}
      />
      {active && info.phase === "loading" && progress > 0 && progress < 100 && (
        <span className="voice-percent">{progress}%</span>
      )}
      {children && (active ? (info.phase === "loading" ? "准备中" : "停止") : children)}
    </button>
  );
}
export function Voices({ g }: { g: Game }) {
  const { tone } = useReader();
  return (
    <div className="tones">
      <span>朗读音色</span>
      <select
        value={tone}
        aria-label="朗读音色"
        onChange={(evt) =>
          void pickVoice(evt.target.value as Tone).catch(() => g.toast("音色只在本次有效。"))
        }
      >
        <option value="light">轻快</option>
        <option value="warm">柔和</option>
        <option value="calm">沉稳</option>
      </select>
      <button
        className="sample"
        disabled={g.recording}
        onClick={() => void readAloud("Hi! What would you like to create together?", false, g.toast)}
      >
        <Play size={13} />
        试听
      </button>
    </div>
  );
}
