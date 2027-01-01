import { portEvent } from "./experience";
import { afterMeal } from "./cultivation";
import { intentName } from "./mission-labels";
import type {
  ActionReceipt,
  ActionView,
  Amount,
  Catalog,
  Demand,
  Instance,
  Nomination,
  Offer,
  Recipe,
  Resource,
  Status,
} from "../../contracts/ports";
import { key } from "../properties";
import {
  attr,
  cap,
  distance,
  isNight,
  movable,
  num,
  one,
  trace,
  visible,
  type Entity,
  type Library,
  type World,
} from "../types";
import { appetite, foodLabels, offers } from "./semantics";
import { index, reach, sees, terrain, type Habitat, type MapView } from "./perception";

// Original isolated scenes use flat fields. An installed profile always takes
// precedence and never discovers an unregistered object's data as a provider.
const field = (k: string) => "stock_" + k;
const denomination = (k: string) => "unit_" + k;
export const validKey = (s: string) => key(s) && s.length <= 32;
const count = (n: number, max = 100000) => Number.isSafeInteger(n) && n > 0 && n <= max;
const matches = (a: Instance, b: Instance) => a.id === b.id && a.binding === b.binding;
export const exact = (v: object, keys: string[]) =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).every((k) => keys.includes(k));
function invalid(message: string): never {
  throw Error(message);
}
const slots = (schema: Catalog) => new Map(schema.resources.map((r) => [r.key, r]));
const validInstance = (ref: Instance) =>
  exact(ref, ["id", "binding"]) && key(ref.id) && key(ref.binding);

export function validateCatalog(schema: Catalog) {
  if (
    !exact(schema, ["version", "resources", "recipes"]) ||
    schema.version !== 1 ||
    !Array.isArray(schema.resources) ||
    !Array.isArray(schema.recipes) ||
    !count(schema.resources.length, 32) ||
    !count(schema.recipes.length, 32)
  )
    invalid("能力声明版本或数量无效。");
  for (const r of schema.resources)
    if (
      !exact(r, ["key", "unit", "capacity"]) ||
      !validKey(r.key) ||
      !validKey(r.unit) ||
      !count(r.capacity)
    )
      invalid("资源标识、单位或容量无效。");
  const resources = slots(schema);
  const ids = new Set<string>();
  if (resources.size !== schema.resources.length) invalid("资源声明重复。");
  for (const a of schema.recipes) {
    if (
      !exact(a, [
        "id",
        "capability",
        "target",
        "when",
        "range",
        "duration",
        "require",
        "spend",
        "give",
      ]) ||
      !validKey(a.id) ||
      ids.has(a.id) ||
      !validKey(a.capability) ||
      !["always", "day", "night"].includes(a.when) ||
      !count(a.duration, 1440) ||
      !Number.isFinite(a.range) ||
      a.range < 0 ||
      a.range > 2 ||
      !a.target ||
      typeof a.target !== "object" ||
      !("group" in a.target
        ? exact(a.target, ["group"]) && validKey(a.target.group)
        : validInstance(a.target))
    )
      invalid("行动、绑定、距离或时长无效。");
    ids.add(a.id);
    for (const list of [a.require === undefined ? [] : a.require, a.spend, a.give]) {
      if (
        !Array.isArray(list) ||
        list.length > 8 ||
        (!list.length && (list === a.spend || list === a.give))
      )
        invalid("行动必须声明有界的消耗和产出。");
      const seen = new Set<string>();
      for (const item of list) {
        if (
          !exact(item, ["owner", "key", "unit", "amount"]) ||
          !["actor", "provider"].includes(item.owner)
        )
          invalid("资源归属无效。");
        const slot = resources.get(item.key),
          name = item.owner + "." + item.key;
        if (!slot || slot.unit !== item.unit) invalid("资源或单位不匹配。");
        if (seen.has(name) || !count(item.amount, slot.capacity)) invalid("用量越界或重复。");
        seen.add(name);
      }
    }
    if (a.spend.some((cost) => a.give.some((g) => cost.key === g.key && cost.owner === g.owner)))
      invalid("同一库存不能同时作为消耗和产出。");
  }
}

export function identity(e: Entity): Instance {
  const binding = e.port?.binding ?? e.data.portBinding;
  if (typeof binding !== "string" || !key(binding)) invalid("对象尚未接入端口。");
  return { id: e.id, binding };
}

