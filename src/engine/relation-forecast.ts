import type { Charge, PowerBill } from "../contracts/electricity";
import type { Output } from "../contracts/relations";
import {
  afterGoalEdit,
  afterGoalMinute,
  expectation,
  goalRows,
  readValue,
  shortfall,
  storedFreshness,
  tracking,
  type IslandGoal,
} from "./island-goals";
import { port } from "./living/electricity";
import { outside } from "./living/programs";
import { verifyRelation, type Ready } from "./relations";
import { advance, editSnapshot } from "./rules";
import { attr, clock, dayNo, num, one, visible, type Library, type World } from "./types";

export type Difference = { label: string; before: string; after: string };
export type GoalDifference = Difference & {
  requirement: string;
  beforeMet: boolean;
  afterMet: boolean;
  gap?: string;
};
export type Projection = {
  from: number;
  until: number;
  rows: Difference[];
  note: string;
  canRaise: boolean;
  goals?: GoalDifference[];
};
export type Outlook = Projection & { atGoal?: Projection };
export const windowMinutes = 30;
const statuses: Record<Charge["reason"], string> = {
  running: "工作中",
  disconnected: "未接线",
  missing: "设备不可用",
  incompatible: "能力不符",
  idle: "无需冷藏",
  paused: "已暂停",
  outage: "没有供电",
  insufficient: "供电不足",
  yielded: "未分到电",
};
type Line = { id: string; field: Output; name: string };
type Trial = {
  world: World;
  goal?: IslandGoal;
  working: Map<string, number>;
  arrived: Map<string, number>;
  bill?: PowerBill;
};

function label(w: World, id: string) {
  const e = one(w, id);
  if (!e) return id;
  return w.entities.some((q) => q.id !== id && q.name === e.name) ? e.name + " · " + id : e.name;
}
// A local projection only needs the current observation. Never carry a
// snapshot key, an earlier attempt or recorded evidence into a worker.
export function previewGoal(goal?: IslandGoal): IslandGoal | undefined {
  if (!goal || !tracking(goal)) return;
  const { start, due, criteria, lost, homeSince } = goal;
  return { version: 1, origin: "preview", start, due, criteria, lost, homeSince };
}
function trial(w: World, goal?: IslandGoal): Trial {
  return {
    world: structuredClone(w),
    goal: structuredClone(goal),
    working: new Map(),
    arrived: new Map(),
  };
}

function run(t: Trial, lib: Library, lines: Line[], walkers: string[]) {
  const bills: PowerBill[] = [];
  const w = t.world;
  advance(w, lib, [], undefined, undefined, undefined, bills);
  afterGoalMinute(t.goal, w);
  t.bill = bills[0];
  for (const line of lines) {
    const key = line.id + "." + line.field;
    const row = t.bill?.charges.find((q) => q.port === key);
    const e = one(w, line.id);
    const running = row ? row.received > 0 : e && visible(e) && attr(e, line.field) === true;
    if (running) t.working.set(key, (t.working.get(key) ?? 0) + 1);
  }
  for (const id of walkers) {
    const e = one(w, id);
    if (!t.arrived.has(id) && e?.role === "walker" && visible(e) && !outside(w, e))
      t.arrived.set(id, w.minute);
  }
}
export function futureClock(now: number, at: number) {
  return (dayNo(at) === dayNo(now) ? "" : "次日 ") + clock(at);
}

