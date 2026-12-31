import { Button } from "./primitives/functional";
import { lite } from "../edition";
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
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
  Search,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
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
function Mark({ text, needle }: { text: string; needle: string }) {
  if (!needle) return <>{text}</>;
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let start = 0;
  let at = lower.indexOf(needle);
  while (at !== -1) {
    if (at > start) parts.push(text.slice(start, at));
    parts.push(
      <mark key={at} className="event-mark">
        {text.slice(at, at + needle.length)}
      </mark>,
    );
    start = at + needle.length;
    at = lower.indexOf(needle, start);
  }
  if (!parts.length) return <>{text}</>;
  parts.push(text.slice(start));
  return <>{parts}</>;
}
function snippet(text: string, needle: string) {
  const at = text.toLowerCase().indexOf(needle);
  if (at < 0) return text;
  const start = Math.max(0, at - 24);
  const end = Math.min(text.length, at + needle.length + 36);
  return (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
}
function EventCard({
  t,
  g,
  count = 1,
  dated = true,
  needle = "",
}: {
  t: Trace;
  g: Game;
  count?: number;
  dated?: boolean;
  needle?: string;
}) {
  if (t.operation) {
    const Icon = operationIcons[t.operation] ?? MousePointer2;
    const color = t.operation === "paint" ? t.title.match(/#[0-9a-f]{6}$/i)?.[0] : undefined;
    const label = color ? t.title.slice(0, -7) : t.title;
    return (
      <button className="operation-line" onClick={() => g.seen(t.no)} data-tip={t.title}>
        <time>
          {dated ? "第" + dayNo(t.time) + "天 " : ""}
          {clock(t.time)}
        </time>
        <Icon size={15} />
        <span>
          <Mark text={label} needle={needle} />
        </span>
        {color && <i style={{ background: color }} aria-label={color} />}
        {count > 1 && <small>×{count}</small>}
      </button>
    );
  }
  const Icon = eventIcons[t.source];
  const names = t.actors.map((id) => one(g.w, id)?.name ?? "").join(" ");
  const extra =
    needle && !t.title.toLowerCase().includes(needle)
      ? [t.en, t.why, names].find((text) => text?.toLowerCase().includes(needle))
      : undefined;
  return (
    <button className="event-card row" onClick={() => g.seen(t.no)}>
      <i className={"emblem " + t.source}>
        <Icon size={17} />
      </i>
      <div>
        <small>
          {dated ? stamp(t.time) : clock(t.time)} · {types[t.source]}
        </small>
        <b>
          <Mark text={t.title} needle={needle} />
        </b>
        {extra && (
          <small className="event-match">
            <Mark text={snippet(extra, needle)} needle={needle} />
          </small>
        )}
      </div>
      <Chevron />
    </button>
  );
}
function matches(t: Trace, needle: string, g: Game) {
  const names = t.actors.map((id) => one(g.w, id)?.name ?? "").join(" ");
  return [t.title, t.en, t.why, names].some((text) => text?.toLowerCase().includes(needle));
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
  const [query, search] = useState("");
  const [collapsed, collapse] = useState<Set<number>>(() => new Set());
  const list = useRef<HTMLDivElement>(null);
  const manual = type === "operation";
  const needle = query.trim().toLowerCase();
  const base = manual
    ? (g.w.operations ?? []).slice().reverse()
    : g.w.history.filter((e) => !type || (!e.operation && e.source === type)).reverse();
  const data = rows(needle ? base.filter((t) => matches(t, needle, g)) : base);
  const groups: { day: number; items: typeof data }[] = [];
  for (const item of data) {
    const day = dayNo(item.entry.time);
    const last = groups.at(-1);
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  const toggleDay = (day: number) =>
    collapse((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  const jump = (day: number) => {
    collapse((prev) => {
      if (!prev.has(day)) return prev;
      const next = new Set(prev);
      next.delete(day);
      return next;
    });
    list.current?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };
  return (
    <>
      {!manual && !needle && <Dawn g={g} />}
      <div className="options">
        {[
          ["", "全部"],
          ["law", "法则"],
          ["nature", "生态"],
          ["guji", "咕叽"],
          ["player", "我"],
          ["operation", "操作"],
        ].map(([k, label]) => (
          <button
            key={k}
            aria-pressed={type === k}
            onClick={() => {
              filter(k);
              collapse(new Set());
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="search event-search">
        <Search size={15} />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            collapse(new Set());
          }}
          aria-label="搜索足迹"
          placeholder="搜索标题、描述或角色名"
        />
      </label>
      {data.length === 0 ? (
        <p>
          {needle
            ? "没有找到匹配的足迹。"
            : manual
              ? "这里会记下你亲手移动、调色和调整大小的操作。"
              : "还没有足迹。试着让时间快进，或给岛上添一位新邻居。"}
        </p>
      ) : needle ? (
        <small className="event-result" role="status" aria-live="polite">
          找到 {data.length} 条足迹。
        </small>
      ) : (
        !manual && <small>点一件事，看看它为什么发生。</small>
      )}
      {groups.length > 1 && (
        <div className="day-jump">
          <span>跳到</span>
          <div className="day-jump-list">
            {groups.map(({ day }) => (
              <button key={day} type="button" aria-label={`跳到第 ${day} 天`} onClick={() => jump(day)}>
                第 {day} 天
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="list" ref={list}>
        {groups.map(({ day, items }) => {
          const closed = collapsed.has(day);
          return (
            <section key={day} data-day={day} className="day-group">
              <h3 className="day-heading">
                <button type="button" aria-expanded={!closed} onClick={() => toggleDay(day)}>
                  {closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                  第 {day} 天
                  <small>{items.length} 条</small>
                </button>
              </h3>
              {!closed &&
                items.map(({ entry: t, count }) => (
                  <EventCard key={t.no} t={t} count={count} g={g} dated={false} needle={needle} />
                ))}
            </section>
          );
        })}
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
        <Button wide onClick={() => gotoInput(g, "Why did this happen? " + t.en)}>
          <MessageCircle size={16} />
          继续问咕叽
          <ArrowRight size={16} />
        </Button>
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
