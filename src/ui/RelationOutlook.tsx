import { GoalProjection, useProjection } from "./GoalProjection";
import { Button } from "./primitives/functional";
import { forecastText } from "./law-text";
import { clock, type World } from "../engine/types";
import { futureClock, windowMinutes, type Outlook } from "../engine/relation-forecast";
import type { Comparison } from "./project-edit";

export type Period = "first" | "goal" | "future";

export function RelationOutlook({
  view,
  world,
  revise,
  period,
  select,
}: {
  view: Comparison;
  world: World;
  revise?: { priority: number; run: () => void };
  period: Period;
  select: (period: Period) => void;
}) {
  const left = view.due === undefined || !view.first ? 0 : view.due - view.first.from;
  const targetTime =
    view.first && view.due !== undefined && left > 0 && left <= windowMinutes
      ? futureClock(view.first.from, view.due)
      : undefined;
  const intermediate = !!targetTime && left > 1 && left < windowMinutes;
  const atGoal = period === "goal" && intermediate;
  const long = period !== "first";
  const { future, problem } = useProjection<Outlook>(view, long);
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
                    <th scope="row">{forecastText(world, r.label)}</th>
                    <td>{r.before}</td>
                    <td>{r.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>{forecastText(world, outcome.note)}</p>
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
