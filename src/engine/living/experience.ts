// Only explicit settlement outcomes can affect a resident's next choice.
// The bounded resident copy survives log rotation and replay without chat.
import { key } from "../properties";
import { one, trace, visible, type Entity, type World, type Trace } from "../types";
import type { Instance, PortEvent, Experience } from "../../contracts/ports";
const lifetime = 12;
const fields = (o: object, names: string[]) =>
  !!o &&
  typeof o === "object" &&
  !Array.isArray(o) &&
  Object.keys(o).length === names.length &&
  names.every((name) => Object.hasOwn(o, name));
const ref = (r: Instance) => fields(r, ["id", "binding"]) && key(r.id) && key(r.binding);
const same = (a: Instance, b: Instance) => a.id === b.id && a.binding === b.binding;
const exists = (w: World, r: Instance) => {
  const e = one(w, r.id);
  return (
    e &&
    visible(e) &&
    (e.port || r.binding.startsWith("b") ? e.port?.binding : e.data.portBinding) === r.binding
  );
};
export function validPortEvent(t: Trace) {
  const p = t.portEvent;
  if (
    !p ||
    !fields(p, [
      "version",
      "actor",
      "target",
      "action",
      "outcome",
      "expires",
      ...(p.effort === undefined ? [] : ["effort"]),
    ]) ||
    (p.effort !== undefined &&
      (!fields(p.effort, ["minutes", "walking"]) ||
        !Number.isSafeInteger(p.effort.minutes) ||
        p.effort.minutes < 1 ||
        p.effort.minutes > t.time + 1 ||
        !Number.isSafeInteger(p.effort.walking) ||
        p.effort.walking < 0 ||
        p.effort.walking >= p.effort.minutes)) ||
    p.version !== 1 ||
    !ref(p.actor) ||
    !ref(p.target) ||
    p.actor.id === p.target.id ||
    !(p.outcome === "completed" || p.outcome === "shortage") ||
    typeof p.action !== "string" ||
    p.action.length > 128 ||
    p.expires !== t.time + lifetime + 1 ||
    !Number.isSafeInteger(p.expires) ||
    !Array.isArray(t.actors) ||
    t.source !== "system" ||
    t.basis !== "observed" ||
    t.actors.length !== 2 ||
    t.actors[0] !== p.actor.id ||
    t.actors[1] !== p.target.id ||
    !Number.isSafeInteger(t.no) ||
    t.no < 1
  )
    return false;
  const [recipe, id, binding, ...rest] = p.action.split("/");
  return !rest.length && key(recipe) && id === p.target.id && binding === p.target.binding;
}
export function portEvent(
  minute: number,
  actor: Instance,
  target: Instance,
  action: string,
  outcome: PortEvent["outcome"],
): PortEvent {
  return {
    version: 1,
    actor: { ...actor },
    target: { ...target },
    action,
    outcome,
    expires: minute + lifetime + 1,
  };
}

const cutoff = (actor: Instance) => actor.id + ".experienceCutoff";
export function forgetExperiences(w: World, actor: Instance, control = false) {
  if (!ref(actor) || !exists(w, actor) || one(w, actor.id)?.role !== "walker")
    throw Error("居民已改变。");
  const state = one(w, actor.id)?.port;
  if (state) state.recollections = [];
  if (control) {
    (w.evidence ??= {})[cutoff(actor)] = w.serial;
    return;
  }
  const event = trace(w, {
    source: "player",
    actors: [actor.id],
    basis: "observed",
    parents: [],
    title: "重置本次经历",
    why: "仅清除后续选择使用的旧经历。",
    en: "Earlier experiences no longer affect choices.",
  });
  (w.evidence ??= {})[cutoff(actor)] = event.no;
}
export function experiences(w: World, actor: Instance): Experience[] {
  if (!ref(actor) || !exists(w, actor) || one(w, actor.id)?.role !== "walker") return [];
  const stop = w.evidence?.[cutoff(actor)] ?? 0;
  const recent = w.history.slice(-180);
  // Consult the resident's compact records only once the source has rotated
  // out of the bounded log or a replay has omitted history. Never replace a
  // missing or conflicting observation inside the current log.
  const memory = one(w, actor.id)?.port?.recollections ?? [];
  const oldest = recent.length ? Math.min(...recent.map((t) => t.no)) : w.serial + 1;
  for (const entry of memory) {
    if (entry.event < oldest) recent.push(evidenceOf(entry));
  }
  const seen = new Set<number>(),
    ambiguous = new Set<number>();
  for (const t of recent) {
    if (seen.has(t.no)) ambiguous.add(t.no);
    seen.add(t.no);
  }
  const entries: Experience[] = [];
  // Apply the per-actor cap before checking current target availability.
  // Removing one provider must not bring an older observation back.
  let retained = 0;
  for (const t of recent.sort((a, b) => b.no - a.no)) {
    const p = t.portEvent;
    if (
      t.no <= stop ||
      t.no > w.serial ||
      ambiguous.has(t.no) ||
      !p ||
      !validPortEvent(t) ||
      !same(actor, p.actor)
    )
      continue;
    const copy = memory.find((m) => m.event === t.no);
    if (copy && !agrees(t, copy)) continue;
    const expires = p.expires;
    if (!Number.isSafeInteger(t.time) || t.time < 0 || w.minute <= t.time || w.minute >= expires)
      continue;
    if (++retained > 8) break;
    if (!exists(w, p.target)) continue;
    entries.push({ ...structuredClone(p), source: "settlement", event: t.no, minute: t.time, expires });
  }
  return entries;
}

