import type { Duration, RelationDraft, Signal } from "../contracts/relations";
import { clock, one, visible, type Change, type World } from "../engine/types";
import { install, type Control, type Test } from "../engine/living/programs";
import { relationPhrase } from "../engine/phrases";
import {
  editable,
  endpoints,
  previewRelation,
  signalTests,
  timing,
  verifyRelation,
} from "../engine/relations";
import {
  candidateName,
  describeRule,
  effectName,
  objectName,
  programName,
  testName,
  timing as timeText,
} from "./law-text";
import { ruleOptions } from "./law-options";

type Trigger = { text: string; tests: Test[]; signal?: Signal; subject?: string };
type Effect = { text: string; to: string; value: Control["value"] };
export type Suggestion =
  | { kind: "ready"; sentence: string; name: string; editing: boolean; confirm: (w: World) => Change }
  | { kind: "choose"; options: { label: string; select: () => Suggestion }[] }
  | { kind: "clarify"; message: string };

const clarify = (message: string): Suggestion => ({ kind: "clarify", message });

function sentence(w: World, spec: Control, on: boolean) {
  if (!on) return "暂停这条法则。";
  const time = timeText(spec);
  const priority = spec.priority ?? 0;
  const order = priority > 5 ? "比普通法则优先。" : priority < 5 ? "排在普通法则之后。" : "";
  return describeRule(w, spec) + (time ? time + "。" : "") + order;
}
function preview(w: World, draft: RelationDraft): Suggestion {
  const plan = previewRelation(w, draft);
  if (plan.status === "choose")
    return {
      kind: "choose",
      options: plan.candidates.map((c) => ({
        label: candidateName(w, c.id, draft.op === "patch"),
        select: () =>
          preview(w, draft.op === "add" ? { ...draft, target: c.id } : { ...draft, id: c.id }),
      })),
    };
  if (plan.status !== "ready") return clarify(plan.reason);
  const spec = plan.next.spec;
  return {
    kind: "ready",
    name: plan.name === plan.id ? effectName(w, spec) : plan.name,
    sentence: sentence(w, spec, plan.next.on),
    editing: !!plan.previous,
    confirm: (current) => verifyRelation(current, plan).operation,
  };
}

function choices(w: World) {
  const triggers: Trigger[] = [];
  const effects: Effect[] = [];
  const trigger = (signal: Signal, subject?: string) => {
    const tests = signalTests(signal, subject);
    triggers.push({ text: tests.map((t) => testName(w, t)).join("且"), tests, signal, subject });
  };
  for (const signal of ["always", "night", "rain", "calm", "outside", "home", "nightOutside"] as const)
    trigger(signal);
  for (const e of w.entities.filter((e) => visible(e) && e.role === "walker"))
    for (const s of ["outside", "home", "nightOutside"] as const) trigger(s, e.id);
  const { conditions, outputs } = ruleOptions(w);
  for (const [read, text, value] of conditions) {
    if (read === "sky.night" || read === "sky.weather") continue;
    triggers.push({ text, tests: [{ read, op: typeof value === "number" ? "gt" : "eq", value }] });
  }
  for (const field of ["lit", "chilled"] as const)
    for (const e of endpoints(w, field))
      for (const value of [true, false]) {
        const control = { to: e.id + "." + field, value };
        effects.push({ ...control, text: effectName(w, control) });
      }
  for (const [to, , value] of outputs) {
    if (to.endsWith(".lit") || to.endsWith(".chilled")) continue;
    const control = { to, value };
    effects.push({ ...control, text: effectName(w, control) });
  }
  const rules = editable(w);
  return { triggers, effects, rules };
}

function fail(): never {
  throw Error("无法完整确认这条法则。请换个说法。");
}
function exact(value: unknown, fields: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !fields.includes(key))
  )
    fail();
  return value as Record<string, unknown>;
}
function at<T>(list: T[], n: unknown): T {
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 1 || n > list.length) fail();
  return list[n - 1];
}
function add(
  w: World,
  when: Trigger,
  effect: Effect,
  priority: number,
  unless?: Trigger,
  duration?: Duration,
): Suggestion {
  const [target, field] = effect.to.split(".");
  if (
    !Number.isInteger(priority) ||
    priority < 0 ||
    priority > 10 ||
    unless === when ||
    unless?.signal === "always"
  )
    fail();
  if (duration !== undefined) timing(w.minute, duration);
  if (
    (field === "lit" || field === "chilled") &&
    typeof effect.value === "boolean" &&
    when.signal &&
    (!unless || unless.signal)
  ) {
    const subject = when.subject ?? unless?.subject;
    if (
      subject &&
      [when, unless].some(
        (s) =>
          s?.signal && ["outside", "nightOutside", "home"].includes(s.signal) && s.subject !== subject,
      )
    )
      fail();
    return preview(w, {
      version: 1,
      op: "add",
      target,
      field,
      value: effect.value,
      when: when.signal,
      priority,
      ...(unless ? { unless: unless.signal } : {}),
      ...(subject ? { subject } : {}),
      ...(duration ? { duration } : {}),
    });
  }
  const control: Control = {
    to: effect.to,
    value: effect.value,
    mode: "while",
    priority,
    when: when.tests,
    ...(unless ? { unless: unless.tests } : {}),
    ...(duration ? timing(w.minute, duration) : {}),
  };
  const operation: Change = { op: "relate", name: effect.text, control };
  const check = (world: World) => {
    install(structuredClone(world), operation);
    return structuredClone(operation);
  };
  check(w);
  return {
    kind: "ready",
    sentence: sentence(w, control, true),
    name: effect.text,
    editing: false,
    confirm: check,
  };
}

