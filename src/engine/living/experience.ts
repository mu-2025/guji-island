// Read only explicit port outcomes. The bounded world log remains the single
// record of what happened. Names, nearby events and model text are not proof.
import { key } from "../properties";
import { one, trace, visible, type World, type Trace } from "../types";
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
    !fields(p, ["version", "actor", "target", "action", "outcome", "expires"]) ||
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
export function forgetExperiences(w: World, actor: Instance) {
  if (!ref(actor) || !exists(w, actor) || one(w, actor.id)?.role !== "walker")
    throw Error("居民已改变。");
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
    const expires = p.expires;
    if (!Number.isSafeInteger(t.time) || t.time < 0 || w.minute <= t.time || w.minute >= expires)
      continue;
    if (++retained > 8) break;
    if (!exists(w, p.target)) continue;
    entries.push({ ...structuredClone(p), source: "settlement", event: t.no, minute: t.time, expires });
  }
  return entries;
}