function evidenceOf(item: Experience): Trace {
  const { source, event, minute, ...p } = item;
  if (source !== "settlement") throw Error("不是已结算的经历。");
  return {
    no: event,
    time: minute,
    source: "system",
    actors: [p.actor?.id, p.target?.id],
    basis: "observed",
    title: "",
    why: "",
    en: "",
    parents: [],
    portEvent: p,
  };
}
export function validateRecollections(w: World, e: Entity) {
  const state = e.port!;
  const { trip, recollections } = state;
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (
    trip !== undefined &&
    (!fields(trip, ["action", "start", "last", "walking"]) ||
      typeof trip.action !== "string" ||
      trip.action.length > 128 ||
      trip.action.split("/").length !== 3 ||
      !trip.action.split("/").every(key) ||
      !state.profile.mission?.catalog.recipes.some((r) => r.id === trip.action.split("/")[0]) ||
      !valid(trip.start) ||
      !valid(trip.last) ||
      !valid(trip.walking) ||
      trip.start > trip.last ||
      trip.last >= w.minute ||
      trip.walking > trip.last - trip.start + 1)
  )
    throw Error("在途行动与世界时间不一致。");
  if (recollections === undefined) return;
  if (!Array.isArray(recollections) || recollections.length > 8 || !state.profile.mission)
    throw Error("近期经历数量或归属无效。");
  let last = w.serial + 1,
    minute = w.minute;
  for (const entry of recollections) {
    if (
      !entry ||
      entry.source !== "settlement" ||
      !valid(entry.minute) ||
      entry.minute >= minute ||
      entry.event >= last ||
      !validPortEvent(evidenceOf(entry)) ||
      entry.actor.id !== e.id ||
      entry.actor.binding !== state.binding ||
      !state.profile.mission.catalog.recipes.some((r) => r.id === entry.action.split("/")[0])
    )
      throw Error("近期经历的来源、时间或绑定与行动不符。");
    const existing = w.history.filter((t) => t.no === entry.event);
    if (existing.length > 1 || (existing.length && !agrees(existing[0], entry)))
      throw Error("近期经历与已有足迹冲突。");
    last = entry.event;
    minute = entry.minute;
  }
}
function agrees(t: Trace, entry: Experience) {
  const p = t.portEvent;
  return (
    t.time === entry.minute &&
    p &&
    validPortEvent(t) &&
    same(p.actor, entry.actor) &&
    p.action === entry.action &&
    p.outcome === entry.outcome &&
    p.effort?.minutes === entry.effort?.minutes &&
    p.effort?.walking === entry.effort?.walking
  );
}

export function noteEffort(w: World, e: Entity, r: import("../../contracts/ports").ActionReceipt) {
  const state = e.port!;
  const trip = state.trip;
  const continuing = trip && trip.action === r.action && trip.last === w.minute - 1;
  const start = continuing ? trip.start : w.minute;
  const walking = continuing ? trip.walking : 0;
  if (r.status === "moving" || r.status === "working") {
    state.trip = {
      action: r.action,
      start,
      last: w.minute,
      walking: walking + Number(r.status === "moving"),
    };
    return;
  }
  delete state.trip;
  if (r.event === undefined) return;
  const t = w.history.findLast((t) => t.no === r.event);
  if (
    !t?.portEvent ||
    !validPortEvent(t) ||
    t.time !== w.minute ||
    t.portEvent.actor.id !== e.id ||
    t.portEvent.actor.binding !== state.binding
  )
    return;
  const effort = { minutes: w.minute - start + 1, walking };
  t.portEvent.effort = effort;
  const seen: Experience = {
    ...structuredClone(t.portEvent),
    event: t.no,
    minute: t.time,
    source: "settlement",
  };
  state.recollections = [seen, ...(state.recollections ?? []).filter((x) => x.expires > w.minute)].slice(
    0,
    8,
  );
}