// Opt-in at scene creation only. The generation prevents a replacement with
// the same id in the same minute from inheriting a stale individual binding.
export function enroll(
  w: World,
  e: Entity,
  group: string,
  resources: Resource[],
  initial: Record<string, number>,
): Instance {
  if (
    !key(e.id) ||
    one(w, e.id) !== e ||
    !validKey(group) ||
    e.port ||
    e.data.portBinding != null ||
    !Number.isSafeInteger(w.seq + 1) ||
    !Array.isArray(resources) ||
    resources.length > 32 ||
    resources.length !== new Set(resources.map((r) => r.key)).size
  )
    invalid("对象或绑定无效。");
  const balances: Record<string, number | string> = {};
  for (const [k, n] of Object.entries(initial)) {
    const r = resources.find((item) => item.key === k);
    if (
      !r ||
      !validKey(k) ||
      !validKey(r.unit) ||
      !count(r.capacity) ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      n > r.capacity ||
      Object.hasOwn(e.data, field(k)) ||
      Object.hasOwn(e.data, denomination(k))
    )
      invalid("初始库存无效。");
    balances[field(k)] = n;
    balances[denomination(k)] = r.unit;
  }
  // Reserve space for the last minute, current action and elapsed duration.
  if (Object.keys(e.data).length + Object.keys(balances).length + 5 > 56) invalid("对象属性空间不足。");
  Object.assign(e.data, balances, { portGroup: group, portBinding: "p" + ++w.seq });
  return identity(e);
}
export function goal(view: ActionView, schema: Catalog, demand: Demand) {
  const slot = slots(schema).get(demand.key),
    name = view.actor.id + "." + demand.key;
  if (
    !slot ||
    slot.unit !== demand.unit ||
    !count(demand.minimum, slot.capacity) ||
    !Object.hasOwn(view.stock, name)
  )
    invalid("需求缺少对应库存、单位或合法目标。");
  return { key: name, minimum: demand.minimum };
}
function bound(q: Entity, recipe: Recipe) {
  if (!key(q.id) || !key(q.port?.binding ?? q.data.portBinding)) return false;
  return "group" in recipe.target
    ? (q.port?.profile.group ?? q.data.portGroup) === recipe.target.group
    : matches(identity(q), recipe.target);
}
function readBalance(e: Entity, slot: Resource) {
  if (e.port) {
    const { mission, harvest } = e.port.profile;
    if (mission?.nutrition && mission.demand.key === slot.key) {
      if (slot.unit !== mission.demand.unit || slot.capacity !== 1 || !Number.isFinite(e.data.hunger))
        return;
      return Number(+e.data.hunger < cap(num(e, "appetite", 52), 1, 100));
    }
    if (harvest && harvest.key === slot.key) {
      const n = e.data.fruit ?? 0;
      return slot.unit === harvest.unit &&
        slot.capacity === harvest.capacity &&
        typeof n === "number" &&
        Number.isSafeInteger(n) &&
        n >= 0 &&
        n <= slot.capacity
        ? n
        : undefined;
    }
    const balance = e.port.profile.stock.find((r) => r.key === slot.key);
    if (!balance || balance.unit !== slot.unit || balance.capacity !== slot.capacity) return;
    return Number.isSafeInteger(balance.amount) && balance.amount >= 0 && balance.amount <= slot.capacity
      ? balance.amount
      : undefined;
  }
  const k = slot.key;
  if (e.data[denomination(k)] !== slot.unit) return;
  const n = e.data[field(k)];
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= slot.capacity
    ? n
    : undefined;
}
function unavailable(
  stock: Record<string, number>,
  capacity: Record<string, number>,
  a: Offer,
): Offer["unavailable"] {
  if (Object.entries(a.require).some(([k, n]) => stock[k] < n)) return "require";
  if (Object.entries(a.spend).some(([k, n]) => stock[k] < n)) return "shortage";
  if (Object.entries(a.give).some(([k, n]) => stock[k] + n > capacity[k])) return "capacity";
}
function quote(
  schema: Catalog,
  actor: Entity,
  provider: Entity,
  recipe: Recipe,
  site: number,
  steps: number,
) {
  const stock: Record<string, number> = {},
    capacities: Record<string, number> = {};
  const target = identity(provider);
  const resources = slots(schema);
  let fault: "inventory" | "unit" | undefined;
  function quantities(list: Amount[]) {
    const result: Record<string, number> = {};
    for (const item of list) {
      const e = item.owner === "actor" ? actor : provider;
      const k = e.id + "." + item.key,
        slot = resources.get(item.key)!;
      const n = readBalance(e, slot);
      if (n === undefined) {
        const unit = e.port
          ? e.port.profile.stock.find((r) => r.key === item.key)?.unit
          : e.data[denomination(item.key)];
        fault = unit !== undefined && unit !== slot.unit ? "unit" : "inventory";
        continue;
      }
      stock[k] = n;
      capacities[k] = slot.capacity;
      result[k] = item.amount;
    }
    return result;
  }
  const action: Offer = {
    id: [recipe.id, target.id, target.binding].join("/"),
    target,
    site,
    steps,
    duration: recipe.duration,
    remaining: recipe.duration,
    require: quantities(recipe.require ?? []),
    spend: quantities(recipe.spend),
    give: quantities(recipe.give),
  };
  if (fault) return { fault };
  action.unavailable = unavailable(stock, capacities, action);
  return { stock, capacities, action };
}
type Unavailable = { id: string; reason: Status };
const order = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Diagnostics stay with the simulator. A planner only receives view, containing
// the actor's own slots and the minimum inventory of observed actions.
export function inspectPorts(w: World, actor: Entity, schema: Catalog, map: MapView) {
  validateCatalog(schema);
  if (one(w, actor.id) !== actor || !visible(actor)) invalid("行动者不在当前世界。");
  const at = index(map.h, actor);
  if (at < 0) invalid("行动者不在可导航区域。");
  const view: ActionView = {
    version: 1,
    minute: w.minute,
    actor: identity(actor),
    at,
    stock: {},
    capacities: {},
    actions: [],
  };
  for (const slot of schema.resources) {
    const n = readBalance(actor, slot);
    if (n !== undefined) {
      const k = actor.id + "." + slot.key;
      view.stock[k] = n;
      view.capacities[k] = slot.capacity;
    }
  }
  const routes = reach(map, at);
  const sight = cap(num(actor, "sight", 4.5), 0.1, 18);
  const rejected: Unavailable[] = [];
  let exceeded = false;
  const entries = w.entities
    .filter((e) => e !== actor && (actor.port ? e.port : !e.port && e.data.portBinding))
    .sort(order);
  scan: for (const a of [...schema.recipes].sort(order)) {
    let found = false;
    for (const target of entries) {
      if (!bound(target, a)) continue;
      found = true;
      const id = [a.id, target.id, identity(target).binding].join("/");
      const reject = (reason: Status) => {
        if (rejected.length < 32) rejected.push({ id, reason });
      };
      if (!visible(target) || index(map.h, target) < 0 || !sees(map, actor, target, sight, target.id)) {
        reject("unseen");
        continue;
      }
      if (target.port?.plot && a.give.some((g) => g.owner === "provider" && g.key === "fruit")) {
        reject("ineligible");
        continue;
      }
      if (
        (target.port && !target.port.profile.provides.includes(a.capability)) ||
        !offers(target, a.capability)
      ) {
        reject("capability");
        continue;
      }
      const mission = actor.port?.profile.mission;
      if (
        mission?.nutrition &&
        a.give.some((g) => g.owner === "actor" && g.key === mission.demand.key) &&
        (!appetite(actor)(foodLabels(target, "fruit")).allowed ||
          attr(target, "edible") === false ||
          num(target, "fresh", 100) <= 0)
      ) {
        reject("ineligible");
        continue;
      }
      const phase = target.port?.profile.when ?? "always";
      if (
        [a.when, phase].some((when) => when !== "always" && isNight(w.minute) !== (when === "night"))
      ) {
        reject("closed");
        continue;
      }
      // Slow walkers may reach a usable position before the centre of the
      // next cell. Do not bill a spurious leg or drop the elapsed duration.
      const site =
        distance(actor, target) <= a.range
          ? at
          : routes.queue.find(
              (i) =>
                distance(map.nodes[i], target) <= a.range &&
                sees(map, map.nodes[i], target, a.range, target.id),
            );
      if (site === undefined) {
        reject("unreachable");
        continue;
      }
      const offer = quote(schema, actor, target, a, site, routes.steps[site]);
      if (offer.fault) {
        reject(offer.fault);
        continue;
      }
      if (view.actions.length >= 32) {
        exceeded = true;
        break scan;
      }
      Object.assign(view.stock, offer.stock);
      Object.assign(view.capacities, offer.capacities);
      const d = actor.port ?? actor.data;
      if (site === at && distance(actor, target) > a.range)
        offer.action.approach = distance(actor, map.nodes[at]);
      if (
        d.portJob === id &&
        d.portMinute === String(w.minute - 1) &&
        distance(actor, target) <= a.range &&
        Number.isSafeInteger(d.portElapsed) &&
        Number(d.portElapsed) > 0 &&
        Number(d.portElapsed) < a.duration
      )
        offer.action.remaining -= Number(d.portElapsed);
      view.actions.push(offer.action);
    }
    if (!found && rejected.length < 32) rejected.push({ id: a.id, reason: "missing" });
  }
  return { view, rejected, exceeded };
}