function describe(w: World, plan: Ready, t: Trial) {
  const p = t.world.programs?.find((q) => q.id === plan.id);
  const bill = t.bill;
  const row = bill?.charges.find((q) => q.port === plan.next.spec.to);
  const owner = t.world.programs?.find((q) => q.id === row?.rule);
  if (!p?.on) return { note: "法则已停用。其他设置仍然有效。", canRaise: false };
  if (!p.won) {
    if (owner?.won && owner.id !== p.id && p.previous) {
      const task = owner.kind === "task";
      return {
        note:
          (task ? "当前指令" : "同一目标的法则") +
          "「" +
          owner.name +
          "」先执行，优先级 " +
          owner.spec.priority +
          "。",
        canRaise:
          !task &&
          (owner.spec.priority ?? 0) < 10 &&
          !!bill?.supply &&
          (row?.reason === "paused" || row?.reason === "yielded"),
      };
    }
    return { note: (p.result ?? "还未触发") + "。设备仍按其他有效设置运行。", canRaise: false };
  }
  if (!bill || !row)
    return { note: "该目标没有接入计量电路。这里只对照效果，不计算用电。", canRaise: false };
  const units =
    "可供 " + bill.supply + " 份，申请 " + row.requested + " 份，分到 " + row.received + " 份。";
  if (row.reason === "yielded") {
    const ahead = bill.charges.filter((r) => row.ahead.includes(r.port));
    const names = ahead
      .slice(0, 2)
      .map((r) => label(w, r.port.split(".")[0]) + "（优先级 " + r.priority + "）")
      .join("、");
    return {
      note: units + "电先给了" + names + (ahead.length > 2 ? "等设备" : "") + "。",
      canRaise: row.priority < 10 && ahead.some((r) => r.priority < 10),
    };
  }
  if (row.reason === "outage") {
    const codes = bill.sources.map((s) => s.status);
    const why = !codes.length
      ? "没有接入电源"
      : codes.every((c) => c === "empty")
        ? "电源库存已空"
        : codes.every((c) => c === "closed")
          ? "还没到供给时段"
          : "电源当前没有供电";
    return { note: why + "。调整优先级不会增加供给。", canRaise: false };
  }
  return {
    note: units + (row.reason === "running" ? "" : statuses[row.reason] + "。"),
    canRaise: false,
  };
}

function freshness(t: Trial, id: string) {
  const e = one(t.world, id);
  const value = e && storedFreshness(e);
  if (typeof value === "number") return value;
}

function compareGoals(a: Trial, b: Trial): GoalDifference[] | undefined {
  if (!a.goal?.result || !b.goal?.result || b.world.minute !== b.goal.due) return;
  const original = goalRows(a.world, a.goal);
  const start = b.goal.start;
  return goalRows(b.world, b.goal).map(({ item, value, met }, i) => ({
    label: item.label,
    requirement: expectation(item),
    before: readValue(item, original[i].value, start),
    after: readValue(item, value, start),
    beforeMet: original[i].met,
    afterMet: met,
    gap: shortfall(item, value),
  }));
}

function report(
  w: World,
  plan: Ready,
  a: Trial,
  b: Trial,
  lines: Line[],
  walkers: string[],
  span: number,
): Projection {
  const rows: Difference[] = [];
  const differences: string[] = [];
  const add = (label: string, read: (t: Trial) => string, keep = false) => {
    const before = read(a),
      after = read(b);
    if (keep || before !== after) rows.push({ label, before, after });
  };
  const target = plan.next.spec.to;
  const affected = new Set([
    target,
    ...(span === 1 ? (b.bill?.charges.find((q) => q.port === target)?.ahead ?? []) : []),
  ]);
  for (const line of lines) {
    const key = line.id + "." + line.field;
    const primary = key === target;
    const name = line.name + (line.field === "lit" ? " · 照明" : " · 冷藏");
    add(
      name,
      (t) => {
        const minutes = t.working.get(key) ?? 0;
        if (span > 1) return minutes + " 分钟";
        const r = t.bill?.charges.find((q) => q.port === key);
        if (r) return r.received ? "用电 " + r.received + " 份" : statuses[r.reason];
        return minutes ? "开启" : "关闭";
      },
      primary || affected.has(key),
    );
    const item = one(w, line.id);
    if (
      line.field === "chilled" &&
      item &&
      num(item, "decay") > 0 &&
      typeof storedFreshness(item) === "number"
    ) {
      const before = freshness(a, line.id),
        after = freshness(b, line.id);
      if (primary || before !== after)
        rows.push({
          label: line.name + " · 鲜度",
          before: before === undefined ? "无存货" : before + "%",
          after: after === undefined ? "无存货" : after + "%",
        });
      if (!differences.length && before !== undefined && after !== undefined && before !== after) {
        const points = Math.round(Math.abs(after - before) * 100) / 100;
        differences.push(
          line.name + "的鲜度" + (after > before ? "高" : "低") + " " + points + " 个百分点",
        );
      }
    }
  }
  let comparedArrival = false;
  if (span > 1)
    for (const id of walkers) {
      const name = label(w, id);
      const left = a.arrived.get(id),
        right = b.arrived.get(id);
      if (!comparedArrival && left !== right) {
        const pending = one(left === undefined ? a.world : b.world, id);
        if (left !== undefined && right !== undefined) {
          differences.push(
            name + (right > left ? "晚" : "早") + "到 " + Math.abs(right - left) + " 分钟",
          );
          comparedArrival = true;
        } else if (pending && visible(pending)) {
          differences.push(name + (right === undefined ? "在这段时间内没到家" : "能在这段时间内到家"));
          comparedArrival = true;
        }
      }
      add(
        name + " · 到家",
        (t) => {
          const at = t.arrived.get(id);
          if (at !== undefined) return futureClock(w.minute, at);
          const e = one(t.world, id);
          return e && visible(e) ? "尚未到家" : "无法确认";
        },
        true,
      );
    }
  const note = differences.length
    ? "与原设置相比，" + differences.join("，") + "。"
    : rows.every((r) => r.before === r.after)
      ? "这段时间内，表中结果相同。"
      : "对照累计运行时间、结束时的鲜度和首次到家时刻。";
  const info = span === 1 ? describe(w, plan, b) : { note, canRaise: false };
  return { from: w.minute, until: w.minute + span, rows, ...info, goals: compareGoals(a, b) };
}

