import { useLayoutEffect, useRef, useState } from "react";
import { useLayoutMode } from "../layout-mode";
import {
  ArrowLeft,
  ArrowUpDown,
  AlertTriangle,
  Footprints,
  Cat,
  Rabbit,
  Lightbulb,
  Snowflake,
  Zap,
  Trees,
  Flower2,
  House,
  Bird,
  Droplets,
  Diamond,
  Box,
  Scan,
  Play,
  Pause,
  StepForward,
  Grid2X2,
  LocateFixed,
  Moon,
  Sun,
  Fish,
  Mountain,
  type LucideIcon,
} from "lucide-react";
import type { Game } from "../engine/game";
import { type Entity, type Point, type World, stamp, skies } from "../engine/types";
import {
  readFrame,
  readObject,
  objectTrail,
  navigationOverlay,
  type ObjectView,
} from "../engine/observation";
import { Button } from "./primitives/functional";
import { testName } from "./RelationWorkshop";
import { IslandGoalPanel } from "./IslandGoals";
import { ResourceEntry } from "./ResourceAnalysis";
import { deadline } from "../engine/relations";
import type { Test } from "../engine/living/programs";
import "./overview.css";

type Frame = ReturnType<typeof readFrame>;
const icon = (m: ObjectView): LucideIcon => {
  if (m.hoist) return ArrowUpDown;
  if (m.wire === "lit") return Lightbulb;
  if (m.wire === "source") return Zap;
  if (m.wire === "chilled") return Snowflake;
  if (m.kind === "isle") return Mountain;
  if (m.kind === "gem") return Diamond;
  if (m.kind === "pool") return Droplets;
  if (m.kind === "petals") return Flower2;
  if (m.action === "游泳") return Fish;
  return { plant: Trees, wing: Bird, companion: Cat, object: Box, shelter: House, walker: Rabbit }[
    m.role
  ];
};
const details = (m: ObjectView) => [m.name, m.action, ...m.issue, ...m.facts].join(" · ");
function Island({
  frame,
  selected,
  overlay,
  choose,
}: {
  frame: Frame;
  selected?: ObjectView;
  overlay?: ReturnType<typeof navigationOverlay>;
  choose: (id: string) => void;
}) {
  const { coast, items } = frame;
  const small = useLayoutMode() === "portrait";
  const extent = Math.max(
    6,
    ...items.map((e) => Math.max(Math.abs(e.x), Math.abs(e.z)) + Math.min(2.6, e.radius)),
    ...coast.islets.map((e) => Math.max(Math.abs(e.x), Math.abs(e.z)) + e.radius),
  );
  const unit = 295 / extent;
  const path = (p: Point) => (p.x * unit).toFixed(2) + "," + (p.z * unit).toFixed(2);
  const walk = coast.points.map((p) => path(p.walk)).join(" ");
  const sand = coast.points.map((p) => path(p.shore)).join(" ");
  const reach = overlay ? overlay.unit * unit : 0;
  const cells = (seen: boolean) =>
    overlay?.cells
      .filter((p) => p.seen === seen)
      .map(
        (p) =>
          "M" +
          path(p) +
          "m-" +
          reach / 2 +
          ",-" +
          reach / 2 +
          "h" +
          reach +
          "v" +
          reach +
          "h-" +
          reach +
          "Z",
      )
      .join("");
  const target = items.find((e) => e.id === selected?.target);
  const paint = (m: ObjectView) => {
    const focus = m.id === selected?.id;
    const r = (focus ? 26 : items.length > 40 ? 12 : items.length > 20 ? 16 : 21) * (small ? 1.35 : 1);
    const Icon = icon(m);
    return (
      <g
        key={m.id}
        className={
          "island-mark mark-" +
          m.role +
          (m.wire ? " mark-device" : "") +
          (m.status ? " mark-powered" : "")
        }
        data-item={m.id}
        data-x={m.x}
        data-z={m.z}
        transform={"translate(" + path(m) + ")"}
        role="button"
        tabIndex={0}
        aria-label={details(m)}
        aria-pressed={focus}
        onClick={() => choose(m.id)}
        onKeyDown={(ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            choose(m.id);
          }
        }}
      >
        <title>{details(m)}</title>
        <circle r={r + 8} fill="transparent" />
        {m.status && <circle r={r + 12} fill="#fff7a4" fillOpacity=".55" />}
        {focus && <circle r={r + 6} fill="none" stroke="var(--ink)" strokeWidth={3.5} />}
        {["walker", "companion", "wing"].includes(m.role) && (
          <path
            d={"M-8 " + r + "l8 14 8 -14Z"}
            transform={"rotate(" + (-m.facing * 180) / Math.PI + ")"}
            fill="#243e4d"
            stroke="#fff"
            strokeWidth="2"
          />
        )}
        <circle cy={3} r={r} fill="#243f42" opacity=".21" />
        <circle className="mark-body" r={r} stroke="#fffdf4" strokeWidth={3} />
        <Icon
          x={-r * 0.61}
          y={-r * 0.61}
          width={r * 1.22}
          height={r * 1.22}
          strokeWidth={2.2}
          aria-hidden="true"
        />
        {!!m.issue.length && (
          <g transform={"translate(" + r * 0.82 + " " + -r * 0.82 + ")"}>
            <circle r={11} fill="#a93722" stroke="white" strokeWidth={2} />
            <text textAnchor="middle" y={6} fill="white" fontWeight={800} fontSize={17}>
              !
            </text>
          </g>
        )}
      </g>
    );
  };
  const text = Array.from(selected?.name ?? "")
      .slice(0, 12)
      .join(""),
    font = small ? 25 : 18,
    width = Math.max(72, Array.from(text).length * (font + 1) + 26);
  const layers = selected ? [...items.filter((m) => m !== selected), selected] : items;
  const labelX = selected && Math.max(-315 + width / 2, Math.min(315 - width / 2, selected.x * unit));
  const gap = small ? 74 : 56;
  const labelY =
    selected &&
    [selected.z * unit - gap, selected.z * unit + gap]
      .filter((z) => Math.abs(z) < 289)
      .sort((a, b) => {
        const count = (z: number) =>
          items.filter(
            (m) =>
              m !== selected &&
              Math.abs(m.x * unit - labelX!) < width / 2 + 24 &&
              Math.abs(m.z * unit - z) < font + 26,
          ).length;
        return count(a) - count(b);
      })[0];
  return (
    <svg
      className="island-plan"
      viewBox="-320 -320 640 640"
      role="group"
      aria-label="俯视岛屿，点选造物"
    >
      {frame.mode === "island" && (
        <>
          <polygon
            points={sand}
            stroke="#f7ffff"
            strokeOpacity=".35"
            fill="none"
            strokeWidth="42"
            strokeLinejoin="round"
          />
          <polygon
            points={sand}
            stroke="#f0ffff"
            fill="#ffe2a2"
            strokeWidth="6"
            strokeLinejoin="round"
          />
          <polygon
            points={walk}
            stroke="#68a568"
            fill="#abd974"
            strokeWidth="12"
            strokeLinejoin="round"
            className="chart-land"
          />
          {coast.islets.map((s) => (
            <circle
              key={s.id}
              cx={s.x * unit}
              cy={s.z * unit}
              r={s.radius * unit}
              fill="#b1dc87"
              className="chart-land"
              stroke="#ffdf9b"
              strokeWidth={11}
              fillOpacity={s.visible ? 1 : 0.3}
              strokeDasharray={s.visible ? undefined : "6 5"}
            />
          ))}
        </>
      )}
      {frame.mode === "blank" && (
        <polygon points={walk} stroke="#789b98" fill="#fffdf5" strokeWidth="2" strokeDasharray="8 7" />
      )}
      {overlay && (
        <g strokeWidth={1.4}>
          <path d={cells(false)} fill="#f9fff9" fillOpacity=".43" stroke="#447e6d" strokeOpacity=".42" />
          <path d={cells(true)} fill="#b7f4fc" fillOpacity=".9" stroke="#187187" strokeOpacity=".68" />
        </g>
      )}
      {selected && target && (
        <line
          x1={selected.x * unit}
          y1={selected.z * unit}
          x2={target.x * unit}
          y2={target.z * unit}
          stroke="#234857"
          strokeDasharray="8 6"
          strokeWidth={3}
          strokeLinecap="round"
        />
      )}
      {selected?.shade && (
        <circle
          cx={selected.x * unit}
          cy={selected.z * unit}
          r={selected.shade * unit}
          fill="#245c5d"
          fillOpacity=".17"
          stroke="#194943"
          strokeDasharray="4 5"
          strokeWidth={2}
        />
      )}
      {layers.map(paint)}
      {selected && (
        <g pointerEvents="none" transform={"translate(" + labelX + " " + labelY + ")"}>
          <rect
            x={-width / 2}
            y={-font / 2 - 7}
            width={width}
            height={font + 14}
            rx="14"
            fill="#153f3d"
          />
          <text y={font / 3} fill="#fffdf4" textAnchor="middle" fontWeight="700" fontSize={font}>
            {text}
          </text>
        </g>
      )}
    </svg>
  );
}
const missing = {
  empty: "还没有可核对的足迹。",
  missing: "较早记录缺失。",
  cycle: "前因重复，已停止追溯。",
  limit: "其余前因已折叠。",
  unknown: "这一步没有更多已核实的前因。",
};
function RuleNote({ w, id }: { w: World; id: string }) {
  const p = w.programs?.find((p) => p.id === id);
  if (!p) return null;
  const c = p.spec;
  const describe = (t: Test) => {
    if (!t.read.endsWith(".outsideShelter")) return testName(t);
    const id = t.read.split(".")[0];
    return (w.entities.find((e) => e.id === id)?.name ?? id) + (t.value ? "在外" : "已回家");
  };
  return (
    <details className="overview-rule">
      <summary>查看当前设置 · {p.name}</summary>
      <p>
        {p.on ? "启用" : "停用"} · {c.when?.map(describe).join(c.any ? " 或 " : " 且 ") || "始终"}
        {c.unless?.length ? "，除非" + c.unless.map(describe).join(" 且 ") : ""}
      </p>
      <p>
        优先级 {c.priority ?? 0} · {deadline(c)}
      </p>
    </details>
  );
}
function Trail({ w, item, open }: { w: World; item: ObjectView; open?: (no: number) => void }) {
  const entries = objectTrail(w, item);
  return (
    <div className="observation-trail">
      {entries.map((t, i) =>
        t.kind === "entry" ? (
          <div key={t.no} className="observation-event" data-event={t.no}>
            <small>
              {stamp(t.minute)}　#{t.no}
              {i === 0 && t.minute === w.minute - 1 && item.wire && item.wire !== "source"
                ? " · 上一分钟"
                : ""}
              {t.ruleName ? " · " + t.ruleName : ""}
            </small>
            <b>{t.title}</b>
            <p>{t.why}</p>
            {t.rule && <RuleNote w={w} id={t.rule} />}
            {open && i === 0 && (
              <Button variant="pale" onClick={() => open(t.no)}>
                <Footprints size={15} />
                查看这条足迹
              </Button>
            )}
          </div>
        ) : (
          <p key={t.kind + i}>{missing[t.kind]}</p>
        ),
      )}
    </div>
  );
}
function Body({ item }: { item: ObjectView }) {
  const { ground } = item;
  return (
    <>
      <div className="observation-facts">
        {[
          ...item.issue,
          ...item.facts.filter(
            (f) => !item.issue.some((v) => v.endsWith("停机")) || !f.endsWith("未运行"),
          ),
        ].map((fact, i) => (
          <span key={i} data-alert={i < item.issue.length}>
            {fact}
          </span>
        ))}
      </div>
      {item.reason && <p>{item.reason}</p>}
      <small className="observation-position">
        X {item.x.toFixed(2)}　Z {item.z.toFixed(2)}　高度 {item.y.toFixed(2)} ·{" "}
        {ground.cell < 0 ? "导航网格外" : ground.land ? "陆地范围" : "陆地范围外"}
      </small>
    </>
  );
}
export function Observation({ g, e }: { g: Game; e: Entity }) {
  const item = readObject(g.w, e, g.library);
  return (
    <details className="paper object-observation" open={g.fromOverview || undefined}>
      <summary>状态与足迹 · {stamp(g.w.minute)}</summary>
      <Body item={item} />
      <ResourceEntry g={g} entity={e} />
      <Button wide variant="pale" onClick={() => g.openOverview()}>
        <Scan size={15} />
        俯视这座岛
      </Button>
      <Trail w={g.w} item={item} open={(n) => g.seen(n)} />
    </details>
  );
}
export function Overview({ g }: { g: Game }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const snapshot = g.overviewAt;
  const w = snapshot?.world ?? g.w;
  const [grid, toggle] = useState(false);
  const [id, select] = useState<string | undefined>(snapshot ? undefined : g.selected);
  const frame = readFrame(w, g.library);
  const issues = frame.items.filter((item) => item.issue.length);
  const item = frame.items.find((m) => m.id === id) ?? issues[0] ?? frame.items[0];
  const target = item && frame.items.find((m) => m.id === item.target);
  const nearby =
    item && item.ground.cell >= 0
      ? frame.items.filter((m) => m !== item && m.ground.cell === item.ground.cell)
      : [];
  const overlay = grid ? navigationOverlay(w, g.library, item?.id ?? "") : undefined;
  const panel = useRef<HTMLDivElement>(null);
  function choose(id: string) {
    select(id);
    panel.current?.scrollTo(0, 0);
  }
  return (
    <dialog
      className="overview"
      aria-label="岛屿俯视图"
      ref={ref}
      onCancel={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        g.leaveOverview();
      }}
    >
      <header>
        <Button variant="pale" onClick={() => g.leaveOverview()}>
          <ArrowLeft size={17} />
          {snapshot ? "返回时光" : "回到三维"}
        </Button>
        <h2>{w.name}</h2>
        <div className="overview-clock">
          {frame.night ? <Moon size={18} /> : <Sun size={18} />} {stamp(frame.minute)}
        </div>
        {snapshot ? (
          <b>快照 · 只读</b>
        ) : g.arriving ? (
          <b role="status">等待小岛载入</b>
        ) : (
          <div className="observation-speed">
            <Button variant="pale" disabled={!!g.speed} onClick={() => void g.stepMinute()}>
              <StepForward size={16} />走 1 分钟
            </Button>
            <Button onClick={() => (g.speed ? g.pause() : g.play(1))}>
              {g.speed ? <Pause size={16} /> : <Play size={16} />}
              {g.speed ? "暂停观察" : "播放观察"}
            </Button>
          </div>
        )}
      </header>
      <div className="overview-layout">
        <div
          className={
            "overview-map" +
            (frame.night ? " overview-night" : "") +
            (frame.mode === "blank" ? " overview-blank" : "")
          }
        >
          <Island frame={frame} selected={item} overlay={overlay} choose={choose} />
          <span className="overview-weather">
            {skies[frame.weather.weather]}　{frame.weather.temperature}°C
          </span>
          <Button
            variant="pale"
            className="overview-grid"
            aria-pressed={grid}
            onClick={() => toggle(!grid)}
          >
            <Grid2X2 size={16} />
            {grid ? "隐藏导航" : "显示导航"}
          </Button>
          <div className="overview-key">
            {grid
              ? "方格可通行" + (overlay?.sight ? " · 蓝框在视野内" : "") + " · 每格 " + overlay?.unit
              : "箭头指朝向" + (target ? " · 虚线连到目标" : "") + " · 点标记看状态"}
          </div>
        </div>
        <div className="overview-side" ref={panel}>
          {!snapshot && <IslandGoalPanel g={g} overview />}
          <div className="overview-issues">
            <b>
              <AlertTriangle size={16} />
              需留意 · {issues.length}
            </b>
            {issues.length ? (
              <div>
                {issues.map((i) => (
                  <button
                    type="button"
                    key={i.id}
                    aria-pressed={item?.id === i.id}
                    onClick={() => choose(i.id)}
                  >
                    {i.name} · {i.issue[0]}
                  </button>
                ))}
              </div>
            ) : (
              <small>暂无停机、严重饥饿或危险提示</small>
            )}
          </div>
          {item ? (
            <section>
              <label className="overview-pick">
                岛上造物 · {frame.items.length} 件
                <select
                  value={item.id}
                  aria-label="选择观察对象"
                  onChange={(ev) => choose(ev.target.value)}
                >
                  {frame.items.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.id}
                    </option>
                  ))}
                </select>
              </label>
              <div className="overview-status">
                <b>{item.name}</b>
                <span>
                  {item.hoist
                    ? "升降台"
                    : item.wire
                      ? { lit: "照明设备", chilled: "冷藏设备", source: "供电设备" }[item.wire]
                      : item.action}
                </span>
              </div>
              <Body item={item} />
              {nearby.length > 0 && (
                <div className="overview-near">
                  同一格里还有{" "}
                  {nearby.map((q) => (
                    <button key={q.id} type="button" onClick={() => choose(q.id)}>
                      {q.name}
                    </button>
                  ))}
                </div>
              )}
              {target && (
                <Button wide variant="pale" onClick={() => choose(target.id)}>
                  {item.hoist ? "动力端" : "目标"} · {target.name}
                </Button>
              )}
              {!snapshot && (
                <Button wide onClick={() => g.leaveOverview(item.id)}>
                  <LocateFixed size={17} />
                  在三维中定位
                </Button>
              )}
              <h3>最近足迹与前因</h3>
              <Trail
                item={item}
                w={w}
                open={
                  snapshot
                    ? undefined
                    : (n) => {
                        g.leaveOverview();
                        g.seen(n);
                      }
                }
              />
            </section>
          ) : (
            <p>当前没有可见的造物。</p>
          )}
          {g.error && <p role="alert">{g.error}</p>}
        </div>
      </div>
    </dialog>
  );
}
