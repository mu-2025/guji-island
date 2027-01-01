import { useState, useEffect } from "react";
import type { GoalDifference } from "../engine/edit-forecast";
import type { ProjectionTask } from "./project-edit";
import "./goal-projection.css";

export function GoalProjection({
  rows,
  time,
  expanded = false,
}: {
  rows: GoalDifference[];
  time: string;
  expanded?: boolean;
}) {
  const before = rows.filter((r) => r.beforeMet).length;
  const after = rows.filter((r) => r.afterMet).length;
  const missed = rows.find((r) => r.gap) ?? rows.find((r) => !r.afterMet);
  return (
    <section className="goal-projection" aria-label="本岛目标预演" data-met={!missed}>
      <details open={expanded}>
        <summary>
          {time} 预计达成{" "}
          <b>
            原 {before}/{rows.length} → 新 {after}/{rows.length}
          </b>
        </summary>
        <ul>
          {rows.map((r, i) => (
            <li key={i}>
              {r.label} · {r.requirement}
              <span>
                原设置 {r.before} → 新设置 {r.after} · {r.afterMet ? "符合" : (r.gap ?? "未达标")}
              </span>
            </li>
          ))}
        </ul>
      </details>
      {missed && (
        <small>
          新设置下，{missed.label} {missed.gap ?? missed.after}
        </small>
      )}
    </section>
  );
}

// Each preview is a separate mount. Abort the job or animation frame when
// the player returns to the draft or switches to a shorter period.
export function useProjection<T>(view: ProjectionTask<T>, enabled: boolean) {
  const [future, set] = useState<T>();
  const [problem, warn] = useState("");
  useEffect(() => {
    if (!enabled || future || !view.later || problem) return;
    const walk = view.later;
    const controller = new AbortController();
    let id: number | undefined;
    function frame() {
      if (controller.signal.aborted) return;
      try {
        const end = performance.now() + 5;
        do {
          const step = walk.next();
          if (step.done) {
            set(step.value);
            return;
          }
        } while (performance.now() < end);
        id = requestAnimationFrame(frame);
      } catch {
        warn("无法继续对比，请返回重新预演。");
      }
    }
    const local = () => {
      if (!controller.signal.aborted) id = requestAnimationFrame(frame);
    };
    if (view.background) {
      void view.background(controller.signal).then((result) => {
        if (!controller.signal.aborted) set(result);
      }, local);
    } else local();
    return () => {
      controller.abort();
      if (id !== undefined) cancelAnimationFrame(id);
    };
  }, [view, enabled, future, problem]);

  return { future, problem };
}
