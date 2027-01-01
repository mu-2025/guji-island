import { useEffect, useState } from "react";
import { Button } from "./primitives/functional";
import { clock } from "../engine/types";
import { futureClock, windowMinutes, type Projection } from "../engine/relation-forecast";
import type { Comparison } from "./project-relation";

export function RelationOutlook({
  view,
  revise,
  long,
  expand,
}: {
  view: Comparison;
  revise?: { priority: number; run: () => void };
  long: boolean;
  expand: (long: boolean) => void;
}) {
  const [future, set] = useState<Projection>();
  const [problem, warn] = useState("");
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
  const outcome = long ? future : view.first;
  return (
    <section className="law-outlook" aria-label="法则结果预演">
      <div role="group" className="outlook-period" aria-label="对比时段">
        <button type="button" aria-pressed={!long} onClick={() => expand(false)}>
          下一分钟
        </button>
        <button type="button" aria-pressed={long} onClick={() => expand(true)}>
          未来 {windowMinutes} 分钟
        </button>
      </div>
      <div aria-live="polite" aria-busy={long && !future && !problem}>
        {outcome ? (
          <>
            <table>
              <caption>
                {clock(outcome.from)} → {futureClock(outcome.from, outcome.until)} · 仅预演，时间和库存不变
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