// Only select capabilities already present on this island. A model cannot supply
// an object identifier, a control path, an executable script or result text.
export function ruleRequest(w: World, text: string, editing?: string) {
  const menu = choices(w);
  if (editing) {
    menu.rules = menu.rules.filter((r) => r.id === editing);
    if (menu.rules.length !== 1) fail();
  }
  const input = {
    text,
    now: clock(w.minute),
    ...(editing ? { edit: true } : {}),
    conditions: menu.triggers.map((t) => t.text),
    effects: menu.effects.map((t) => t.text),
    rules: menu.rules.map(
      (r) =>
        programName(w, r) +
        " · " +
        sentence(w, r.spec, true) +
        " 优先级 " +
        (r.spec.priority ?? 0) +
        (r.on ? "" : "（已暂停）"),
    ),
  };
  const body = JSON.stringify(input);
  if (
    !text.trim() ||
    text.length > 500 ||
    body.length > 32000 ||
    [input.conditions, input.effects, input.rules].some(
      (a) => a.length > 384 || a.some((s) => s.length > 500),
    )
  )
    throw Error("请缩小范围，或在高级设置里选择目标。");
  function read(raw: string): Suggestion {
    if (typeof raw !== "string" || raw.length > 2000) fail();
    const data: unknown = JSON.parse(raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1"));
    if (!data || typeof data !== "object" || !("op" in data)) fail();
    if (data.op === "ask") {
      const { need } = exact(data, ["op", "need"]);
      return clarify(
        need === "target"
          ? "你想让哪个物体变化？请写上它的名字。"
          : need === "condition"
            ? "什么时候要这样做？"
            : "暂时做不到这件事。试试一次只说一个条件和一个动作。",
      );
    }
    const { triggers, effects, rules } = menu;
    if (data.op === "edit") {
      const item = exact(data, ["op", "rule", "patch"]);
      const selected = at(rules, item.rule);
      const patch = exact(item.patch, ["priority", "duration", "enabled", "when", "unless"]);
      if (Object.keys(patch).length !== 1) fail();
      for (const key of ["when", "unless"]) {
        if (!(key in patch) || (key === "unless" && patch[key] === null)) continue;
        const t = at(triggers, patch[key]);
        if (!t.signal) fail();
        patch[key] =
          t.signal === "outside" || t.signal === "nightOutside" || t.signal === "home"
            ? { signal: t.signal, subject: t.subject ?? null }
            : t.signal;
      }
      const plan = { version: 1, op: "patch", id: selected.id, patch } as RelationDraft;
      return preview(w, plan);
    }
    if (data.op !== "add" || editing) fail();
    const item = exact(data, ["op", "when", "effect", "priority", "unless", "duration"]);
    const priority = "priority" in item ? item.priority : 5;
    if (typeof priority !== "number") fail();
    return add(
      w,
      at(triggers, item.when),
      at(effects, item.effect),
      priority,
      "unless" in item ? at(triggers, item.unless) : undefined,
      item.duration as Duration | undefined,
    );
  }
  return { body, read };
}

// Short, exact matches work even when no model is connected. Do not strip
// unfamiliar clauses or partially apply a request with multiple effects.
export function localRule(w: World, text: string, editing?: string): Suggestion | undefined {
  const raw = text
    .normalize("NFKC")
    .trim()
    .replace(/[。.!！]$/, "")
    .trim();
  let request: RelationDraft | undefined;
  try {
    request = relationPhrase(raw);
  } catch {}
  if (editing) return request?.op === "patch" ? preview(w, { ...request, id: editing }) : undefined;
  if (request) return preview(w, request);
  const key = (s: string) => s.replace(/[\s·]/g, "");
  const normalized = key(raw)
    .replace(/^如果|^当/, "")
    .replace(/^天黑(?:了|后|以后)/, "天黑")
    .replace(/^天黑,?如果/, "天黑");
  const { triggers, effects } = choices(w);
  for (const t of triggers) {
    const candidates = [key(t.text)];
    if (t.subject && t.signal === "nightOutside") {
      const who = objectName(w, t.subject);
      candidates.push("天黑" + who + "还没回家", "天黑" + who + "还在外面", "天黑且" + who + "还没回家");
    }
    if (t.signal === "night") candidates.push("入夜", "晚上", "天黑");
    for (const prefix of candidates) {
      if (!normalized.startsWith(prefix)) continue;
      const rest = normalized.slice(prefix.length).replace(/^(?:时|的时候)?[,]?(?:就|请)?/, "");
      const valid = effects.filter(
        (e) =>
          rest === key(e.text) ||
          (e.to.endsWith(".lit") &&
            e.value &&
            (rest === "开灯" || rest === "打开" + one(w, e.to.split(".")[0])?.name)),
      );
      if (valid.length === 1) return add(w, t, valid[0], 5);
      if (valid.length > 1)
        return {
          kind: "choose",
          options: valid.map((e) => ({ label: e.text, select: () => add(w, t, e, 5) })),
        };
    }
  }
  return;
}
