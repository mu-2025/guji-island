import type { PowerBill } from "../contracts/electricity";
import type { ActionReceipt } from "../contracts/ports";
import { validPortEvent } from "./living/experience";
import { decayReceipt } from "./living/meter-events";
import type { ResourceSelection, ResourceWindow, ObservationEvent } from "../contracts/resource-window";
import { causes } from "./causes";
import { readObject } from "./observation";
import { one, visible, type Entity, type World, type Library, type Trace } from "./types";

const sources = new Set(["player", "law", "nature", "system", "guji"]);
const reasons = new Set([
  "running",
  "disconnected",
  "missing",
  "incompatible",
  "idle",
  "paused",
  "outage",
  "insufficient",
  "yielded",
]);
const natural = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const refs = new WeakMap<World, string>();

function read(e: Entity, selection: ResourceSelection) {
  if (!visible(e)) return;
  const { metric } = selection;
  let value: number | undefined, unit: ResourceWindow["unit"];
  if (metric === "stock") {
    const slot = e.port?.profile.stock.find((s) => s.key === selection.key);
    if (!slot) return;
    value = slot.amount;
    unit = slot.unit === "piece" || slot.unit === "pulse" || slot.unit === "bucket" ? slot.unit : "unit";
  } else if (metric === "freshness") {
    if (!(Number(e.data.servings) >= 1 || Number(e.data.fruit) >= 1)) return;
    value = Number(e.data.fresh ?? 100);
    if (value > 100) return;
    unit = "percent";
  } else if (metric === "fruit" || metric === "servings") {
    value = Number(e.data[metric]);
    unit = metric === "fruit" ? "fruit" : "portion";
  } else return;
  if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) return;
  return { value, unit };
}

export function resourceChoices(e: Entity): ResourceSelection[] {
  const { id } = e;
  const choices: ResourceSelection[] = [];
  if (e.data.fresh !== undefined || Number(e.data.decay) > 0 || e.port?.profile.wire === "chilled")
    choices.push({ id, metric: "freshness" });
  choices.push({ id, metric: "fruit" }, { id, metric: "servings" });
  for (const slot of e.port?.profile.stock ?? []) choices.push({ id, metric: "stock", key: slot.key });
  return choices.filter((choice) => read(e, choice));
}

function allocation(t: Trace, bill?: PowerBill): ObservationEvent["allocation"] {
  if (
    !bill ||
    bill.minute !== t.time ||
    t.source !== "system" ||
    t.actors.length !== 1 ||
    t.facts?.length !== 2
  )
    return;
  const [port, reason] = t.facts;
  const channel =
    port === t.actors[0] + ".lit" ? "lit" : port === t.actors[0] + ".chilled" ? "chilled" : undefined;
  if (!channel || !reasons.has(reason)) return;
  const matches = bill.charges.filter((c) => c.port === port && c.reason === reason);
  if (matches.length !== 1) return;
  const { requested, received, priority } = matches[0];
  if (
    ![bill.supply, requested, received, priority].every(natural) ||
    received > requested ||
    priority > 10
  )
    return;
  return { channel, reason: matches[0].reason, requested, received, supply: bill.supply, priority };
}

// Event numbers, including missing references, remain scoped to this window.
// Never parse player text or infer a link from a shared minute.
function trail(
  w: World,
  e: Entity,
  previous: number,
  start: number,
  from: number,
  selection: ResourceSelection,
  before: number,
  after: number,
  bill?: PowerBill,
  actions: readonly ActionReceipt[] = [],
): ResourceWindow["evidence"] {
  const empty = { through: w.serial, root: null, complete: false, events: [] };
  if (before === after) return empty;
  const key = selection.metric === "stock" ? selection.key : selection.metric;
  const matching = actions.filter(
    (r) =>
      r.status === "completed" &&
      r.minute === w.minute - 1 &&
      r.changes.some(
        (c) => c.owner === e.id && c.key === key && c.before === before && c.after === after,
      ),
  );
  const action = matching.length === 1 ? matching[0] : undefined;
  const loss = selection.metric === "freshness" && after < before;
  const no = loss ? w.evidence?.[e.id + ".fresh"] : action?.event;
  if (!natural(no) || no <= previous || no > w.serial) return empty;
  const steps = causes(w.history, no, 32);
  const head = steps[0];
  if (head.kind !== "entry" || head.entry.no !== no || head.entry.time !== w.minute - 1) return empty;
  if (loss) {
    const receipt = decayReceipt(head.entry);
    if (
      head.entry.source !== "nature" ||
      head.entry.actors.length !== 1 ||
      head.entry.actors[0] !== e.id ||
      receipt?.id !== e.id ||
      receipt.before !== before ||
      receipt.after !== after
    )
      return empty;
  } else {
    const port = head.entry.portEvent;
    if (
      !action ||
      !port ||
      !validPortEvent(head.entry) ||
      port.outcome !== "completed" ||
      port.action !== action.action ||
      port.actor.id !== action.actor.id ||
      port.actor.binding !== action.actor.binding ||
      port.target.id !== action.target?.id ||
      port.target.binding !== action.target.binding ||
      !head.entry.actors.includes(e.id)
    )
      return empty;
  }
  const actors = new Map([[e.id, 1]]);
  const events: ObservationEvent[] = [];
  let complete = true;
  for (const step of steps) {
    if (step.kind !== "entry") {
      complete = false;
      continue;
    }
    const t = step.entry;
    if (
      !natural(t.no) ||
      t.no <= start ||
      t.no > w.serial ||
      !natural(t.time) ||
      t.time < from ||
      t.time >= w.minute ||
      !sources.has(t.source) ||
      !t.parents.every((n) => natural(n) && n > 0 && n < t.no)
    ) {
      complete = false;
      continue;
    }
    const id = t.actors[0];
    if (id && !actors.has(id)) actors.set(id, actors.size + 1);
    const basis =
      t.basis === "observed"
        ? "observed"
        : t.basis === "unknown" || !t.parents.length
          ? "unknown"
          : "linked";
    const row = allocation(t, bill);
    if (basis === "unknown") complete = false;
    events.push({
      no: t.no,
      minute: t.time,
      actor: id ? actors.get(id)! : null,
      source: t.source,
      basis,
      parents: t.parents.slice(0, 5),
      ...(t.no === no ? { change: { before, after } } : {}),
      ...(row ? { allocation: row } : {}),
    });
  }
  return { through: w.serial, root: no, complete, events: events.sort((a, b) => a.no - b.no) };
}

