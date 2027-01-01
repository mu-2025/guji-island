import type { Motor, MotionResult, Stroke } from "../../contracts/mechanics";
import {
  cap,
  distance,
  isNight,
  movable,
  num,
  one,
  sky,
  trace,
  visible,
  type Entity,
  type Library,
  type World,
} from "../types";
import { worldY } from "../position";
import {
  bodyRadius,
  bodyHeight,
  solidBody,
  gravity,
  stepSeconds,
  substeps,
  reportContacts,
  type Contact,
} from "./physics";
import {
  canCarry,
  heldLift,
  levelOf,
  epsilon,
  reach,
  sameMotor,
  motors,
  motorKey,
  motionLabels,
} from "./hoist";

type Body = Entity & { hoist: NonNullable<Entity["hoist"]> };
type Claim = {
  lift: Body;
  from: number;
  to: number;
  mass: number;
  resistance: number;
  status: MotionResult;
  obstacle?: string;
  availableForce?: number;
};
type Supply = {
  provider: Entity;
  available: number;
  force: number;
  stock?: { amount: number };
  claims: Claim[];
};
const rated = 24 * stepSeconds,
  efficiency = 0.8;
export const decimal = (n: number) => String(Math.round(n * 1000) / 1000);

const motionText: Record<MotionResult, string> = {
  rising: "The lift is going up.",
  lowering: "The lift is going down.",
  top: "The lift has reached the top.",
  base: "The lift is back on the ground.",
  hold: "The brake is holding the lift in place.",
  open: "The shaft is disconnected.",
  missing: "The lift needs a new connection.",
  busy: "Another action is moving the lift.",
  far: "The power source is too far away.",
  hidden: "Part of the lift system is hidden.",
  locked: "The lift is locked in place.",
  calm: "The wind has stopped.",
  empty: "The battery is empty.",
  closed: "The power source is off for now.",
  heavy: "The load is too heavy for this gear.",
  contact: "Something is blocking the lift.",
  invalid: "The lift cannot run with these settings.",
};

// Only the wind that actually reached the wheel can explain the outcome.
// A script overlay without field evidence must not inherit a prior edit.
function windInput(w: World) {
  const active = w.programs?.find((p) => p.won && p.spec.to === "sky.wind");
  if (active?.event && active.spec.effect === "overlay") return { parent: active.event };
  if (w.envFx.wind != null) return { unknown: true };
  const parent = w.evidence?.["sky.wind"];
  return { parent: parent === w.envCause ? parent : undefined };
}

function supply(w: World, motor: Motor): Supply {
  const provider = one(w, motor.id)!;
  const wind = cap(sky(w).wind, 0, 1);
  const stock =
    motor.kind === "battery" ? provider.port!.profile.stock.find((s) => s.key === "battery") : undefined;
  const fraction = stock ? Number(stock.amount > 0) : wind;
  return {
    provider,
    available: rated * fraction ** 3,
    force: 36 * fraction ** 2,
    stock,
    claims: [],
  };
}

