import { useState } from "react";
import { Check, Circle, Flag, GitBranch, Pause, Play, Plus, X } from "lucide-react";
import type { Game } from "../engine/game";
import { causes } from "../engine/causes";
import { clock, dayNo, one, stamp } from "../engine/types";
import {
  choice,
  expectation,
  goalMet,
  goalOptions,
  goalRows,
  initialGoal,
  maxGoals,
  maxGoalMinutes,
  nextMorning,
  readValue,
  shortfall,
  tracking,
  type IslandGoal,
} from "../engine/island-goals";
import { Sheet } from "./Sheet";
import type { ResourceEditor } from "./RelationEditor";
import { ResourceEntry } from "./ResourceAnalysis";
import { Button } from "./primitives/functional";
import "./island-goals.css";

const message = (error: unknown) => (error instanceof Error ? error.message : "操作没有完成，请重试。");
const when = (from: number, due: number) => (dayNo(from) === dayNo(due) ? clock(due) : stamp(due));
type Props = { g: Game; edit?: ResourceEditor };

function GoalForm({ g, close }: Props & { close: () => void }) {
  const [world] = useState(g.w);
  const [options] = useState(() => goalOptions(world).filter((o) => o.value !== "hidden"));
  const [draft, set] = useState(() => initialGoal(world, options));
  const [error, warn] = useState("");
  const { minutes, choices } = draft;
  const free = options.find((o) => !choices.some((c) => c.key === o.key));
  const valid = Number.isInteger(minutes) && minutes >= 1 && minutes <= maxGoalMinutes;
  const span = (minutes: number) => {
    warn("");
    set({ ...draft, minutes });
  };
  const edit = (items: typeof choices) => {
    warn("");
    set({ ...draft, choices: items });
  };
  const dawn = nextMorning(world.minute) - world.minute;
  return (
    <Sheet title="给小岛定目标" close={close}>
      <form
        className="goal-form"
        onSubmit={(ev) => {
          ev.preventDefault();
          try {
            g.setIslandGoal(draft, world);
            close();
          } catch (e) {
            warn(message(e));
          }
        }}
      >
        <p>从现在保存一个起点。到指定时刻自动暂停，看看哪些愿望成真了。</p>
        <div className="goal-period">
          <label>
            观察时长
            <input
              className="field"
              type="number"
              min={1}
              max={maxGoalMinutes}
              step={1}
              required
              aria-label="观察分钟数"
              value={Number.isFinite(minutes) ? minutes : ""}
              onChange={(ev) => span(ev.target.valueAsNumber)}
            />
            分钟
          </label>
          <div className="options" role="group" aria-label="常用时长">
            {[
              [10, "10 分钟"],
              [30, "30 分钟"],
              [dawn, "明早 8 点"],
            ].map(([value, name]) => (
              <button
                type="button"
                key={name}
                aria-pressed={minutes === value}
                onClick={() => span(Number(value))}
              >
                {name}
              </button>
            ))}
          </div>
          <small>
            {valid
              ? stamp(world.minute) + " → " + when(world.minute, world.minute + minutes)
              : "请填 1 至 2880 分钟"}
          </small>
        </div>
        {choices.map((c, i) => {
          const o = options.find((o) => o.key === c.key)!;
          const update = (pick: typeof c) => edit(choices.map((old, j) => (i === j ? pick : old)));
          return (
            <div className="goal-item" key={c.key}>
              <div className="goal-picker">
                <select
                  aria-label={"第 " + (i + 1) + " 项目标"}
                  value={c.key}
                  onChange={(ev) => update(choice(options.find((q) => q.key === ev.target.value)!))}
                >
                  {options.map((q) => (
                    <option
                      key={q.key}
                      value={q.key}
                      disabled={choices.some((p, j) => j !== i && p.key === q.key)}
                    >
                      {q.label}
                    </option>
                  ))}
                </select>
                {choices.length > 1 && (
                  <Button
                    variant="pale"
                    aria-label={"移除第 " + (i + 1) + " 项"}
                    onClick={() => edit(choices.filter((_, j) => j !== i))}
                  >
                    <X size={16} />
                  </Button>
                )}
              </div>
              <div className="goal-limit">
                <span>现在 · {readValue(o, o.value)}</span>
                {o.kind === "home" ? (
                  <b>到点时在家</b>
                ) : (
                  <label>
                    {o.kind === "hunger" ? "不高于" : "至少"}
                    <input
                      className="field"
                      aria-label={o.label + "目标值"}
                      type="number"
                      required
                      min={o.min}
                      max={o.max}
                      step={o.step}
                      value={Number.isFinite(c.target) ? c.target : ""}
                      onChange={(ev) => update({ ...c, target: ev.target.valueAsNumber })}
                    />
                    {o.unit}
                  </label>
                )}
              </div>
            </div>
          );
        })}
        {!options.length && <p>暂时没有可观察的对象。先在「万物」里添加居民或有库存的造物。</p>}
        {choices.length < maxGoals && free && (
          <Button wide variant="pale" onClick={() => edit([...choices, choice(free)])}>
            <Plus size={16} />
            再加一项
          </Button>
        )}
        <p>
          最多三项，需同时满足。保存后仍可改法则。调钟会中断本次观察。目标与对比只保存在本机，不随世界备份导出。
        </p>
        {error && <p role="alert">{error}</p>}
        <Button wide type="submit" disabled={!choices.length || !valid || g.switching}>
          <Flag size={16} />
          保存起点和目标
        </Button>
      </form>
    </Sheet>
  );
}

