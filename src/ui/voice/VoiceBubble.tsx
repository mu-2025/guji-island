import { useRef, type RefObject } from "react";
import { VoiceFeedback } from "./VoiceFeedback";
import "./voice.css";

export function useVoiceLevel() {
  const ref = useRef<HTMLDivElement>(null);
  const update = (value: number) => {
    const node = ref.current;
    if (!node) return;
    const level = String(Math.round(value * 24) / 24);
    if (node.style.getPropertyValue("--voice") !== level) node.style.setProperty("--voice", level);
  };
  return { ref, update };
}

export type BubbleProps = {
  phase: "idle" | "starting" | "listening" | "waiting" | "review" | "ready" | "limit";
  level: RefObject<HTMLDivElement | null>;
  transcript?: string;
  interim?: number;
};

export function VoiceBubble({
  phase,
  level,
  transcript,
  interim,
  dropping,
  bin,
}: BubbleProps & { dropping: boolean; bin?: RefObject<HTMLDivElement | null> }) {
  const status =
    phase === "starting"
      ? "准备中…"
      : phase === "waiting"
        ? "识别中…"
        : phase === "limit"
          ? "已达 120 秒上限"
          : "正在听你说…";
  return (
    <div className="voice-overlay" data-phase={phase} data-cancel={dropping} ref={level}>
      <div className="voice-preview">
        <span className="voice-transcript" role="status" lang={transcript ? "en" : "zh"}>
          {transcript ? (
            <span>
              {transcript.slice(0, interim)}
              {interim !== undefined && <em>{transcript.slice(interim)}</em>}
            </span>
          ) : (
            status
          )}
        </span>
        {phase === "listening" && (
          <div className="voice-wave" aria-hidden="true">
            <span>
              <svg viewBox="0 0 232 36">
                <path d="M8 16v4 M26 13v10 M44 9v18 M62 12v12 M80 6v24 M98 10v16 M116 3v30 M134 6v24 M152 11v14 M170 6v24 M188 11v14 M206 14v8 M224 16v4" />
              </svg>
            </span>
            <span>
              <svg viewBox="0 0 232 36">
                <path d="M17 15v6 M35 11v14 M53 13v10 M71 7v22 M89 11v14 M107 5v26 M125 9v18 M143 4v28 M161 9v18 M179 13v10 M197 10v16 M215 15v6" />
              </svg>
            </span>
          </div>
        )}
      </div>
      <VoiceFeedback phase={phase} bin={bin} />
    </div>
  );
}
