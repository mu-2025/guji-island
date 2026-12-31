import { ChevronsUp } from "lucide-react";
import type { RefObject } from "react";
import type { BubbleProps } from "./VoiceBubble";

export function VoiceFeedback({
  phase,
  bin,
}: Pick<BubbleProps, "phase"> & { bin?: RefObject<HTMLDivElement | null> }) {
  return (
    <>
      {bin && (
        <div className="voice-bin" ref={bin} aria-hidden="true">
          <svg className="voice-lid" viewBox="0 0 24 24">
            <path d="M3 6h18M9 6V3h6v3" />
          </svg>
          <svg viewBox="0 0 24 24">
            <path d="M5 9l1 11q0 1 2 1h8q2 0 2-1l1-11M10 10v7m4-7v7" />
          </svg>
        </div>
      )}
      {(phase === "listening" || phase === "ready" || phase === "limit") && (
        <div className="voice-buddy" aria-hidden="true">
          {bin && <ChevronsUp className="voice-guide" size={17} />}
          <div className="voice-face">
            {[0, 1].map((eye) => (
              <svg key={eye} viewBox="0 0 24 24">
                <path d="M12 0Q14 10 24 12Q14 14 12 24Q10 14 0 12Q10 10 12 0" />
              </svg>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