function boundary(w: World, selection: ResourceSelection) {
  if (w.laws.some((l) => l.on)) return w.minute;
  if (selection.metric !== "freshness") return;
  const affected = new Set([
    selection.id + ".chilled",
    selection.id + ".fresh",
    selection.id + ".decay",
  ]);
  if (w.circuit?.loads.some((l) => l.target === selection.id && l.field === "chilled")) {
    for (const l of w.circuit.loads) affected.add(l.target + "." + l.field);
    for (const s of w.circuit.sources) affected.add(s.id + ".power");
  }
  let earliest: number | undefined;
  for (const p of w.programs ?? []) {
    const { until, to } = p.spec;
    if (p.on && natural(until) && affected.has(to) && until >= w.minute)
      earliest = Math.min(earliest ?? until, until);
  }
  return earliest;
}

export function observeResource(w: World, lib: Library, target: ResourceSelection) {
  const subject = { ...target };
  const e = one(w, subject.id);
  const initial = e && read(e, subject);
  if (!e || !initial || !natural(w.serial) || !natural(w.minute) || !readObject(w, e, lib).visible)
    throw Error("请选择可用的资源。");
  const binding = e.port?.binding;
  if (!refs.has(w)) refs.set(w, crypto.randomUUID());
  const worldRef = refs.get(w)!,
    branchRef = crypto.randomUUID();
  const samples = [{ minute: w.minute, value: initial.value }];
  const start = w.serial;
  let serial = w.serial,
    revision = 0,
    active = true;
  let evidence: ResourceWindow["evidence"] = {
    through: serial,
    root: null,
    complete: false,
    events: [],
  };
  const live = (world: World) =>
    active && world === w && one(w, subject.id) === e && e.port?.binding === binding;
  const current = (world: World) =>
    live(world) &&
    w.minute === samples.at(-1)!.minute &&
    w.serial === serial &&
    read(e, subject)?.value === samples.at(-1)!.value;
  const stop = () => {
    active = false;
    samples.length = 0;
    evidence.events.length = 0;
  };
  return {
    stop,
    current(
      world: World,
      stamp: Pick<ResourceWindow, "worldRef" | "branchRef" | "revision" | "minute" | "serial">,
    ) {
      return (
        current(world) &&
        stamp.worldRef === worldRef &&
        stamp.branchRef === branchRef &&
        stamp.revision === revision &&
        stamp.minute === w.minute &&
        stamp.serial === serial
      );
    },
    // Called only after the original engine has completed one world minute.
    record(world: World, priorSerial: number, bill?: PowerBill, actions?: readonly ActionReceipt[]) {
      const last = samples.at(-1);
      const next = live(world) && read(e, subject);
      if (
        !last ||
        !next ||
        next.unit !== initial.unit ||
        w.minute !== last.minute + 1 ||
        priorSerial !== serial ||
        !natural(w.serial) ||
        w.serial < serial
      ) {
        stop();
        return false;
      }
      const from = samples.length === 31 ? samples[1].minute : samples[0].minute;
      evidence = trail(w, e, serial, start, from, subject, last.value, next.value, bill, actions);
      serial = w.serial;
      revision++;
      samples.push({ minute: w.minute, value: next.value });
      if (samples.length > 31) samples.shift();
      return true;
    },
    snapshot(world: World, through = serial): ResourceWindow {
      if (!current(world)) throw Error("观察已过期，请重新选择。");
      if (!natural(through) || through > serial) throw Error("事件窗口超出范围。");
      const events = evidence.events.filter((t) => t.no <= through);
      const validThrough = boundary(w, subject);
      return structuredClone({
        version: 1,
        ...(validThrough === undefined ? {} : { validThrough }),
        worldRef,
        branchRef,
        revision,
        minute: w.minute,
        serial,
        metric: subject.metric,
        unit: initial.unit,
        samples,
        evidence: {
          ...evidence,
          through,
          events,
          complete: evidence.complete && events.length === evidence.events.length,
        },
      } satisfies ResourceWindow);
    },
  };
}