// Sweep the shared vertical collision proxies, including in-between
// positions. A kinematic lift has a brake; it never falls through a jam.
function clearance(w: World, lib: Library, claim: Claim, up: boolean) {
  const e = claim.lift;
  const y = worldY(w, e),
    top = y + bodyHeight(e, lib),
    radius = bodyRadius(e, lib);
  let gap = Infinity;
  for (const q of w.entities) {
    if (q === e || !solidBody(q) || distance(e, q) >= radius + bodyRadius(q, lib)) continue;
    const base = worldY(w, q),
      end = base + bodyHeight(q, lib);
    if (up ? end <= y + epsilon : base >= top - epsilon) continue;
    const room = up ? base - top : y - end;
    if (room < gap) {
      gap = Math.max(0, room);
      claim.obstacle = q.id;
    }
  }
  return gap;
}
function travel(w: World, lib: Library, c: Claim, distanceBudget: number, up: boolean) {
  const initial = c.from;
  const gap = clearance(w, lib, c, up);
  const limit = up ? c.lift.hoist.control.limit - initial : initial;
  const allowed = Math.min(limit, gap);
  let travel = 0;
  const step = distanceBudget / substeps;
  for (let n = 0; n < substeps; n++) {
    travel = Math.min(allowed, travel + step);
    if (travel >= allowed) break;
  }
  if (gap <= limit && travel + epsilon >= gap) {
    c.status = "contact";
  } else {
    delete c.obstacle;
    c.status = travel + epsilon >= limit ? (up ? "top" : "base") : up ? "rising" : "lowering";
  }
  if (travel > epsilon) {
    c.to = initial + (up ? travel : -travel);
    c.lift.data.y = c.to;
  }
}
function finish(w: World, c: Claim, available = 0, used = 0, parents: number[] = []) {
  const stored = c.mass * gravity * (c.to - c.from);
  const loss = Math.max(0, used - stored);
  const e = c.lift,
    control = e.hoist.control;
  const wind =
    control.source.kind === "wheel" && (c.status === "calm" || c.status === "heavy")
      ? windInput(w)
      : undefined;
  if (wind?.parent) parents.push(wind.parent);
  if (e.hoist.command) parents.push(e.hoist.command);
  const obstacle = one(w, c.obstacle);
  const why =
    (c.status === "missing"
      ? "原动力端 " + control.source.id
      : (one(w, control.source.id)?.name ?? "原动力端")) +
    " · " +
    (control.engaged ? "传动比 " + control.gear : "已断轴") +
    " · " +
    decimal(c.mass) +
    " kg。" +
    decimal(c.from) +
    " → " +
    decimal(c.to) +
    " m。" +
    (wind ? "风力 " + decimal(sky(w).wind) + "。" : "") +
    (obstacle ? "接触 " + obstacle.name + "，停止移动。" : "") +
    (c.availableForce !== undefined
      ? "需要 " + decimal(c.resistance) + " N，当前最多 " + decimal(c.availableForce) + " N。"
      : "");
  const prior = e.hoist.last;
  if (
    !available &&
    !used &&
    c.from === c.to &&
    prior?.result === c.status &&
    !prior.used &&
    prior.to === c.to &&
    prior.from === prior.to &&
    prior.mass === c.mass &&
    prior.obstacle === c.obstacle &&
    w.history.some(
      (t) =>
        t.no === prior.event &&
        t.why === why &&
        (t.basis === "unknown") === !!wind?.unknown &&
        t.parents.length === parents.length &&
        t.parents.every((n, i) => n === parents[i]),
    )
  )
    return;
  const note = trace(w, {
    actors: obstacle ? [e.id, obstacle.id] : [e.id],
    source: "nature",
    basis: wind?.unknown ? "unknown" : "observed",
    parents,
    title: e.name + " · " + motionLabels[c.status],
    en: motionText[c.status],
    why,
    facts: [
      "分到 " + decimal(available) + " J",
      "输入 " + decimal(used) + " J",
      "势能变化 " + decimal(stored) + " J",
      "损耗 " + decimal(loss) + " J",
    ],
  });
  const receipt: Stroke = {
    at: w.minute,
    event: note.no,
    result: c.status,
    from: c.from,
    to: c.to,
    mass: c.mass,
    available,
    used,
    stored,
    loss,
    ...(c.obstacle ? { obstacle: c.obstacle } : {}),
  };
  e.hoist.last = receipt;
}

