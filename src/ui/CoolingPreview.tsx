import { useState } from "react";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import type { Game } from "../engine/game";
import { previewRelation, type Ready } from "../engine/relations";
import { futureClock } from "../engine/edit-forecast";
import { projectRelation } from "./project-edit";
import { useProjection } from "./GoalProjection";
import { Button } from "./primitives/functional";

type Props = {
  g: Game;
  target: string;
  due: number;
  commit: (plan: Ready) => void;
  back: () => void;
  customize: () => void;
};

function preview(g: Game, target: string, count: number) {
  const plan = previewRelation(g.w, {
    version: 1,
    op: "add",
    field: "chilled",
    target,
    value: true,
    when: "always",
    priority: 10,
    duration: { kind: "minutes", count },
  });
  if (plan.status !== "ready") return { error: plan.reason };
  try {
    const view = projectRelation(g.w, g.library, plan, () => g.book.goal);
    if (!view.first) return { error: view.reason };
    return { plan, view };
  } catch {
    return { error: "无法预演，请返回查看当前状态。" };
  }
}

// Recreate both copies on duration changes. The previous projection is cancelled
// before any result for the new duration can be confirmed.
function Comparison({ g, target, count, due, commit }: Props & { count: number }) {
  const [{ plan, view, error }] = useState(() => preview(g, target, count));
  const [failure, fail] = useState("");
  const first = view?.first;
  const { future, problem } = useProjection(view ?? {}, !!first && first.until !== due);
  const result = first?.until === due ? first : future?.until === due ? future : future?.atGoal;
  if (failure || error || problem || !view || !first || !plan || view.due !== due)
    return <p role="alert">{failure || error || problem || "目标有变，请重新观察。"}</p>;
  if (!result) return <p role="status">正在预演…</p>;
  const rows = result.goals;
  if (result.until !== due || !rows?.length)
    return <p role="alert">没有得到目标时刻的读数，请重新观察。</p>;
  const status =
    rows.length === 1
      ? rows[0].afterMet
        ? "预计达标"
        : (rows[0].gap ?? "预计未达标")
      : rows.every((row) => row.afterMet)
        ? "全部达标"
        : "有目标未达成";
  return (
    <>
      <div className="resource-comparison" aria-live="polite">
        <b>
          {futureClock(first.from, due)} 预演 · {status}
        </b>
        {rows.map((row, i) => (
          <div key={i}>
            <span>
              {row.label}
              <small>{row.requirement}</small>
            </span>
            <strong>
              {row.before !== row.after && (
                <>
                  <span className="resource-before">{row.before}</span>
                  <ArrowRight aria-label="改为" size={15} />
                </>
              )}
              <span data-pass={row.afterMet}>
                {row.afterMet && <Check size={15} aria-label="达标" />}
                {row.after}
              </span>
            </strong>
          </div>
        ))}
      </div>
      <details className="resource-more">
        <summary>
          法则明细{plan.conflicts.length ? " · " + plan.conflicts.length + " 条提示" : ""}
        </summary>
        <p>
          {plan.name} · 优先级 10 · 到 {futureClock(first.from, first.from + count)} 截止
        </p>
        {plan.conflicts.map((s, i) => (
          <p key={i}>{s}</p>
        ))}
        <p>{first.note}</p>
        {result.rows.map((r, i) => (
          <p key={i}>
            {r.label}　{r.before} → {r.after}
          </p>
        ))}
      </details>
      <Button
        wide
        onClick={() => {
          try {
            commit(view.verify(g.w));
          } catch (cause) {
            fail(cause instanceof Error ? cause.message : "无法应用，请重新预演。");
          }
        }}
      >
        确认优先冷藏 {count} 分钟
      </Button>
    </>
  );
}

export function CoolingPreview(props: Props) {
  const [count, change] = useState(1);
  return (
    <div className="resource-layout">
      <label className="resource-duration">
        优先冷藏多久？
        <span className="resource-pick">
          <select
            aria-label="优先冷藏时长"
            value={count}
            onChange={(e) => change(Number(e.target.value))}
          >
            {Array.from({ length: props.due - props.g.w.minute }, (_, i) => (
              <option value={i + 1} key={i}>
                {i + 1} 分钟
              </option>
            ))}
          </select>
          <ChevronDown size={18} aria-hidden="true" />
        </span>
      </label>
      <Comparison key={count} {...props} count={count} />
      <div className="resource-links">
        <Button className="resource-link" variant="pale" onClick={props.back}>
          返回观察
        </Button>
        <Button className="resource-link" variant="pale" onClick={props.customize}>
          自己写法则
        </Button>
      </div>
    </div>
  );
}
