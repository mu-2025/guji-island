import { useEffect, useState } from "react";
import { Button } from "./primitives/functional";
import { clock } from "../engine/types";
import {
  futureClock,
  windowMinutes,
  type GoalDifference,
  type Outlook,
} from "../engine/relation-forecast";
import type { Comparison } from "./project-relation";

export type Period = "first" | "goal" | "future";

function GoalProjection({ rows, time }: { rows: GoalDifference[]; time: string }) {
  const before = rows.filter((r) => r.beforeMet).length;
  const after = rows.filter((r) => r.afterMet).length;
  const missed = rows.find((r) => r.gap) ?? rows.find((r) => !r.afterMet);
  return (
    <section className="goal-projection" aria-label="本岛目标预演" data-met={!missed}>
      <details>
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

export function RelationOutlook({
  view,
  revise,
  period,
  select,
}: {
  view: Comparison;
  revise?: { priority: number; run: () => void };
  period: Period;
  select: (period: Period) => void;
}) {
  const [future, set] = useState<Outlook>();
  const [problem, warn] = useState("");
  const left = view.due === undefined || !view.first ? 0 : view.due - view.first.from;
  const targetTime =
    view.first && view.due !== undefined && left > 0 && left <= windowMinutes
      ? futureClock(view.first.from, view.due)
      : undefined;
  const intermediate = !!targetTime && left > 1 && left < windowMinutes;
  const atGoal = period === "goal" && intermediate;
  const long = period !== "first";
  useEffect(() => {
    if (!long || future || !view.later || problem) return;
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
        warn("无法继续对比，请返回重新预览。");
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
  }, [view, long, future, problem]);
  if (!view.first)
    return (
      <p className="outlook-skip" role="status">
        {view.reason}
      </p>
    );
  const outcome = !long ? view.first : atGoal ? future?.atGoal : future;
  return (
    <section className="law-outlook" aria-label="法则结果预演">
      <div role="group" className="outlook-period" aria-label="对比时段">
        <button
          type="button"
          aria-pressed={!long}
          aria-description={left === 1 ? "到达目标时刻" : undefined}
          onClick={() => select("first")}
        >
          下一分钟
          {left === 1 && <small aria-hidden="true">目标 {targetTime}</small>}
        </button>
        {intermediate && (
          <button type="button" aria-pressed={atGoal} onClick={() => select("goal")}>
            目标 {targetTime}
          </button>
        )}
        <button
          type="button"
          aria-pressed={long && !atGoal}
          aria-description={left === windowMinutes ? "到达目标时刻" : undefined}
          onClick={() => select("future")}
        >
          未来 {windowMinutes} 分钟
          {left === windowMinutes && <small aria-hidden="true">目标 {targetTime}</small>}
        </button>
      </div>
      {left > windowMinutes && (
        <p>
          离目标还有 {left} 分钟。剩余时间不超过 {windowMinutes} 分钟时，可以预演到目标时刻。
        </p>
      )}
      {targetTime && left < windowMinutes && long && !atGoal && (
        <p>目标在 {targetTime} 截止。下表假设到点后继续运行。</p>
      )}
      <div aria-live="polite" aria-busy={long && !future && !problem}>
        {outcome ? (
          <>
            {outcome.goals && (
              <GoalProjection rows={outcome.goals} time={futureClock(outcome.from, outcome.until)} />
            )}
            <table>
              <caption>
                {clock(outcome.from)} → {futureClock(outcome.from, outcome.until)} ·
                仅预演，时间和库存不变
              </caption>
              <thead>
                <tr>
                  <th scope="col">观察项</th>
                  <th scope="col">原设置</th>
                  <th scope="col">新设置</th>
                </tr>
              </thead>
              <tbody>
                {outcome.rows.map((r, i) => (
                  <tr key={i} data-change={r.before !== r.after}>
                    <th scope="row">{r.label}</th>
                    <td>{r.before}</td>
                    <td>{r.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>{outcome.note}</p>
          </>
        ) : (
          <p>{problem || "正在对照两种设置…"}</p>
        )}
      </div>
      {revise && (
        <Button variant="pale" onClick={revise.run} wide>
          试用优先级 {revise.priority} 再预演
        </Button>
      )}
    </section>
  );
}