export const nominate = (view: ActionView, action: string): Nomination => ({
  version: 1,
  minute: view.minute,
  actor: { ...view.actor },
  action,
});
export function isCurrent(w: World, actor: Entity, proposal: Nomination) {
  return (
    exact(proposal, ["version", "minute", "actor", "action"]) &&
    proposal.version === 1 &&
    proposal.minute === w.minute &&
    validInstance(proposal.actor) &&
    matches(proposal.actor, identity(actor)) &&
    typeof proposal.action === "string" &&
    proposal.action.length <= 128
  );
}
export function held(w: World, e: Entity) {
  // Physics and following still run even if automatic life is disabled.
  const follow = attr(e, "follow");
  const leader = typeof follow === "string" ? one(w, follow) : undefined;
  return (
    !!(leader && leader !== e && visible(leader)) ||
    attr(e, "body") === "dynamic" ||
    !movable(e) ||
    !!e.hunt ||
    !!attr(e, "anchor") ||
    !!attr(e, "still") ||
    !!attr(e, "sleeping") ||
    !!(e.dest && e.action === "moving")
  );
}

// Rebuild terrain and re-read every touched balance
// immediately before committing the whole exchange. Renew a multi-minute job
// once per world minute. A gap or change of provider restarts its duration.
export function usePort(
  w: World,
  actor: Entity,
  schema: Catalog,
  lib: Library,
  h: Habitat,
  proposal: Nomination,
): ActionReceipt {
  const ref = identity(actor);
  const receipt: ActionReceipt = {
    version: 1,
    minute: w.minute,
    actor: ref,
    action: "",
    status: "invalid",
    changes: [],
  };
  const finish = (status: Status): ActionReceipt => ({ ...receipt, status });
  if (one(w, actor.id) !== actor || !visible(actor)) return finish("missing");
  if (index(h, actor) < 0) return finish("unreachable");
  if (!isCurrent(w, actor, proposal)) return finish("stale");
  receipt.action = proposal.action;
  const d = actor.port ?? actor.data;
  if (d.portMinute === String(w.minute)) return finish("duplicate");
  if (held(w, actor)) return finish("held");
  const { view, rejected, exceeded } = inspectPorts(w, actor, schema, terrain(w, lib, h));
  const option = view.actions.find((a) => a.id === proposal.action);
  if (!option)
    return finish(
      rejected.find((e) => e.id === proposal.action)?.reason ?? (exceeded ? "budget" : "missing"),
    );
  receipt.target = option.target;
  const target = one(w, option.target.id)!;
  const rule = schema.recipes.find((a) => a.id === option.id.split("/")[0])!;
  if (distance(actor, target) > rule.range) return finish("distance");
  if (option.unavailable === "shortage") {
    receipt.shortageOwners = [
      ...new Set(
        Object.entries(option.spend)
          .filter(([name, n]) => view.stock[name] < n)
          .map(([name]) => name.split(".")[0]),
      ),
    ];
  }
  if (option.unavailable) return finish(option.unavailable);
  const progress = rule.duration - option.remaining;
  // Do not expand an already full legacy property bag past the backup
  // limit. The exchange must still be all-or-nothing.
  if (
    actor.port?.profile.mission?.nutrition &&
    rule.give.some((g) => g.owner === "actor" && g.key === actor.port?.profile.mission?.demand.key) &&
    !Object.hasOwn(actor.data, "lastMeal") &&
    Object.keys(actor.data).length >= 56
  )
    return finish("capacity");
  if (
    target.port?.profile.harvest &&
    rule.give.some((g) => g.owner === "provider" && g.key === "fruit") &&
    !Object.hasOwn(target.data, "fruit") &&
    Object.keys(target.data).length >= 56
  )
    return finish("capacity");
  if (new Set([...Object.keys(d), "portMinute", "portJob", "portElapsed"]).size > 56)
    return finish("capacity");
  d.portMinute = String(w.minute);
  if (progress + 1 < rule.duration) {
    d.portJob = option.id;
    d.portElapsed = progress + 1;
    return finish("working");
  }
  delete d.portJob;
  delete d.portElapsed;
  for (const [values, sign] of [
    [option.spend, -1],
    [option.give, 1],
  ] as const) {
    for (const [name, n] of Object.entries(values)) {
      const [owner, k] = name.split(".");
      const before = view.stock[name];
      const after = before + sign * n;
      receipt.changes.push({
        owner,
        key: k,
        unit: schema.resources.find((r) => r.key === k)!.unit,
        before,
        after,
      });
    }
  }
  for (const change of receipt.changes) {
    const owner = one(w, change.owner)!;
    const profile = owner.port?.profile;
    const mission = profile?.mission;
    if (owner === actor && mission?.nutrition && change.key === mission.demand.key) {
      change.key = "hunger";
      change.unit = "points";
      change.before = +actor.data.hunger;
      change.after = cap(change.before - mission.nutrition, 0, 100);
      actor.data.hunger = change.after;
      actor.data.lastMeal = target.name;
    } else if (profile?.harvest?.key === change.key) owner.data.fruit = change.after;
    else if (profile) profile.stock.find((r) => r.key === change.key)!.amount = change.after;
    else owner.data[field(change.key)] = change.after;
  }
  receipt.event = trace(w, {
    ...(actor.role === "walker"
      ? { portEvent: portEvent(w.minute, ref, option.target, proposal.action, "completed") }
      : {}),
    source: "system",
    basis: "observed",
    parents: [],
    actors: [actor.id, target.id],
    title:
      actor.name + " · " + (actor.port ? intentName(rule.id) + " · " + target.name : rule.capability),
    why: "核对目标、距离和库存后完成交换。",
    en: "The exchange completed.",
    facts: receipt.changes.map(
      (c) =>
        c.owner +
        "." +
        c.key +
        " " +
        Number(c.before.toFixed(3)) +
        " → " +
        Number(c.after.toFixed(3)) +
        " " +
        c.unit,
    ),
  }).no;
  if (
    actor.port?.profile.mission?.nutrition &&
    receipt.changes.some((c) => c.owner === target.id && c.key === "fruit" && c.after < c.before) &&
    receipt.changes.some((c) => c.owner === actor.id && c.key === "hunger" && c.after < c.before)
  )
    afterMeal(w, actor, target);
  return finish("completed");
}

// The successful party and the resident that reached an empty counter
// have separate outcomes. A missing tool is never a provider failure.
export function settlePort(
  w: World,
  e: Entity,
  catalog: Catalog,
  lib: Library,
  h: Habitat,
  proposal: Nomination,
) {
  const r = usePort(w, e, catalog, lib, h, proposal);
  if (!r.target || r.status !== "shortage" || r.event !== undefined || r.minute !== w.minute) return r;
  const target = r.target,
    actor = one(w, r.actor.id)!;
  r.event = trace(w, {
    ...(r.shortageOwners?.includes(target.id)
      ? { portEvent: portEvent(w.minute, r.actor, target, r.action, "shortage") }
      : {}),
    title: actor.name + " 到达时库存不足",
    en: "Stock was insufficient on arrival.",
    why: "临近执行时再次核对库存，没有扣减或到账。",
    actors: [actor.id, target.id],
    parents: [],
    source: "system",
    basis: "observed",
    facts: [r.action, r.status],
  }).no;
  return r;
}
