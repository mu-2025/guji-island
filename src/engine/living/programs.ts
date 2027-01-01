import { offers } from "./semantics";
import { fieldKey } from "./cultivation";
import { port } from "./electricity";
import { powerWrite } from "./meter-events";
import { contact } from "./physics";
import {
  type Change,
  type Data,
  type Scalar,
  type World,
  attr,
  distance,
  visible,
  one,
  sky,
  isNight,
  trace,
  unique,
} from "../types";
import { data, key, clean, climate } from "../properties";

export type Test = { read: string; op: "eq" | "gt" | "gte" | "lt" | "lte"; value: Scalar };
export type Control = {
  to: string;
  value: Scalar;
  mode?: "once" | "hold" | "while" | "enter" | "exit" | "every" | "event";
  when?: Test[];
  any?: boolean;
  unless?: Test[];
  until?: number;
  nightOnly?: boolean;
  minutes?: number;
  interval?: number;
  cooldown?: number;
  limit?: number;
  delay?: number;
  priority?: number;
  effect?: "set" | "add" | "overlay";
};
export type Program = {
  id: string;
  name: string;
  kind: "task" | "relate";
  spec: Control;
  on: boolean;
  count: number;
  age: number;
  left: number;
  last?: number;
  previous: boolean;
  due?: number;
  burst?: number;
  reads?: string[];
  parents?: number[];
  won?: boolean;
  result?: string;
  event?: number;
};
const invalid = () => {
  throw Error("指令或关系的对象、条件或效果无效。");
};
const scalar = (a: unknown) =>
  typeof a === "boolean" ||
  (typeof a === "number" && Number.isFinite(a)) ||
  (typeof a === "string" && a.length <= 110);
