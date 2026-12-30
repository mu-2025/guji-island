import { lite } from "../edition";
import {
  ArrowRight,
  BookOpen,
  Feather,
  GitBranch,
  HelpCircle,
  Leaf,
  MessageCircle,
  PawPrint,
  Sunrise,
  Move,
  Scaling,
  Palette,
  MoveVertical,
  MousePointer2,
  LockKeyhole,
  Eye,
} from "lucide-react";
import { useState } from "react";
import type { Game } from "../engine/game";
import { rows } from "../engine/records";
import { type Trace, one, stamp, clock, dayNo } from "../engine/types";
import { Back, Chevron, gotoInput, section } from "./Atlas";
import { Contrast } from "./Learning";
import { Listen } from "./Reader";
const types = {
  player: "你的创造",
  guji: "咕叽",
  nature: "生态",
  law: "法则",
  system: "提醒",
};
const eventIcons = {
  player: Feather,
  guji: PawPrint,
  nature: Leaf,
  law: BookOpen,
  system: HelpCircle,
};
const operationIcons = {
  size: Scaling,
  move: Move,
  height: MoveVertical,
  paint: Palette,
  lock: LockKeyhole,
  visibility: Eye,
  other: MousePointer2,
};
function EventCard({
  t,
  g,
  count = 1,
  dated = true,
}: {
  t: Trace;
  g: Game;
  count?: number;
  dated?: boolean;
}) {
  if (t.operation) {
    const Icon = operationIcons[t.operation] ?? MousePointer2;
    const color = t.operation === "paint" ? t.title.match(/#[0-9a-f]{6}$/i)?.[0] : undefined;
    return (
      <button className="operation-line" onClick={() => g.seen(t.no)} data-tip={t.title}>
        <time>
          {dated ? "第" + dayNo(t.time) + "天 " : ""}
          {clock(t.time)}
        </time>
        <Icon size={15} />
        <span>{color ? t.title.slice(0, -7) : t.title}</span>
        {color && <i style={{ background: color }} aria-label={color} />}
        {count > 1 && <small>×{count}</small>}
      </button>
    );
  }
  const Icon = eventIcons[t.source];
  return (
    <button className="event-card row" onClick={() => g.seen(t.no)}>
      <i className={"emblem " + t.source}>
        <Icon size={17} />
      </i>
      <div>
        <small>
          {stamp(t.time)} · {types[t.source]}
        </small>
        <b>{t.title}</b>
      </div>
      <Chevron />
    </button>
  );
}
function Dawn({ g }: { g: Game }) {
  const base = g.snapshots.find((t) => t.key === g.reportKey);
  if (!base) return null;
  const origin = base.world;
  const now = g.w;
  const newcomers = now.entities.filter((e) => !one(origin, e.id));
  const missing = origin.entities.filter((e) => !one(now, e.id));
  const log = now.history.filter((i) => i.no > origin.serial);
  const first = log.find((e) => e.source === "guji");
  const laws = now.laws
    .map((l) => ({
      name: l.title,
      count: l.count - (origin.laws.find((p) => p.id === l.id)?.count || 0),
    }))
    .filter((l) => l.count > 0);
  const yieldOf = (w: typeof now) => w.entities.reduce((s, e) => s + (+e.data.fruit || 0), 0);
  return (
    <div className="paper diary">
      <div className="split">
        <h3>清晨手记</h3>
        <Sunrise size={21} />
      </div>
      <small>
        {stamp(base.time)} → {stamp(now.minute)}
      </small>
      <div className="diary-count">
        <b>新增 {newcomers.length}</b>
        <b>离开 {missing.length}</b>
        <b>
          果实 {yieldOf(origin)} → {yieldOf(now)}
        </b>
      </div>
      {laws.map((l, i) => (
        <p key={i}>
          {l.name} · 触发 {l.count} 次
        </p>
      ))}
      {newcomers.length > 0 && (
        <div className="pills">
          {newcomers.slice(0, 6).map((e) => (
            <button key={e.id} onClick={() => g.select(e.id, true)}>
              {e.name}
            </button>
          ))}
        </div>
      )}
      {first && (
        <button className="link" onClick={() => g.seen(first.no)}>
          咕叽的发现 · {first.title}
          <Chevron />
        </button>
      )}
      <div className="split">
        <button
          className="link"
          onClick={() => void g.create(now.name + " · 另一种可能", origin.mode, base)}
        >
          <GitBranch size={15} />
          回到出发时刻并分支
        </button>
      </div>
    </div>
  );
}
export function Events({ g }: { g: Game }) {
  const [type, filter] = useState(g.operationsOnly ? "operation" : "");
  const manual = type === "operation";
  const data = rows(
    manual
      ? (g.w.operations ?? []).slice().reverse()
      : g.w.history.filter((e) => !type || (!e.operation && e.source === type)).reverse(),
  );
  return (
    <>
      {!manual && <Dawn g={g} />}
      <div className="options">
        {[
          ["", "全部"],
          ["law", "法则"],
          ["nature", "生态"],
          ["guji", "咕叽"],
          ["player", "我"],
          ["operation", "操作"],
        ].map(([k, label]) => (
          <button key={k} aria-pressed={type === k} onClick={() => filter(k)}>
            {label}
          </button>
        ))}
      </div>
      {data.length === 0 ? (
        <p>
          {manual
            ? "这里会记下你亲手移动、调色和调整大小的操作。"
            : "还没有足迹。试着让时间快进，或给岛上添一位新邻居。"}
        </p>
      ) : (
        !manual && <small>点一件事，看看它为什么发生。</small>
      )}
      <div className="list">
        {data.map(({ entry: t, count }, index) => (
          <div key={t.no}>
            {manual && (!index || dayNo(data[index - 1].entry.time) !== dayNo(t.time)) && (
              <h3 className="operation-day">第 {dayNo(t.time)} 天</h3>
            )}
            <EventCard t={t} count={count} g={g} dated={!manual} />
          </div>
        ))}
      </div>
    </>
  );
}
export function TracePanel({ g }: { g: Game }) {
  const t = g.w.history.find((x) => x.no === g.event) ?? g.w.operations?.find((x) => x.no === g.event);
  if (!t)
    return (
      <>
        <Back text="全部足迹" fire={() => g.panel("events")} />
        <p>这条足迹已超出最近 180 条记录。</p>
      </>
    );
  const parents = g.w.history.filter((x) => t.parents.includes(x.no)).reverse();
  const next = g.w.history.filter((x) => x.parents.includes(t.no)).slice(0, 5);
  const rule = g.w.laws.find((l) => l.id === t.rule);
  const entry =
    t.source === "player"
      ? g.w.archive.findLast((a) => a.time === t.time && a.request.startsWith(t.why))
      : undefined;
  return (
    <>
      <Back text={t.operation ? "操作记录" : "全部足迹"} fire={() => g.panel("events", !!t.operation)} />
      <div className="trace-meta">
        <small>
          {stamp(t.time)} · {t.operation ? "手动操作" : types[t.source]}
        </small>
        <h2>{t.title}</h2>
      </div>
      {!t.operation && (
        <>
          <div className="split">
            <p lang="en">{t.en}</p>
            <Listen g={g} text={t.en} label="听这条足迹" />
          </div>
          <div className="paper">
            <b>{t.source === "player" ? "你说的话" : "为什么会这样"}</b>
            <p>{entry?.request || t.why}</p>
            {entry?.coach && <Contrast g={g} coaching={entry.coach} />}
            {rule && t.source === "law" && (
              <Listen g={g} text={rule.en}>
                听法则
              </Listen>
            )}
            {!!rule && (
              <button className="link" onClick={() => g.panel("laws")}>
                <BookOpen size={15} />
                {rule.title}
                <Chevron />
              </button>
            )}
          </div>
        </>
      )}
      {!!t.facts?.length && (
        <div className="facts">
          <b>触发时的变化</b>
          {t.facts.map((x, i) => (
            <span key={i}>{x}</span>
          ))}
        </div>
      )}
      <div className="pills">
        {t.actors.map((id) => {
          const e = one(g.w, id);
          return (
            e && (
              <button key={id} onClick={() => g.select(id, true)}>
                {e.name}
              </button>
            )
          );
        })}
      </div>
      {!lite && !t.operation && (
        <button className="action wide" onClick={() => gotoInput(g, "Why did this happen? " + t.en)}>
          <MessageCircle size={16} />
          继续问咕叽
          <ArrowRight size={16} />
        </button>
      )}
      {parents.length > 0 && section("相关的先前事件")}
      {parents.map((e) => (
        <EventCard t={e} g={g} key={e.no} />
      ))}
      {next.length > 0 && section("之后发生的事")}
      {next.map((e) => (
        <EventCard t={e} g={g} key={e.no} />
      ))}
    </>
  );
}