function Scorecard({ g, goal, edit }: Props & { goal: IslandGoal }) {
  const [intent, ask] = useState<"retry" | "end">();
  const [error, say] = useState("");
  const active = tracking(goal),
    finished = !!goal.result && !goal.stopped;
  const rows = goalRows(g.w, goal);
  const lifts = rows.flatMap(({ item, value }) => {
    const e = item.kind === "height" && typeof value === "number" && one(g.w, item.id);
    return e ? [e] : [];
  });
  const passed = rows.filter((row) => row.met).length;
  const left = goal.due - g.w.minute;
  const review = goal.stopped
    ? "观察中断"
    : finished
      ? goalMet(goal)
        ? "目标达成"
        : "未全部达成"
      : "本岛目标";
  const previous = !!goal.previous;
  function confirm(action: "retry" | "end") {
    if (g.speed) g.pause();
    say("");
    ask(action);
  }
  return (
    <section className="island-goal" aria-label="本岛目标" data-met={finished && goalMet(goal)}>
      <div className="goal-row">
        <b role="status">
          <Flag size={16} />
          {review}
        </b>
        {!goal.stopped && (
          <strong>
            {finished ? "达成" : "当前符合"} {passed} / {rows.length}
          </strong>
        )}
      </div>
      <p>
        {stamp(goal.start)} → {when(goal.start, goal.due)}
        {active && " · 还剩 " + left + " 分钟"}
      </p>
      {active && (
        <progress
          aria-label="目标时间进度"
          max={goal.due - goal.start}
          value={Math.max(0, g.w.minute - goal.start)}
        />
      )}
      {goal.stopped ? (
        <p role="status">
          {goal.stopped === "clock"
            ? "调钟跳过了世界分钟，本次不判定。"
            : "已回到另一个时刻，本次不判定。"}
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">目标</th>
              {previous && <th scope="col">上轮结束</th>}
              <th scope="col">{finished ? "本轮结束" : "当前"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.item.key}>
                <th scope="row">
                  {r.item.label}
                  <small>{expectation(r.item)}</small>
                </th>
                {previous && (
                  <td>{r.previous === undefined ? "—" : readValue(r.item, r.previous, goal.start)}</td>
                )}
                <td data-pass={r.met}>
                  {r.met ? (
                    <Check size={14} aria-label="符合" />
                  ) : (
                    <Circle size={11} aria-label="未符合" />
                  )}
                  {readValue(r.item, r.value, goal.start)}
                  {finished && !r.met && <small>{shortfall(r.item, r.value)}</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {finished &&
        rows.map(
          (r) =>
            r.event && (
              <details key={r.item.key} className="goal-history">
                <summary>
                  {r.item.kind === "fresh" ? "查看最近一次鲜度下降" : "查看最近一次升降记录"} ·{" "}
                  {clock(r.event.time)}
                </summary>
                <p>{r.event.why}</p>
                <ul>
                  {causes(g.w.history, r.event.no)
                    .slice(1, 4)
                    .map((item, index) =>
                      item.kind === "entry" ? (
                        <li key={item.entry.no}>{item.entry.title}</li>
                      ) : (
                        <li key={"gap" + index}>这一步的前因没有完整记录。</li>
                      ),
                    )}
                </ul>
                <Button variant="pale" onClick={() => g.seen(r.event!.no)}>
                  查看这条足迹
                </Button>
              </details>
            ),
        )}
      {finished && <p>已记录到点时的结果，继续玩也会保留。</p>}
      {intent ? (
        <div className="goal-confirm">
          <p>
            {intent === "retry"
              ? "从同一起点另开分支。你可以回到原岛继续这一轮。「咕叽记住的事」只留在原岛。"
              : "移除本岛的目标和对比，保留当前世界与起点快照。"}
          </p>
          <div className="goal-row">
            <Button
              variant="pale"
              disabled={g.startingBranch}
              onClick={() => {
                ask(undefined);
                say("");
              }}
            >
              取消
            </Button>
            {intent === "retry" ? (
              <Button
                disabled={g.startingBranch}
                onClick={() => void g.retryIslandGoal(goal).catch((e) => say(message(e)))}
              >
                {g.startingBranch ? "正在准备…" : "另开分支重试"}
              </Button>
            ) : (
              <Button variant="danger" onClick={() => g.clearIslandGoal(goal)}>
                确认结束
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          {active &&
            !g.speed &&
            lifts.map((e) => (
              <Button
                key={e.id}
                wide
                variant="pale"
                disabled={g.switching || g.startingBranch}
                onClick={() => g.select(e.id)}
              >
                调整{e.name}
                {g.w.entities.some((q) => q !== e && q.name === e.name) ? " · " + e.id : ""}的传动
              </Button>
            ))}
          {active && (
            <Button
              wide
              disabled={g.switching || g.startingBranch}
              onClick={() => g.watchIslandGoal(goal)}
            >
              {g.speed ? <Pause size={15} /> : <Play size={15} />}
              {g.speed ? "暂停目标观察" : "观察到 " + when(goal.start, goal.due)}
            </Button>
          )}
          <ResourceEntry g={g} goal={goal} edit={edit} />
          <div className="goal-row goal-actions">
            <Button variant="pale" onClick={() => confirm("retry")} disabled={g.startingBranch}>
              <GitBranch size={15} />
              从起点重试
            </Button>
            <Button variant="pale" onClick={() => confirm("end")} disabled={g.startingBranch}>
              结束目标
            </Button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function IslandGoalPanel({ g, overview = false, edit }: Props & { overview?: boolean }) {
  const [open, show] = useState(false);
  const goal = g.book.goal;
  if (goal) return <Scorecard key={goal.origin} goal={goal} g={g} edit={edit} />;
  if (overview) return null;
  return (
    <>
      <Button
        wide
        variant="pale"
        className="set-island-goal"
        onClick={() => {
          g.pause();
          show(true);
        }}
      >
        <Flag size={16} />
        给小岛定目标
      </Button>
      {open && <GoalForm g={g} close={() => show(false)} />}
    </>
  );
}