const int = (a: number, min = 0, max = 1e12) => Number.isSafeInteger(a) && a >= min && a <= max;
const environment = ["wind", "temperature", "weather"];
const writable = [
  "glow",
  "color",
  "tint",
  "visible",
  "still",
  "spin",
  "speed",
  "bounce",
  "action",
  "opacity",
  "power",
  "lit",
  "chilled",
  "rotorSpeed",
  "danger",
  "heat",
  "hunger",
  "thirst",
  "energy",
  "joy",
  "fresh",
  "growth",
  "fruit",
  "nectar",
];
function field(path: string) {
  if (typeof path !== "string" || path.split(".").length !== 2) return invalid();
  const [id, k] = path.split(".");
  if (!key(id) || !key(k)) return invalid();
  return { id, k };
}
// Both a fixed observer and the current set of residents use the same test.
// A resident shares the shelter's position within half a habitat cell.
export function outside(w: World, e: World["entities"][number]) {
  return (
    e.role === "walker" &&
    visible(e) &&
    !w.entities.some((q) => q !== e && distance(e, q) < 0.25 && offers(q, "shelter"))
  );
}
export const conditionsOf = (c: Control) => [...(c.when ?? []), ...(c.unless ?? [])];
function read(w: World, path: string): Scalar | undefined {
  const { id, k } = field(path);
  if (path === "sky.residentsOutside") return w.entities.some((e) => outside(w, e));
  if (id === "sky")
    return k === "night"
      ? isNight(w.minute)
      : k === "minute"
        ? w.minute % 1440
        : (sky(w) as unknown as Data)[k];
  const e = one(w, id);
  if (!e) return;
  if (k === "outsideShelter") return outside(w, e);
  if (k.startsWith("offers_")) return offers(e, k.slice(7));
  if (k === "contact") return !!contact(w, id);
  if (k === "hit")
    return !!w.contacts?.some((c) => (c.a === id || c.b === id) && c.start === w.minute - 1);
  if (k === "tapped") return e.touched === w.minute;
  return attr(e, k);
}
function has(w: World, path: string) {
  const { id } = field(path);
  return id === "sky" || !!one(w, id);
}
function output(path: string, value: Scalar): Scalar {
  const { id, k } = field(path);
  if (!scalar(value)) return invalid();
  if (id === "sky") {
    if (!environment.includes(k)) return invalid();
    const v = climate({ [k]: value })[k];
    if (v == null) return invalid();
    return v;
  }
  if (k === "follow") return key(value) && value !== id ? value : invalid();
  if (!writable.includes(k) && !k.startsWith("custom_")) return invalid();
  if (["visible", "still", "lit", "chilled", "heat"].includes(k) && typeof value !== "boolean")
    return invalid();
  if (
    !["visible", "still", "lit", "chilled", "heat", "tint", "color", "action"].includes(k) &&
    !k.startsWith("custom_") &&
    typeof value !== "number"
  )
    return invalid();
  return data({ [k]: value })[k];
}
function normalize(input: Control, kind: Program["kind"]): Control {
  if (!input || typeof input !== "object") return invalid();
  const {
    to,
    any = false,
    minutes = 1,
    interval = 1,
    cooldown = 0,
    delay = 0,
    priority = 0,
    effect = "overlay",
  } = input;
  const mode = input.mode ?? (kind === "task" ? "once" : "while");
  const limit = mode === "once" ? 1 : (input.limit ?? 0);
  if (
    !int(minutes, 1, 14400) ||
    !int(interval, 1, 14400) ||
    !int(delay, 0, 14400) ||
    !int(cooldown, 0, 14400) ||
    !int(priority, 0, 10) ||
    !int(limit, 0, 10000) ||
    typeof any !== "boolean" ||
    !(
      kind === "task" ? ["once", "hold", "every"] : ["enter", "exit", "while", "every", "event"]
    ).includes(mode) ||
    !["set", "add", "overlay"].includes(effect)
  )
    return invalid();
  if ((mode === "while" || mode === "hold") && (effect !== "overlay" || delay || cooldown || limit))
    return invalid();
  if (effect !== "overlay" && (minutes !== 1 || field(to).id === "sky")) return invalid();
  if (effect === "add" && typeof input.value !== "number") return invalid();
  if (effect === "add" && (!Number.isFinite(input.value) || Math.abs(Number(input.value)) > 100000))
    return invalid();
  const value = effect === "add" ? input.value : output(to, input.value);
  if (effect === "add") output(to, 0);
  if (field(to).k === "follow" && effect !== "overlay") return invalid();
  const conditions = input.when ?? [];
  const exceptions = input.unless === undefined ? [] : input.unless;
  const scoped =
    input.unless !== undefined || input.until !== undefined || input.nightOnly !== undefined;
  if (
    !Array.isArray(conditions) ||
    !Array.isArray(exceptions) ||
    (scoped && (kind !== "relate" || mode !== "while")) ||
    (input.until !== undefined && !int(input.until, 1)) ||
    (input.nightOnly !== undefined && typeof input.nightOnly !== "boolean") ||
    conditions.length + exceptions.length > 6 ||
    (!conditions.length && kind === "relate" && mode !== "every")
  )
    return invalid();
  const tests = [...conditions, ...exceptions].map(({ read, op, value }) => {
    field(read);
    if (
      !scalar(value) ||
      !["eq", "gte", "gt", "lt", "lte"].includes(op) ||
      (op !== "eq" && typeof value !== "number")
    )
      return invalid();
    return { read, op, value };
  });
  const when = tests.slice(0, conditions.length);
  const spec: Control = {
    to,
    value,
    mode,
    minutes,
    interval,
    limit,
    priority,
    effect,
    when,
    any,
    delay,
    cooldown,
  };
  if (exceptions.length) spec.unless = tests.slice(conditions.length);
  if (input.until !== undefined) spec.until = input.until;
  if (input.nightOnly) spec.nightOnly = true;
  return spec;
}
function sample(w: World, c: Control) {
  const tests = conditionsOf(c);
  const values = tests.map((t) => read(w, t.read));
  const hits = values.map((a, i) => {
    const { op, value: b } = tests[i];
    if (op === "eq") return a === b;
    if (typeof a !== "number" || typeof b !== "number") return false;
    return op === "gt" ? a > b : op === "lt" ? a < b : op === "gte" ? a >= b : a <= b;
  });
  const base = hits.slice(0, c.when?.length ?? 0);
  const except = hits.slice(base.length);
  const excluded = except.length > 0 && except.every(Boolean);
  const ok =
    (!base.length || (c.any ? base.some(Boolean) : base.every(Boolean))) &&
    !excluded &&
    (!c.nightOnly || isNight(w.minute));
  const paths = tests.map((t) => t.read);
  return {
    ok,
    excluded,
    reads: paths.map((path, i) => path + " = " + String(values[i] ?? "未设置")),
    parents: paths.map((k) => w.evidence?.[k]).filter((v): v is number => v != null),
  };
}
function bound(w: World, c: Control) {
  const { id, k } = field(c.to);
  return (
    !fieldKey(one(w, id), k) &&
    (!c.to.endsWith(".follow") || !!one(w, String(c.value))) &&
    has(w, c.to) &&
    conditionsOf(c).every((t) => has(w, t.read))
  );
}
export function install(w: World, op: Change) {
  const list = (w.programs ??= []);
  if (op.op === "task" || op.op === "relate") {
    const id = op.id ?? unique(w, "command"),
      name = clean(op.name || id, 50);
    if (
      !key(id) ||
      list.some((p) => p.id === id) ||
      one(w, id) ||
      w.laws.some((l) => l.id === id) ||
      Object.hasOwn(w.traits, id)
    )
      return invalid();
    const spec = normalize(op.control!, op.op);
    if (spec.until != null && spec.until <= w.minute) throw Error("法则的截止时间已过。");
    if (!bound(w, spec)) throw Error("找不到指令或关系引用的对象。");
    const p: Program = {
      id,
      kind: op.op,
      name,
      spec,
      on: true,
      age: 0,
      count: 0,
      left: 0,
      previous: sample(w, spec).ok,
    };
    list.push(p);
  } else {
    const p = list.find((t) => t.id === op.id);
    if (!p || (op.op === "toggle" && p.result === "对象已移除")) return invalid();
    if (
      (op.op === "cancel" || op.op === "toggle" || op.op === "amend") &&
      p.spec.effect === "overlay" &&
      p.event &&
      w.evidence?.[p.spec.to] === p.event
    )
      delete w.evidence[p.spec.to];
    if (op.op === "cancel") list.splice(list.indexOf(p), 1);
    else if (op.op === "amend") {
      const spec = normalize(op.control!, "relate");
      if (
        p.kind !== "relate" ||
        p.spec.mode !== "while" ||
        spec.mode !== "while" ||
        p.result === "对象已移除" ||
        p.spec.to !== spec.to ||
        !bound(w, spec) ||
        typeof op.on !== "boolean"
      )
        return invalid();
      if (!/\.(lit|chilled)$/.test(spec.to) || spec.value !== p.spec.value) return invalid();
      const elapsed = spec.until != null && spec.until <= w.minute;
      // A deadline edit does not start a new run or reset an existing hold.
      const keep =
        p.on &&
        op.on &&
        p.won &&
        !elapsed &&
        sample(w, spec).ok &&
        JSON.stringify({ ...p.spec, until: undefined, nightOnly: undefined }) ===
          JSON.stringify({ ...spec, until: undefined, nightOnly: undefined });
      p.spec = spec;
      p.on = op.on && !elapsed;
      if (keep) {
        if (p.event && !w.circuit?.loads.some((l) => port(l) === p.spec.to))
          (w.evidence ??= {})[spec.to] = p.event;
      } else {
        p.won = false;
        p.left = 0;
        p.due = undefined;
        p.previous = sample(w, spec).ok;
        p.result = elapsed ? "已到期" : undefined;
      }
    } else if (op.op === "persist" && p.kind === "task" && p.spec.effect === "overlay") {
      p.spec = normalize(
        {
          to: p.spec.to,
          value: p.spec.value,
          mode: "hold",
          priority: p.spec.priority,
          when: p.spec.when,
          any: p.spec.any,
        },
        "task",
      );
      p.left = 0;
      p.due = undefined;
    } else if (op.op === "toggle" && typeof op.on === "boolean") {
      if (op.on && (!bound(w, p.spec) || (p.spec.until !== undefined && p.spec.until <= w.minute)))
        return invalid();
      p.on = op.on;
      p.burst = 0;
      p.previous = sample(w, p.spec).ok;
      p.won = false;
      p.left = 0;
      p.due = undefined;
      p.result = undefined;
    } else return invalid();
  }
  checkLimit(w);
}
export function checkLimit(w: World) {
  const list = w.programs || [],
    n = list.filter((p) => p.kind === "relate").length;
  if (w.laws.length + n > 32 || list.length - n > 32)
    throw Error("最多 32 条世界法则和 32 条活动指令。");
}
export function detach(w: World, id: string) {
  if (w.contacts) w.contacts = w.contacts.filter((c) => c.a !== id && c.b !== id);
  for (const p of w.programs || []) {
    if (
      (p.spec.to.endsWith(".follow") && p.spec.value === id) ||
      [p.spec.to, ...conditionsOf(p.spec).map((c) => c.read)].some((path) => field(path).id === id)
    ) {
      if (p.event && w.evidence?.[p.spec.to] === p.event) delete w.evidence[p.spec.to];
      p.on = false;
      p.left = 0;
      p.won = false;
      p.due = undefined;
      p.result = "对象已移除";
    }
  }
  if (w.programs) w.programs = w.programs.filter((p) => p.kind !== "task" || p.on);
  if (w.evidence)
    for (const path of Object.keys(w.evidence)) if (field(path).id === id) delete w.evidence[path];
}
// Capture inputs before any original law can change this frame.
export function schedule(w: World) {
  const list = w.programs || [];
  const active: Program[] = [];
  for (const p of list) {
    if (p.spec.until != null && w.minute >= p.spec.until && p.result !== "对象已移除") {
      p.on = p.won = false;
      p.left = 0;
      p.due = undefined;
      p.result = "已到期";
      continue;
    }
    if (!p.on || !bound(w, p.spec)) continue;
    const c = p.spec,
      s = sample(w, c);
    const { mode } = c;
    if (mode === "event" && p.previous && s.ok && !c.when!.some((t) => /\.(tapped|hit)$/.test(t.read))) {
      if (!p.left && p.due === undefined) {
        p.won = false;
        p.age++;
        p.result = "等待下一次事件";
        continue;
      }
    }
    const sustained = mode === "while" || mode === "hold";
    const trigger =
      mode === "exit"
        ? !s.ok && p.previous
        : mode === "enter"
          ? s.ok && !p.previous
          : mode === "every"
            ? s.ok && p.age % c.interval! === 0
            : s.ok;
    p.previous = s.ok;
    if (sustained && !s.ok) p.left = 0;
    if (
      p.left === 0 &&
      p.due === undefined &&
      trigger &&
      (!c.limit || p.count < c.limit) &&
      (p.last === undefined || p.age - p.last > c.cooldown!)
    ) {
      p.due = p.age + c.delay!;
      p.reads = s.reads;
      p.parents = s.parents;
    }
    if (p.due !== undefined && p.due <= p.age) {
      p.due = undefined;
      p.left = c.minutes!;
    }
    if (p.left > 0) active.push(p);
    else {
      p.won = false;
      if (p.result !== "对象已移除")
        p.result = p.due != null ? "等待执行" : s.excluded ? "例外成立，未触发" : "等待条件";
    }
    p.age++;
  }
  return active;
}
const order = (a: Program, b: Program) =>
  Number(b.kind === "task") - Number(a.kind === "task") ||
  b.spec.priority! - a.spec.priority! ||
  (a.id < b.id ? -1 : 1);
