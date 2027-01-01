import { outside } from "./living/programs";
import { resourceName } from "./living/equipment";
import type { ResourceSelection } from "../contracts/resource-window";
import { orchardStats, plots } from "./living/cultivation";
import { floorAt, worldY } from "./position";
import {
  clock,
  dayNo,
  num,
  one,
  visible,
  type Entity,
  type World,
  type Change,
  type Snapshot,
} from "./types";

// A personal goal observes the game. It belongs to the local book, never to
// the simulated world, a service request or a script's writable variables.
type Metric = "home" | "fresh" | "hunger" | "fruit" | "trees" | "height" | "stock";
type Reading = number | { since: number } | "removed" | "hidden" | "empty" | "changed";
type Subject = {
  key: string;
  kind: Metric;
  label: string;
  id?: string;
  unit: string;
};
export type GoalOption = Subject & {
  value: Reading;
  min: number;
  max: number;
  step: number;
  suggested: number;
};
export type GoalChoice = { key: string; target: number };
type Criterion = Subject & { target: number };
export type GoalDraft = { minutes: number; choices: GoalChoice[] };
export type IslandGoal = {
  version: 1;
  origin: string;
  start: number;
  due: number;
  criteria: Criterion[];
  lost?: string[];
  homeSince?: (number | null)[];
  result?: Reading[];
  evidence?: (number | null)[];
  previous?: Reading[];
  stopped?: "clock" | "restore";
};
export const maxGoals = 3,
  maxGoalMinutes = 2880;
export const nextMorning = (minute: number) => (Math.floor(minute / 1440) + 1) * 1440 + 480;
const finite = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;
const floor2 = (n: number) => Math.floor(n * 100 + 1e-8) / 100;
const identity = (e: Entity) => [e.id, e.kind, e.born].join("/");
const metricKey = (e: Entity, kind: Metric, suffix: string) => kind + "/" + identity(e) + suffix;
// Resolve the original binding; a replacement with the same display name is a different resource.
export function goalResource(w: World, c: Criterion): ResourceSelection | undefined {
  const e = c.id && one(w, c.id);
  if (!e || !visible(e)) return;
  if (c.kind === "fresh" && c.key === metricKey(e, "fresh", ""))
    return { id: e.id, metric: "freshness" };
  if (c.kind !== "stock" || !e.port) return;
  const { binding, profile } = e.port;
  const slot = profile.stock.find(
    (s) => c.key === metricKey(e, "stock", "/" + [binding, s.key, s.unit].join("/")),
  );
  if (slot) return { id: e.id, metric: "stock", key: slot.key };
}
export const goalHeight = (w: World, e: Entity) => floor2(worldY(w, e) - floorAt(w, e));
export function observesLift(goal: IslandGoal, e: Entity) {
  const binding = e.hoist?.binding;
  if (!binding || goal.stopped || goal.lost?.includes(e.id)) return false;
  return goal.criteria.some((c) => c.key === metricKey(e, "height", "/" + binding));
}
const named = (w: World, e: Entity) =>
  w.entities.some((q) => q !== e && q.name === e.name) ? e.name + " · " + e.id : e.name;

// Use a full serving of the stored food. A temporary effect on a display
// attribute cannot fill an empty basket or push it across a goal threshold.
export function storedFreshness(e: Entity) {
  if (!(Number(e.data.servings) >= 1 || Number(e.data.fruit) >= 1)) return "empty";
  const value = Number(e.data.fresh ?? 100);
  return Number.isFinite(value) ? floor2(value) : "changed";
}