// Only data needed to simulate the next minutes. A clock or a rule ID alone
// does not identify a binding, battery balance or paused world snapshot.
function observed(w: World) {
  const { archive, operations, ...state } = w;
  return JSON.stringify(state);
}
export function previewConsequences(
  w: World,
  lib: Library,
  ready: Ready,
  currentGoal?: () => IslandGoal | undefined,
) {
  const plan = verifyRelation(w, ready);
  const initial = observed(w);
  const goal = previewGoal(currentGoal?.());
  const initialGoal = JSON.stringify(goal);
  const verify = (current: World) => {
    if (w !== current || observed(current) !== initial) throw Error("世界或设备已改变，请重新预览。");
    if (initialGoal !== JSON.stringify(previewGoal(currentGoal?.())))
      throw Error("本岛目标已改变，请重新预览。");
    return verifyRelation(current, plan);
  };
  if (w.laws.some((l) => l.on))
    return {
      verify,
      reason: "当前有自定义脚本在运行。仅预览法则内容，实际效果以运行后的足迹为准。",
    } as const;
  const [id, field] = plan.next.spec.to.split(".");
  const lines: Line[] = [{ id, field: field as Output, name: label(w, id) }];
  for (const l of w.circuit?.loads ?? [])
    if (port(l) !== plan.next.spec.to)
      lines.push({ id: l.target, field: l.field, name: label(w, l.target) });
  const walkers = (w.circuit?.paths ?? [])
    .map((r) => r.walker)
    .filter((id) => {
      const e = one(w, id);
      return e && outside(w, e);
    });
  const due = goal?.due;
  const within =
    due !== undefined && due > w.minute && due <= w.minute + windowMinutes ? goal : undefined;
  const a = trial(w, within),
    b = trial(w, within);
  const cn = "法则 · " + plan.name;
  const ops = [structuredClone(plan.operation)];
  editSnapshot(b.world, lib, { ops, origin: "control", cn, en: "", species: [], laws: [] }, cn);
  afterGoalEdit(b.goal, b.world, w.minute, ops);
  const tick = () => {
    run(a, lib, lines, walkers);
    run(b, lib, lines, walkers);
  };
  tick();
  const first = report(w, plan, a, b, lines, walkers, 1);
  // Each iteration represents one pair of ordinary world minutes. The
  // caller can yield between iterations and abandon the copies at any time.
  function* extend(): Generator<void, Outlook> {
    let atGoal: Projection | undefined;
    for (let i = 1; i < windowMinutes; i++) {
      tick();
      if (a.world.minute === due && i + 1 < windowMinutes)
        atGoal = report(w, plan, a, b, lines, walkers, i + 1);
      yield;
    }
    verify(w);
    return { ...report(w, plan, a, b, lines, walkers, windowMinutes), atGoal };
  }
  return { first, verify, due, later: extend() } as const;
}
export type Consequences = ReturnType<typeof previewConsequences>;