function write(w: World, c: Control, value: Scalar, overlay: boolean) {
  const { id, k } = field(c.to);
  if (id === "sky") w.envFx[k] = value;
  else {
    const e = one(w, id);
    if (!e) return false;
    if (fieldKey(e, k)) return false;
    const dest = overlay ? e.fx : e.data;
    if (!Object.hasOwn(dest, k) && Object.keys(dest).length >= 56) return false;
    dest[k] = value;
  }
  return true;
}
export function settle(w: World, active: Program[]) {
  const owners = new Map<string, Program>();
  const deltas = new Map<string, number>();
  for (const p of active)
    if (p.on && p.spec.effect === "add" && bound(w, p.spec)) {
      const path = p.spec.to;
      deltas.set(path, (deltas.get(path) ?? 0) + Number(p.spec.value));
    }
  for (const p of active.sort(order)) {
    const c = p.spec;
    if (!p.on || !bound(w, c)) continue;
    const other = owners.get(c.to);
    if (other && other.spec.effect === "add" && c.effect === "add") {
      p.count++;
      p.last = p.age - 1;
      p.won = true;
      p.result = "已合计";
      p.left--;
      p.event = other.event;
      continue;
    }
    if (other) {
      p.result = "让位给" + other.name;
      p.won = false;
      p.left = 0;
      continue;
    }
    const { id, k } = field(c.to);
    let value = c.value;
    if (c.effect === "add") {
      const v = one(w, id)?.data[k] ?? 0;
      if (typeof v !== "number") {
        p.on = false;
        p.result = "需要数值";
        continue;
      }
      value = output(c.to, v + deltas.get(c.to)!);
    }
    // Bound rapid feedback loops without penalising steady holds or scheduled repeats.
    const start =
      !p.won ||
      c.effect !== "overlay" ||
      (c.mode !== "while" && c.mode !== "hold" && p.left === c.minutes);
    if (start && p.kind === "relate" && c.mode !== "every") {
      p.burst = p.last != null && p.age - 1 - p.last <= 2 ? (p.burst ?? 0) + 1 : 1;
      if (p.burst > 16) {
        p.on = false;
        p.won = false;
        p.left = 0;
        p.result = "触发过密，已暂停";
        trace(w, {
          source: "system",
          actors: [],
          title: "暂停 · " + p.name,
          en: "Paused a repeating reaction.",
          why: p.result,
          rule: p.id,
        });
        continue;
      }
    }
    const before = c.effect === "overlay" ? read(w, c.to) : one(w, id)?.data[k];
    if (!write(w, c, value, c.effect === "overlay")) {
      p.on = false;
      p.result = "状态过多";
      continue;
    }
    owners.set(c.to, p);
    p.won = true;
    p.result = "生效中";
    if (start) {
      p.count++;
      p.last = p.age - 1;
      const metered = w.circuit?.loads.some((l) => port(l) === c.to);
      const t = trace(w, {
        source: p.kind === "task" ? "player" : "law",
        ...(metered || (k === "power" && w.circuit?.sources.some((s) => s.id === id))
          ? { basis: "observed" as const }
          : {}),
        rule: p.kind === "relate" ? p.id : undefined,
        title: metered
          ? "用电请求 · " + c.to
          : c.to === "sky.wind"
            ? Number(value) > 0
              ? "吹风"
              : "停风"
            : "写入属性 · " + c.to,
        en: metered ? "Power request for " + c.to + "." : "Rule applied to " + c.to + ".",
        why: p.reads?.join("，") || "玩家指令",
        actors: id === "sky" ? [] : [id],
        parents: p.parents || [],
        facts: [
          metered
            ? value
              ? "请求运行"
              : "请求暂停"
            : c.to + " " + String(before ?? "默认") + " → " + String(value),
        ],
      });
      p.event = t.no;
    }
    if (p.event) {
      (w.evidence ??= {})[c.to] = p.event;
      if (k === "power" && c.effect !== "overlay") powerWrite(w, id, p.event);
    }
    p.left--;
  }
  if (w.programs) {
    for (const p of w.programs) {
      if (p.spec.limit && p.count >= p.spec.limit && !p.left) p.result = "已执行";
      if (!p.won && p.event && w.evidence?.[p.spec.to] === p.event && p.spec.effect === "overlay")
        delete w.evidence[p.spec.to];
    }
    w.programs = w.programs.filter(
      (p) => !(p.spec.limit && p.count >= p.spec.limit && !p.left && !p.won),
    );
  }
}
export function replayOverlays(w: World) {
  for (const p of w.programs || [])
    if (p.on && p.won && p.spec.effect === "overlay") write(w, p.spec, p.spec.value, true);
}
export function validatePrograms(w: World) {
  if (
    w.contacts != null &&
    (!Array.isArray(w.contacts) ||
      w.contacts.length > 128 ||
      w.contacts.some(
        (c) =>
          !c ||
          !key(c.a) ||
          !key(c.b) ||
          !int(c.start) ||
          ![c.nx, c.nz, c.speed].every(Number.isFinite) ||
          (c.ny !== undefined && c.ny !== 1 && c.ny !== -1),
      ))
  )
    return invalid();
  if (w.programs != null) {
    if (!Array.isArray(w.programs) || w.programs.length > 64) return invalid();
    const ids = new Set();
    for (const p of w.programs) {
      if (
        !p ||
        !["task", "relate"].includes(p.kind) ||
        !key(p.id) ||
        ids.has(p.id) ||
        one(w, p.id) ||
        w.laws.some((l) => l.id === p.id) ||
        typeof p.name !== "string" ||
        p.name.length > 50 ||
        ![p.age, p.count, p.left, p.due ?? 0, p.event ?? 0, p.last ?? 0, p.burst ?? 0].every((v) =>
          int(v),
        ) ||
        ![p.on, p.won ?? false, p.previous].every((v) => typeof v === "boolean") ||
        (p.result != null && typeof p.result !== "string") ||
        (p.reads != null &&
          (!Array.isArray(p.reads) ||
            p.reads.length > 6 ||
            !p.reads.every((v) => typeof v === "string"))) ||
        (p.parents != null && (!Array.isArray(p.parents) || !p.parents.every((n) => int(n))))
      )
        return invalid();
      ids.add(p.id);
      p.spec = normalize(p.spec, p.kind);
      if (p.on && !bound(w, p.spec)) return invalid();
    }
    checkLimit(w);
  }
  if (w.evidence != null) {
    if (typeof w.evidence !== "object" || Array.isArray(w.evidence)) return invalid();
    const entries = Object.entries(w.evidence);
    if (entries.length > 4096 || entries.some(([k, v]) => !field(k) || !int(v))) return invalid();
  }
}