export function goalOptions(w: World, only?: Set<string>): GoalOption[] {
  const options: GoalOption[] = [];
  if (plots(w).length) {
    const counts = orchardStats(w);
    options.push(
      {
        key: "maxHunger",
        kind: "hunger",
        label: "全岛最高饥饿",
        unit: "",
        value: counts.hunger,
        min: 0,
        max: 100,
        step: 1,
        suggested: 50,
      },
      {
        key: "fruit",
        kind: "fruit",
        label: "全园果实",
        unit: "颗",
        value: counts.fruit,
        min: 1,
        max: 32,
        step: 1,
        suggested: 2,
      },
      {
        key: "trees",
        kind: "trees",
        label: "全园结果树",
        unit: "株",
        value: counts.bearing,
        min: 1,
        max: 8,
        step: 1,
        suggested: 2,
      },
    );
  }
  for (const e of w.entities) {
    if (only && !only.has(e.id)) continue;
    const name = named(w, e),
      id = e.id;
    const add = (
      kind: Metric,
      suffix: string,
      label: string,
      unit: string,
      value: Reading,
      min: number,
      max: number,
      step: number,
      suggested: number,
    ) => {
      options.push({
        kind,
        key: metricKey(e, kind, suffix),
        id,
        label: name + " · " + label,
        unit,
        value: !visible(e)
          ? "hidden"
          : typeof value === "number" && !Number.isFinite(value)
            ? "changed"
            : value,
        min,
        max,
        step,
        suggested,
      });
    };
    if (e.role === "walker") add("home", "", "回家", "", +!outside(w, e), 1, 1, 1, 1);
    if (e.role === "walker" || e.role === "companion")
      add("hunger", "", "饥饿", "", Math.ceil(Number(e.data.hunger)), 0, 100, 1, 50);
    if (num(e, "decay") > 0 || e.data.fresh !== undefined || e.port?.profile.wire === "chilled") {
      add("fresh", "", "鲜度", "%", storedFreshness(e), 1, 100, 1, 74);
    }
    if (e.hoist) {
      const limit = floor2(e.hoist.control.limit);
      add("height", "/" + e.hoist.binding, "升降高度", "m", goalHeight(w, e), 0.01, limit, 0.01, limit);
    }
    if (e.port)
      for (const s of e.port.profile.stock) {
        const unit =
          s.unit === "piece" || s.unit === "pulse" ? "份" : s.unit === "bucket" ? "桶" : s.unit;
        add(
          "stock",
          "/" + [e.port.binding, s.key, s.unit].join("/"),
          resourceName(s.key),
          unit,
          s.amount,
          1,
          s.capacity,
          1,
          Math.max(1, s.amount),
        );
      }
  }
  return options;
}

export const choice = (o: GoalOption): GoalChoice => ({ key: o.key, target: o.suggested });
export function initialGoal(w: World, options = goalOptions(w)): GoalDraft {
  const found = (kind: Metric) => options.find((o) => o.kind === kind && typeof o.value === "number");
  const height = found("height"),
    fruit = found("fruit"),
    home = found("home"),
    fresh = found("fresh"),
    hunger = found("hunger");
  const path = w.circuit?.paths.find((p) =>
    options.some((o) => o.kind === "home" && o.id === p.walker && typeof o.value === "number"),
  );
  const walker = path ? options.find((o) => o.kind === "home" && o.id === path.walker) : home;
  const reserve = options.find(
    (o) => o.kind === "stock" && typeof o.value === "number" && one(w, o.id)?.port?.profile.mission,
  );
  const source = options.find((o) => o.kind === "stock" && typeof o.value === "number" && o.value > 0);
  const list = height
    ? [height, fruit, reserve ?? source]
    : fruit
      ? [fruit, hunger]
      : walker && fresh
        ? [walker, fresh]
        : [fresh ?? reserve ?? hunger ?? home ?? source];
  return {
    minutes: fruit && !height ? nextMorning(w.minute) - w.minute : 30,
    choices: list.filter((o): o is GoalOption => !!o).map(choice),
  };
}

export function defineGoal(w: World, draft: GoalDraft, origin: string): IslandGoal {
  if (!origin || !Number.isSafeInteger(draft?.minutes) || !finite(draft.minutes, 1, maxGoalMinutes))
    throw Error("请设定 1 到 2880 个世界分钟。");
  const choices = draft.choices;
  if (
    !Array.isArray(choices) ||
    !choices.length ||
    choices.length > maxGoals ||
    new Set(choices.map((c) => c.key)).size !== choices.length
  )
    throw Error("请选择 1 到 3 个不同的观察项。");
  const options = goalOptions(w);
  const criteria = choices.map(({ key, target }): Criterion => {
    const o = options.find((q) => q.key === key);
    if (!o || o.value === "hidden" || o.value === "changed") throw Error("观察对象已改变，请重新选择。");
    if (!finite(target, o.min, o.max) || Math.abs(target / o.step - Math.round(target / o.step)) > 1e-8)
      throw Error(
        o.label +
          " 需要 " +
          o.min +
          " 到 " +
          o.max +
          " 之间的" +
          (o.step === 1 ? "整数。" : "数值，最多两位小数。"),
      );
    return { key, kind: o.kind, ...(o.id ? { id: o.id } : {}), unit: o.unit, label: o.label, target };
  });
  const goal: IslandGoal = {
    version: 1,
    origin,
    start: w.minute,
    due: w.minute + draft.minutes,
    criteria,
  };
  observeHome(goal, w);
  return goal;
}

