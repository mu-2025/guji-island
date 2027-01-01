import { useEffect, useRef, useState } from "react";
import { Check, Cog, Pause, Play, StepForward } from "lucide-react";
import type { DriveSetup } from "../contracts/mechanics";
import { clock, dayNo, one, sky, stamp, type Entity } from "../engine/types";
import type { Game } from "../engine/game";
import { driveCommand, liftChange } from "../engine/lift-edit";
import { futureClock, windowMinutes, type GoalReport } from "../engine/edit-forecast";
import {
  expectation,
  goalHeight,
  goalRows,
  observesLift,
  readValue,
  tracking,
  type IslandGoal,
} from "../engine/island-goals";
import { GoalProjection, useProjection } from "./GoalProjection";
import { projectLift, type LiftView } from "./project-edit";
import {
  currentMotor,
  levelOf,
  motionLabels,
  motorKey,
  motors,
  preset,
  rigSetup,
  sameMotor,
} from "../engine/living/hoist";
import { decimal } from "../engine/living/transmission";
import { gravity } from "../engine/living/physics";
import { Button } from "./primitives/functional";
import "./lift.css";

type Props = { g: Game; e: Entity };

function revealObjective(card?: Element | null) {
  const shelf = card?.closest(".shelf-body");
  if (!shelf || !card) return;
  const edge = shelf.getBoundingClientRect();
  const top = card.getBoundingClientRect().top;
  const bottom = (card.nextElementSibling ?? card).getBoundingClientRect().bottom;
  if (top < edge.top || bottom > edge.bottom) shelf.scrollTop += top - edge.top - 6;
}

function LiftObjective({ g, goal }: { g: Game; goal: IslandGoal }) {
  const rows = goalRows(g.w, goal);
  const active = tracking(goal);
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    // The parent panel resets its scroll position when the selection changes.
    const id = requestAnimationFrame(() => revealObjective(card.current));
    const shelf = card.current?.closest(".shelf-body");
    const observer = new ResizeObserver(() => {
      if (shelf?.scrollTop === 0 && !shelf.querySelector("details[open]")) revealObjective(card.current);
    });
    if (shelf) observer.observe(shelf);
    return () => {
      cancelAnimationFrame(id);
      observer.disconnect();
    };
  }, [goal.origin, active]);
  return (
    <section ref={card} className="lift-objective" aria-label="传动与本岛目标">
      <b>
        本岛目标 · {dayNo(g.w.minute) === dayNo(goal.due) ? clock(goal.due) : stamp(goal.due)}
        {active && " · 还剩 " + (goal.due - g.w.minute) + " 分钟"}
      </b>
      <table>
        <thead>
          <tr>
            <th scope="col">观察项</th>
            <th scope="col">{active ? "当前" : "到点时"}</th>
            <th scope="col">要求</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, value, met }) => (
            <tr key={item.key}>
              <th scope="row">{item.label}</th>
              <td data-met={met}>
                {met && <Check size={13} aria-label="符合" />}
                {readValue(item, value, goal.start)}
              </td>
              <td>{expectation(item)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {active ? (
        <small>展开「调整动力、质量和传动比」预演。播放到点自动暂停。</small>
      ) : (
        <Button variant="pale" wide onClick={() => g.panel("laws")}>
          达成 {rows.filter((r) => r.met).length}/{rows.length} · 查看结果或重试
        </Button>
      )}
    </section>
  );
}

function LiftOutlook({ view }: { view: LiftView }) {
  const { future, problem } = useProjection<GoalReport>(view, true);
  if (view.due === undefined) return null;
  const left = view.due - view.from;
  if (left > windowMinutes)
    return (
      <p>
        离目标还有 {left} 分钟。最后 {windowMinutes} 分钟可预演目标结果。
      </p>
    );
  const rows = view.goals ?? future?.goals;
  return (
    <div aria-live="polite" aria-busy={!rows && !problem}>
      {rows ? (
        <GoalProjection rows={rows} time={futureClock(view.from, view.due)} expanded />
      ) : (
        <p>{problem || "正在对照两种传动设置…"}</p>
      )}
    </div>
  );
}

