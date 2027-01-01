import type { Duration, Output, RelationDraft, Signal, SignalPatch } from "../contracts/relations";
import { conditionsOf, install, type Control, type Program, type Test } from "./living/programs";
import { offers } from "./living/semantics";
import { compatible } from "./living/electricity";
import { key } from "./properties";
import { clock, dayNo, one, visible, type Change, type Entity, type World } from "./types";

type Candidate = { id: string; label: string };
type RuleSnapshot = Pick<Program, "spec" | "on">;
export type Ready = {
  status: "ready";
  world: { minute: number; serial: number; seed: number; seq: number };
  request: RelationDraft;
  id: string;
  name: string;
  target: string;
  previous?: RuleSnapshot;
  next: RuleSnapshot;
  operation: Change;
  reverse: Change;
  conflicts: string[];
};
export type Preview =
  | Ready
  | { status: "reject" | "same"; reason: string }
  | { status: "choose"; reason: string; candidates: Candidate[] };

const fail = (message = "暂不支持这项法则，请检查条件、对象或期限。"): never => {
  throw Error(message);
};
function exact(value: unknown, fields: string[]) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !fields.includes(k))
  )
    fail();
}
export function timing(now: number, duration: Duration): Pick<Control, "until" | "nightOnly"> {
  if (duration?.kind === "open") {
    exact(duration, ["kind"]);
    return {};
  }
  if (duration?.kind === "clock") {
    exact(duration, ["kind", "time"]);
    if (typeof duration.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(duration.time))
      return fail("请用 24 小时制填写时间。");
    const [h, m] = duration.time.split(":").map(Number);
    const until = now - (now % 1440) + h * 60 + m;
    if (until <= now) return fail("今天的截止时间已过，请换一个时间。");
    return { until };
  }
  exact(duration, ["kind", "count"]);
  if (!Number.isSafeInteger(duration.count) || duration.count < 1) return fail();
  if (duration.kind === "minutes" && duration.count <= 14400) return { until: now + duration.count };
  if (duration.kind === "nights" && duration.count <= 7) {
    // Count the current night if it is already dark. The end is exclusive.
    const dawn = now - (now % 1440) + 360;
    return { until: dawn + (duration.count - Number(now < dawn)) * 1440, nightOnly: true };
  }
  return fail("期限仅支持 1 到 14400 分钟或 1 到 7 晚。");
}
const test = (read: string, value: boolean | string): Test => ({ read, op: "eq", value });
export function signalTests(signal: Signal, subject?: string): Test[] {
  const away = subject ? subject + ".outsideShelter" : "sky.residentsOutside";
  switch (signal) {
    case "always":
      return [{ read: "sky.minute", op: "gte", value: 0 }];
    case "night":
      return [test("sky.night", true)];
    case "outside":
      return [test(away, true)];
    case "nightOutside":
      return [test("sky.night", true), test(away, true)];
    case "home":
      return [test(away, false)];
    case "rain":
      return [test("sky.weather", "rain")];
    case "calm":
      return [{ read: "sky.wind", op: "eq", value: 0 }];
    default:
      return fail();
  }
}
function patchTests(w: World, current: Control, patch: SignalPatch) {
  if (typeof patch === "string") return signalTests(patch, subjectOf(current));
  exact(patch, ["signal", "subject"]);
  const { signal, subject } = patch;
  if (!["outside", "nightOutside", "home"].includes(signal)) return fail();
  if (subject === null) return signalTests(signal);
  const resident = key(subject) ? one(w, subject) : undefined;
  if (resident?.role !== "walker" || !visible(resident)) return fail("请指定当前有效的居民。");
  return signalTests(signal, subject);
}
export function endpoints(w: World, field: Output) {
  const lines = w.circuit?.loads.filter((l) => l.field === field);
  return w.entities.filter((e) => {
    if (!visible(e)) return false;
    if (lines?.some((l) => l.target === e.id)) return true;
    if (lines && !w.entities.some((q) => q.port?.profile.wire)) return false;
    return field === "lit"
      ? typeof e.data.lit === "boolean" || offers(e, "light")
      : !!e.data.food || e.data.servings != null || typeof e.data.chilled === "boolean";
  });
}
export function editable(w: World) {
  return (w.programs ?? []).filter(
    (p) =>
      p.kind === "relate" &&
      p.spec.mode === "while" &&
      /\.(lit|chilled)$/.test(p.spec.to) &&
      p.result !== "对象已移除",
  );
}
const label = (e: Entity) => e.name + " · " + e.id;
const state = (p: Program): RuleSnapshot => ({ spec: structuredClone(p.spec), on: p.on });
function selection(candidates: Candidate[]): Preview {
  if (!candidates.length) return { status: "reject", reason: "找不到可用的目标或法则，原世界未变。" };
  return { status: "choose", reason: "有多个匹配项，请先选定一个。", candidates };
}
function prepare(w: World, draft: RelationDraft): Preview {
  if (draft?.version !== 1) return fail("法则提案版本不支持。");
  let op: Change, previous: RuleSnapshot | undefined;
  if (draft.op === "add") {
    exact(draft, [
      "version",
      "op",
      "field",
      "target",
      "value",
      "when",
      "unless",
      "subject",
      "priority",
      "duration",
    ]);
    if (
      !["lit", "chilled"].includes(draft.field) ||
      typeof draft.value !== "boolean" ||
      !Number.isInteger(draft.priority) ||
      (draft.target !== undefined && !key(draft.target))
    )
      return fail();
    const eligible = endpoints(w, draft.field);
    if (draft.target === undefined && eligible.length !== 1)
      return selection(eligible.map((e) => ({ id: e.id, label: label(e) })));
    const e =
      draft.target === undefined ? eligible[0] : eligible.find((item) => item.id === draft.target);
    if (!e) return fail("目标已移除或能力不可用。");
    draft.target = e.id;
    const { subject } = draft;
    if (
      subject !== undefined &&
      (!key(subject) ||
        one(w, subject)?.role !== "walker" ||
        ![draft.when, draft.unless].some((g) => g === "outside" || g === "nightOutside" || g === "home"))
    )
      return fail("请指定当前有效的居民。");
    if (draft.unless === "always" || draft.when === draft.unless)
      return fail("条件和例外会始终相互抵消。");
    const control: Control = {
      to: e.id + "." + draft.field,
      value: draft.value,
      priority: draft.priority,
      mode: "while",
      when: signalTests(draft.when, subject),
      ...(draft.unless !== undefined ? { unless: signalTests(draft.unless, subject) } : {}),
      ...(draft.duration !== undefined ? timing(w.minute, draft.duration) : {}),
    };
    op = { op: "relate", control, name: e.name + " · " + (draft.field === "lit" ? "照明" : "冷藏") };
  } else if (draft.op === "patch") {
    exact(draft, ["version", "op", "id", "patch"]);
    const list = editable(w);
    if (draft.id === undefined && list.length !== 1)
      return selection(
        list.map((p) => ({ id: p.id, label: p.name + " · " + p.spec.to + " · " + p.id })),
      );
    const p = draft.id === undefined ? list[0] : list.find((q) => q.id === draft.id);
    if (!p || !key(p.id)) return fail("原法则或目标已移除，请重新选择。");
    draft.id = p.id;
    previous = state(p);
    const control = structuredClone(p.spec);
    let on = p.on;
    const patch = draft.patch;
    exact(patch, ["duration", "priority", "enabled", "when", "unless"]);
    if (Object.keys(patch).length !== 1) return fail("每次只能修改一项。");
    if ("duration" in patch) {
      delete control.until;
      delete control.nightOnly;
      Object.assign(control, timing(w.minute, patch.duration));
    } else if ("priority" in patch && Number.isInteger(patch.priority))
      control.priority = patch.priority;
    else if ("enabled" in patch && typeof patch.enabled === "boolean") on = patch.enabled;
    else if ("when" in patch) {
      control.when = patchTests(w, p.spec, patch.when);
      control.any = false;
    } else if ("unless" in patch) {
      if (patch.unless === null) delete control.unless;
      else if (patch.unless === "always") return fail("例外不能始终成立。");
      else control.unless = patchTests(w, p.spec, patch.unless);
    } else return fail();
    if (control.unless?.length && JSON.stringify(control.when) === JSON.stringify(control.unless))
      return fail("条件和例外会始终相互抵消。");
    if (on && control.until != null && control.until <= w.minute)
      return fail("法则已到期，请先修改期限。");
    op = { op: "amend", id: p.id, control, on, name: p.name };
  } else return fail();
  const control = op.control!;
  const id = control.to.split(".")[0];
  const target = one(w, id);
  if (!target || !visible(target)) return fail("目标不可用。");
  const line = w.circuit?.loads.find((l) => l.target + "." + l.field === control.to);
  if (line && (!line.device || !compatible(w, line.device, line.field)))
    return fail("设备已移除或不具备所需能力。");
  const copy = structuredClone(w);
  install(copy, op);
  const after = (op.id ? copy.programs!.find((p) => p.id === op.id) : copy.programs!.at(-1))!;
  const next = state(after);
  if (previous && JSON.stringify(previous) === JSON.stringify(next))
    return { status: "same", reason: "与现有法则相同。" };
  const conflicts = (w.programs ?? [])
    .filter((p) => p.id !== after.id && p.on && p.spec.to === control.to)
    .map((p) => (p.name === p.id ? "已有法则" : p.name) + "（优先级 " + p.spec.priority + "）");
  if (line && !line.connected) conflicts.push("设备未接线，暂时无法运行。");
  return {
    status: "ready",
    world: { minute: w.minute, seed: w.seed, serial: w.serial, seq: w.seq },
    request: draft,
    id: after.id,
    name: after.name,
    target: label(target),
    operation: op,
    previous,
    next,
    conflicts,
    reverse: previous
      ? { op: "amend", id: after.id, control: structuredClone(previous.spec), on: previous.on }
      : { op: "cancel", id: after.id },
  };
}
export function previewRelation(w: World, input: unknown): Preview {
  try {
    return prepare(w, structuredClone(input) as RelationDraft);
  } catch (e) {
    return { status: "reject", reason: e instanceof Error ? e.message : "无法读取法则。" };
  }
}

export function verifyRelation(w: World, preview: Ready) {
  const current = previewRelation(w, preview.request);
  if (current.status !== "ready" || JSON.stringify(preview) !== JSON.stringify(current))
    return fail("世界或目标已改变，请重新预览。");
  return current;
}

export function deadline(c: Control) {
  return c.until == null
    ? "长期"
    : (c.nightOnly ? "仅夜间，" : "") + "第 " + dayNo(c.until) + " 天 " + clock(c.until) + " 截止";
}
export function subjectOf(c: Control) {
  return conditionsOf(c)
    .find((t) => t.read.endsWith(".outsideShelter"))
    ?.read.split(".")[0];
}