export const tracking = (goal?: IslandGoal) => !!goal && !goal.stopped && !goal.result;
// Record the start of the current stay. A past visit alone cannot pass.
function observeHome(goal: IslandGoal, w: World) {
  goal.criteria.forEach((c, i) => {
    if (c.kind !== "home") return;
    const e = one(w, c.id);
    const since = (goal.homeSince ??= goal.criteria.map(() => null));
    if (!e || e.role !== "walker" || !visible(e) || outside(w, e)) since[i] = null;
    else since[i] ??= w.minute;
  });
}
function readings(w: World, goal: IslandGoal) {
  const options = goalOptions(w, new Set(goal.criteria.flatMap((c) => (c.id ? [c.id] : []))));
  return goal.criteria.map((c, i) => {
    if (c.id && (goal.lost?.includes(c.id) || !one(w, c.id))) return "removed" as const;
    const value = options.find((o) => o.key === c.key)?.value ?? "changed";
    const since = goal.homeSince?.[i];
    return c.kind === "home" && value === 1 && since != null ? { since } : value;
  });
}
export function matchesGoal(c: Criterion, value: Reading) {
  if (typeof value === "object")
    return c.kind === "home" && value != null && Number.isSafeInteger(value.since);
  return typeof value === "number" && (c.kind === "hunger" ? value <= c.target : value >= c.target);
}
export function goalMet(goal: IslandGoal) {
  return (
    !!goal.result && !goal.stopped && goal.criteria.every((c, i) => matchesGoal(c, goal.result![i]))
  );
}
export function goalRows(w: World, goal: IslandGoal) {
  const values = goal.result ?? readings(w, goal);
  return goal.criteria.map((c, i) => ({
    item: c,
    previous: goal.previous?.[i],
    value: values[i],
    event: linkedEvent(w, goal, c, goal.evidence?.[i]),
    met: matchesGoal(c, values[i]),
  }));
}
// Retain only the exact recorded event number. A later change on the same
// object, a name match or a pruned trace must never supply a replacement.
function linkedEvent(w: World, goal: IslandGoal, c: Criterion, no?: number | null) {
  if (!no || !c.id || goal.stopped || goal.lost?.includes(c.id)) return;
  const found = w.history.filter((t) => t.no === no);
  const t = found[0];
  return found.length === 1 &&
    t.source === "nature" &&
    t.time >= goal.start &&
    t.time < goal.due &&
    t.actors[0] === c.id
    ? t
    : undefined;
}
function rememberChanges(goal: IslandGoal, w: World) {
  const events = goal.criteria.map((c, i) => {
    if (!c.id || typeof goal.result?.[i] !== "number") return null;
    const no =
      c.kind === "fresh"
        ? w.evidence?.[c.id + ".fresh"]
        : c.kind === "height"
          ? one(w, c.id)?.hoist?.last?.event
          : undefined;
    return linkedEvent(w, goal, c, no)?.no ?? null;
  });
  if (events.some(Boolean)) goal.evidence = events;
}
export function shortfall(c: Criterion, value: Reading) {
  if (c.kind === "home" || typeof value !== "number" || matchesGoal(c, value)) return;
  const gap = Math.round(Math.abs(c.target - value) * 100) / 100;
  if (c.kind === "hunger") return "高出 " + gap;
  return "还差 " + gap + " " + (c.unit === "%" ? "个百分点" : c.unit);
}
const problems = {
  removed: "原对象已移除",
  hidden: "对象已隐藏",
  empty: "没有存货",
  changed: "能力已更换",
};
export function readValue(c: Subject, value: Reading, start?: number) {
  if (typeof value === "object")
    return value.since === start
      ? "起点已在家"
      : (start !== undefined && dayNo(start) !== dayNo(value.since)
          ? "第 " + dayNo(value.since) + " 天 "
          : "") +
          clock(value.since) +
          " 已到家";
  if (typeof value !== "number") return problems[value];
  if (c.kind === "home") return value ? "已到家" : "在外面";
  return value + (c.unit === "%" ? "%" : c.unit ? " " + c.unit : "");
}
export const expectation = (c: Criterion) =>
  c.kind === "home" ? "到点在家" : (c.kind === "hunger" ? "≤ " : "≥ ") + readValue(c, c.target);