function Settings({ g, e, editing }: Props & { editing: boolean }) {
  const h = e.hoist;
  const current = h ? rigSetup(e) : undefined;
  const inputs = motors(g.w).filter((m) => m.id !== e.id);
  const [key, pick] = useState(current ? motorKey(current.source) : "");
  const [gear, gearTo] = useState(current?.gear ?? 1);
  const [amount, weigh] = useState(String(current?.mass ?? 2));
  const [friction, drag] = useState(String(current?.friction ?? 0.1));
  const [limit, raise] = useState(String(current?.limit ?? 2));
  const [error, say] = useState("");
  const [preview, set] = useState<LiftView>();
  useEffect(() => {
    if (!editing) {
      set(undefined);
      say("");
    }
  }, [editing]);
  const supply = inputs.find((q) => motorKey(q) === key);
  const setup: DriveSetup | undefined = supply && {
    ...(current ?? preset(supply)),
    source: supply,
    mass: +amount,
    gear,
    friction: +friction,
    limit: +limit,
  };
  const back = () => {
    set(undefined);
    say("");
  };
  if (preview) {
    try {
      preview.verify(g.w);
    } catch {
      return (
        <div className="lift-confirm">
          <p role="alert">世界或目标已变化，请重新预演。</p>
          <Button variant="pale" onClick={back}>
            返回调整
          </Button>
        </div>
      );
    }
    return (
      <div className="lift-confirm">
        <b>下一分钟 · 预演</b>
        {preview.notes.map((x, i) => (
          <p key={i}>{x}</p>
        ))}
        {preview.impacts.length > 0 && (
          <table className="lift-impact">
            <caption>共用电池的其他变化</caption>
            <thead>
              <tr>
                <th scope="col">对象</th>
                <th scope="col">原设置</th>
                <th scope="col">新设置</th>
              </tr>
            </thead>
            <tbody>
              {preview.impacts.map((change) => (
                <tr key={change.id}>
                  <th scope="row">{change.name}</th>
                  <td>{change.before}</td>
                  <td>{change.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <LiftOutlook view={preview} />
        {error && <p role="alert">{error}</p>}
        <div className="split">
          <Button variant="pale" onClick={back}>
            返回调整
          </Button>
          <Button
            onClick={(event) => {
              try {
                const op = preview.confirm(g.w);
                const panel = event.currentTarget.closest(".lift-editor");
                const old = g.w;
                g.apply(preview.label, [op]);
                if (g.w === old) throw Error(g.error || "未能提交。");
                revealObjective(panel?.querySelector(".lift-objective"));
              } catch (err) {
                say(err instanceof Error ? err.message : "请重新预演。");
              }
            }}
          >
            确认传动
          </Button>
        </div>
      </div>
    );
  }
  if (!inputs.length)
    return (
      <p>
        先给另一件造物装一组随风转动的前转轴，或在「能力与库存」添加「提供电量」。升降台不能彼此驱动。
      </p>
    );
  return (
    <>
      <label>
        动力
        <select
          aria-label="选择动力"
          value={supply ? key : ""}
          onChange={(ev) => {
            pick(ev.target.value);
            say("");
          }}
        >
          <option value="">请选择</option>
          {inputs.map((m) => (
            <option value={motorKey(m)} key={motorKey(m)}>
              {one(g.w, m.id)?.name} · {m.kind === "wheel" ? "风轮" : "电池"} · {m.id}
            </option>
          ))}
        </select>
      </label>
      <label>
        质量 kg
        <input
          className="field"
          aria-label="升降质量"
          min=".1"
          max="100"
          type="number"
          step=".1"
          value={amount}
          onChange={(ev) => weigh(ev.target.value)}
        />
      </label>
      <label>
        传动比
        <select
          aria-label="传动比"
          value={gear}
          onChange={(ev) => gearTo(+ev.target.value as 1 | 2 | 4)}
        >
          <option value={1}>1 倍 · 直连</option>
          <option value={2}>2 倍 · 省力</option>
          <option value={4}>4 倍 · 更省力</option>
        </select>
      </label>
      <details>
        <summary>摩擦与行程</summary>
        <label>
          摩擦系数
          <input
            className="field"
            aria-label="摩擦系数"
            type="number"
            min="0"
            max="1"
            step=".05"
            value={friction}
            onChange={(ev) => drag(ev.target.value)}
          />
        </label>
        <label>
          行程 m
          <input
            className="field"
            aria-label="最大行程"
            type="number"
            min=".5"
            max="4"
            step=".1"
            value={limit}
            onChange={(ev) => raise(ev.target.value)}
          />
        </label>
      </details>
      <p>传动比越大，能带动的重量越大，速度上限越低。改变质量和摩擦会修改这件造物的物理属性。</p>
      {error && <p role="alert">{error}</p>}
      <Button
        wide
        disabled={!setup || !amount || !limit || !friction}
        onClick={() => {
          if (!setup) return;
          try {
            g.pause();
            say("");
            set(projectLift(g.w, g.library, e, setup, () => g.book.goal));
          } catch (err) {
            say(err instanceof Error ? err.message : "请检查设置。");
          }
        }}
      >
        预演传动
      </Button>
    </>
  );
}
function Ledger({ g, e }: Props) {
  const r = e.hoist?.last;
  if (!r) return <p>走 1 分钟或播放，观察升降和实际用量。</p>;
  const event = g.w.history.find((t) => t.no === r.event && t.actors.includes(e.id));
  const source =
    event &&
    g.w.history.find(
      (t) =>
        t.no === event.parents[0] && t.source === "nature" && t.actors[0] === e.hoist?.control.source.id,
    );
  return (
    <>
      <div className="lift-bill">
        <b>
          最近变化 {clock(r.at)} · {motionLabels[r.result]}
        </b>
        <p>
          {decimal(r.from)} → {decimal(r.to)} m{" "}
          {r.obstacle ? " · " + (one(g.w, r.obstacle)?.name ?? r.obstacle) : ""} · 势能{" "}
          {decimal(r.mass * gravity * r.to)} J
        </p>
        <div className="lift-meters">
          {(
            [
              ["分到", r.available],
              ["消耗", r.used],
              ["势能变化", r.stored],
              ["损耗", r.loss],
            ] as const
          ).map(([name, n]) => (
            <span key={name}>
              {name}
              <b>{decimal(n)} J</b>
            </span>
          ))}
        </div>
        {source && <p>{source.why}</p>}
        {r.result === "heavy" && <p>{event?.why}拉不动。试试更大的传动比，或减轻负载。</p>}
        {r.result === "contact" && <p>已制动。移开阻挡后可以继续。</p>}
        {r.result === "far" && <p>将两件造物移到 5 米以内。</p>}
        {event && (
          <button className="link" onClick={() => g.seen(r.event)}>
            查看这笔足迹
          </button>
        )}
      </div>
    </>
  );
}
export function LiftEditor({ g, e }: Props) {
  const h = e.hoist;
  const [remove, check] = useState(false);
  const [editing, show] = useState(false);
  const toggle = (ev: React.SyntheticEvent<HTMLDetailsElement>) => {
    if (ev.target === ev.currentTarget) show(ev.currentTarget.open);
  };
  if (!h)
    return (
      <details className="paper lift-editor" onToggle={toggle}>
        <summary>安装升降台</summary>
        <p>连接动力，沿竖直方向升降。预演不会移动或耗能。</p>
        <Settings key={e.id} e={e} g={g} editing={editing} />
      </details>
    );
  const c = h.control,
    src = c.source,
    p = currentMotor(g.w, src);
  const live = !!p,
    wind = sky(g.w).wind;
  const peers = g.w.entities.filter((q) => q !== e && q.hoist && sameMotor(q.hoist.control.source, src));
  const command = (label: string, d: Partial<DriveSetup>) =>
    g.apply(e.name + " · " + label, [driveCommand(e, d)]);
  const goal = g.book.goal;
  const watching = goal && observesLift(goal, e);
  return (
    <section className="paper lift-editor" aria-label="升降台">
      <div className="split">
        <b>
          <Cog size={16} /> 升降台 · {(watching ? goalHeight(g.w, e) : levelOf(e)).toFixed(2)} /{" "}
          {c.limit} m
        </b>
        <span>{!live ? "待重接" : c.engaged ? "已接轴" : "已断轴"}</span>
      </div>
      <progress value={Math.max(0, levelOf(e))} max={c.limit} aria-label="升降行程" />
      {watching ? (
        <LiftObjective g={g} goal={goal} />
      ) : (
        <p>
          {levelOf(e) > c.limit + 1e-8
            ? "高于设定行程，下降后再启动。"
            : levelOf(e) >= c.limit - 1e-8
              ? "到顶了。试试把动力分给另一座升降台。"
              : "把 " +
                e.data.mass +
                " kg 的物件抬到 " +
                c.limit +
                " m。" +
                (motors(g.w).some((m) => m.kind === "wheel")
                  ? "试试让升降台不用电池。"
                  : "先预演，看看用多少电。")}{" "}
        </p>
      )}
      <div className="lift-controls">
        {!g.speed && (
          <Button variant="pale" onClick={() => void g.stepMinute()}>
            <StepForward size={15} />走 1 分钟
          </Button>
        )}
        <Button onClick={() => (g.speed ? g.pause() : g.play(1))}>
          {g.speed ? <Pause size={15} /> : <Play size={15} />}
          {g.speed ? "暂停观察" : "播放观察"}
        </Button>
      </div>
      <div role="group" aria-label="升降方向" className="options">
        {(["raise", "hold", "lower"] as const).map((d, i) => (
          <button
            type="button"
            key={d}
            aria-pressed={c.direction === d}
            disabled={d !== "hold" && !live}
            onClick={() => {
              if (c.direction !== d) command(["上升", "制动", "下降"][i], { direction: d });
            }}
          >
            {["上升", "制动", "下降"][i]}
          </button>
        ))}
      </div>
      <div className="split">
        <span>
          {live ? p?.name : "原动力端不可用"} · {c.gear} 倍
          {p && src.kind === "battery"
            ? " · 余 " + p.port?.profile.stock.find((s) => s.key === "battery")?.amount + " 份"
            : ""}
        </span>
        <Button
          variant="pale"
          disabled={!live && !c.engaged}
          onClick={() => command(c.engaged ? "断轴" : "接回转轴", { engaged: !c.engaged })}
        >
          {c.engaged ? "断轴" : "接回转轴"}
        </Button>
      </div>
      {src.kind === "wheel" && (
        <div className="split">
          <span>全岛风力 {decimal(wind)}</span>
          <Button
            variant="pale"
            onClick={() => g.apply("全岛风力", [{ op: "env", data: { wind: wind > 0 ? 0 : 0.8 } }])}
          >
            {wind > 0 ? "停风" : "起风至 0.8"}
          </Button>
        </div>
      )}
      <details onToggle={toggle}>
        <summary>调整动力、质量和传动比</summary>
        <Settings key={h.binding + "/" + h.revision} e={e} g={g} editing={editing} />
      </details>
      <Ledger g={g} e={e} />
      {live && !!peers.length && (
        <div className="lift-peers">
          <small>连接到同一动力端</small>
          {peers.map((q) => (
            <Button key={q.id} variant="pale" wide onClick={() => g.select(q.id)}>
              {q.name} · {levelOf(q).toFixed(2)} m · 查看
            </Button>
          ))}
        </div>
      )}
      <details>
        <summary>工作原理与拆卸</summary>
        <p>
          风轮按当前风力供能，电池每份 6
          J。同一动力端的可运行负载分享当分钟的供给。上升将能量存进重力势能，下降由制动消耗，不回充。手动放置和修改重量另计。数据保留三位小数。
        </p>
        <p>断轴、制动和拆卸都保留当前高度。拆卸保留物体质量与摩擦。</p>
        {remove ? (
          <div className="split">
            <Button variant="pale" onClick={() => check(false)}>
              取消
            </Button>
            <Button variant="danger" onClick={() => g.apply("拆卸升降台", [liftChange(e)])}>
              确认拆卸
            </Button>
          </div>
        ) : (
          <Button variant="pale" wide onClick={() => check(true)}>
            拆卸升降台
          </Button>
        )}
      </details>
    </section>
  );
}