// One budget per source and minute. A blocked load has no share. The
// governor and gearing bound travel even with a nearly weightless cargo.
function distribute(w: World, lib: Library, s: Supply) {
  const { claims, provider, stock, available } = s;
  if (!claims.length) return;
  const share = available / claims.length;
  for (const c of claims) {
    const distanceBudget = Math.min(
      (1.4 * stepSeconds) / c.lift.hoist.control.gear,
      (share * efficiency) / c.resistance,
    );
    travel(w, lib, c, distanceBudget, true);
  }
  const moved = claims.filter((c) => c.to > c.from);
  const work = (c: Claim) => ((c.to - c.from) * c.resistance) / efficiency;
  const debit = stock ? Number(moved.length > 0) : 0;
  const used = stock ? debit * rated : claims.reduce((sum, c) => sum + work(c), 0);
  if (stock) stock.amount -= debit;
  const wind = stock ? undefined : windInput(w);
  const note = trace(w, {
    actors: [provider.id],
    parents: wind?.parent ? [wind.parent] : [],
    basis: wind?.unknown ? "unknown" : "observed",
    source: "nature",
    title: provider.name + " · 传动供给 " + decimal(used) + " J",
    en: "Mechanical energy delivered.",
    why:
      (stock
        ? "电池 " + (stock.amount + debit) + " → " + stock.amount + " 份"
        : "风力 " + decimal(sky(w).wind)) +
      "。可用 " +
      decimal(available) +
      " J，" +
      moved.length +
      " 台上升，实际取用 " +
      decimal(used) +
      " J。",
  });
  for (const c of claims) {
    const take = stock ? (c.to > c.from ? used / moved.length : 0) : work(c);
    finish(w, c, stock ? take : share, take, [note.no]);
  }
}
export function driveLifts(w: World, lib: Library, assisted: Set<string>, previous: Contact[] = []) {
  const lifts = w.entities.filter((e): e is Body => !!e.hoist);
  if (!lifts.length) {
    if (previous.length) reportContacts(w, previous, new Map());
    return;
  }
  if (lifts.some((e) => e.hoist.last?.at === w.minute)) return;
  const ports = motors(w),
    sources = new Map<string, Supply>();
  // Use stable identity for simultaneous claims and overlapping guides.
  for (const lift of lifts.sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const h = lift.hoist,
      control = h.control,
      m = control.source;
    const from = levelOf(lift);
    const mass = num(lift, "mass", 1),
      friction = num(lift, "friction", 0.1);
    const c: Claim = {
      lift,
      from,
      to: from,
      mass: cap(mass, 0.1, 100),
      resistance: mass * gravity * (1 + friction),
      status: "hold",
    };
    const provider = one(w, m.id);
    if (!control.engaged) c.status = "open";
    else if (control.direction === "hold") c.status = "hold";
    else if (!movable(lift)) c.status = "locked";
    else if (!visible(lift) || (provider && !visible(provider))) c.status = "hidden";
    else if (
      !canCarry(lift) ||
      mass < 0.1 ||
      mass > 100 ||
      friction < 0 ||
      friction > 1 ||
      from < 0 ||
      from > 12
    )
      c.status = "invalid";
    else if (assisted.has(lift.id) || heldLift(lift)) c.status = "busy";
    else if (!provider || !ports.some((p) => sameMotor(p, m))) c.status = "missing";
    else if (distance(provider, lift) > reach) c.status = "far";
    else if (control.direction === "lower") {
      if (from <= epsilon) c.status = "base";
      else travel(w, lib, c, Math.min(0.8 * stepSeconds, (gravity * stepSeconds ** 2) / 2), false);
    } else if (from >= control.limit - epsilon) c.status = "top";
    else {
      const id = motorKey(m);
      if (!sources.has(id)) sources.set(id, supply(w, m));
      const s = sources.get(id)!;
      const when = provider.port?.profile.when;
      if (s.stock && when !== "always" && isNight(w.minute) !== (when === "night")) c.status = "closed";
      else if (!s.available) c.status = s.stock ? "empty" : "calm";
      else if (c.resistance > s.force * control.gear) {
        c.status = "heavy";
        c.availableForce = s.force * control.gear;
      } else if (clearance(w, lib, c, true) <= epsilon) c.status = "contact";
      else {
        delete c.obstacle;
        s.claims.push(c);
        continue;
      }
    }
    finish(w, c);
  }
  for (const source of sources.values()) distribute(w, lib, source);
  const hits = new Map<string, Contact>();
  for (const e of lifts) {
    const r = e.hoist.last!;
    if (r.result !== "contact" || !r.obstacle || hits.size + (w.contacts?.length ?? 0) >= 128) continue;
    const old = previous.find((c) => c.a === e.id && c.b === r.obstacle);
    hits.set(e.id + "/" + r.obstacle, {
      a: e.id,
      b: r.obstacle,
      nx: 0,
      nz: 0,
      ny: e.hoist.control.direction === "raise" ? 1 : -1,
      speed: Math.abs(r.to - r.from) / stepSeconds,
      start: old?.start ?? w.minute,
    });
  }
  if (hits.size) (w.contacts ??= []).push(...hits.values());
  if (hits.size || previous.length) reportContacts(w, previous, hits);
}