function removed(goal: IslandGoal, w: World, ops: Change[]) {
  for (const { id } of goal.criteria)
    if (
      id &&
      !goal.lost?.includes(id) &&
      (!one(w, id) || ops.some((o) => o.op === "remove" && o.id === id))
    )
      (goal.lost ??= []).push(id);
}
// A clock edit does not produce any of the missing settlement minutes.
export function afterGoalEdit(
  goal: IslandGoal | undefined,
  w: World,
  priorMinute: number,
  ops: Change[],
) {
  if (!goal || !tracking(goal)) return;
  if (w.minute !== priorMinute) goal.stopped = "clock";
  else {
    removed(goal, w, ops);
    observeHome(goal, w);
    if (ops.some((op) => op.name || op.op === "create" || op.op === "remove")) {
      const names = goalOptions(w, new Set(goal.criteria.flatMap((c) => (c.id ? [c.id] : []))));
      for (const c of goal.criteria) {
        const current = names.find((o) => o.key === c.key);
        if (current && !goal.lost?.includes(c.id ?? "")) c.label = current.label;
      }
    }
  }
}
// Called after each completed advance, even during a batched fast-forward.
export function afterGoalMinute(goal: IslandGoal | undefined, w: World) {
  if (!goal || !tracking(goal)) return false;
  removed(goal, w, []);
  observeHome(goal, w);
  if (w.minute < goal.due) return false;
  if (w.minute === goal.due) {
    goal.result = readings(w, goal);
    rememberChanges(goal, w);
  } else goal.stopped = "clock";
  return true;
}

export function retryGoal(goal: IslandGoal, pin: Snapshot, bookId: string) {
  if (
    pin.id !== bookId ||
    pin.key !== goal.origin ||
    pin.time !== goal.start ||
    pin.world.minute !== goal.start
  )
    throw Error("找不到原来的起点。可以在当前岛上另设目标。");
  const next = defineGoal(
    pin.world,
    { minutes: goal.due - goal.start, choices: goal.criteria },
    pin.key,
  );
  const previous = goal.result ?? goal.previous;
  if (previous) next.previous = structuredClone(previous);
  return next;
}

// Only the local book can refer to an origin snapshot. Validate that
// reference and the small scorecard independently of the playable world.
export function validSavedGoal(goal: IslandGoal, bookId: string, minute: number, pins: Snapshot[]) {
  if (
    !goal ||
    goal.version !== 1 ||
    !Array.isArray(goal.criteria) ||
    !Number.isSafeInteger(goal.start) ||
    !Number.isSafeInteger(goal.due) ||
    (goal.stopped !== undefined && !["clock", "restore"].includes(goal.stopped))
  )
    return false;
  const pin = pins.find((p) => p.key === goal.origin);
  if (!pin) return false;
  try {
    const original = retryGoal(goal, pin, bookId);
    if (
      goal.criteria.some((c, i) => {
        const expected = original.criteria[i];
        return (
          typeof c.label !== "string" ||
          c.id !== expected.id ||
          c.kind !== expected.kind ||
          c.unit !== expected.unit
        );
      })
    )
      return false;
    if (!goal.stopped && (minute < goal.start || !!goal.result !== minute >= goal.due)) return false;
    const at = (n: number) => Number.isSafeInteger(n) && n >= goal.start && n <= goal.due;
    const list = (v: unknown) => Array.isArray(v) && v.length === goal.criteria.length;
    for (const rows of [goal.previous, goal.result]) {
      if (rows === undefined) continue;
      if (
        !list(rows) ||
        rows.some((value, i) => {
          if (typeof value === "number") return !Number.isFinite(value);
          if (typeof value === "string") return !Object.hasOwn(problems, value);
          return !value || goal.criteria[i].kind !== "home" || !at(value.since);
        })
      )
        return false;
    }
    if (
      goal.homeSince !== undefined &&
      (!list(goal.homeSince) || goal.homeSince.some((n) => n !== null && !at(n)))
    )
      return false;
    if (
      goal.evidence !== undefined &&
      (!list(goal.evidence) ||
        goal.evidence.some((n) => n !== null && (!Number.isSafeInteger(n) || n < 1)))
    )
      return false;
    return (
      goal.lost === undefined ||
      (Array.isArray(goal.lost) &&
        goal.lost.length <= goal.criteria.length &&
        goal.lost.every((id) => goal.criteria.some((c) => c.id === id)))
    );
  } catch {
    return false;
  }
}
