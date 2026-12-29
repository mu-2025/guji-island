import { appetite, semanticView } from "./semantics";
import {
  attr,
  cap,
  distance,
  isNight,
  movable,
  num,
  one,
  size,
  sky,
  trace,
  visible,
  visual,
  type Entity,
  type Library,
  type Point,
  type World,
} from "../types";
import { inland } from "../library";

// A habitat can be sampled at a different scale without changing policy or memory.
export interface Habitat {
  width: number;
  height: number;
  unit: number;
  bounded?: boolean;
  rate?: number;
}
export const island: Habitat = { width: 37, height: 37, unit: 0.3 };
export function point(h: Habitat, i: number): Point {
  return {
    x: ((i % h.width) - (h.width - 1) / 2) * h.unit,
    z: (Math.floor(i / h.width) - (h.height - 1) / 2) * h.unit,
  };
}
export function index(h: Habitat, p: Point) {
  const a = Math.round(p.x / h.unit + (h.width - 1) / 2),
    b = Math.round(p.z / h.unit + (h.height - 1) / 2);
  return a < 0 || b < 0 || a >= h.width || b >= h.height ? -1 : a + b * h.width;
}
type Need = "eat" | "drink" | "rest" | "shelter" | "warm" | "greet" | "flee";
type Clue = Point & {
  id: string;
  name: string;
  kind: string;
  labels?: string[];
  need: Need;
  at: number;
  gain: number;
  fresh: number;
  loss: number;
  scent: number;
  reach: number;
  via: string;
};
export type Mind = { known: Clue[]; visited: number[]; intent: string; why: string; target?: string };
export type Choice = Clue & { steps: number; score: number; reject: string; path: number[] };
export type Plan = {
  intent: string;
  why: string;
  goal?: Choice;
  path: number[];
  choices: Choice[];
  mind: Mind;
};
export function radius(e: Entity, lib: Library) {
  return size(e) * (lib[visual(e)]?.radius ?? 0.25);
}
function facts(q: Entity, w: World, lib: Library): Clue[] {
  const out: Clue[] = [];
  const { stock, offered, labels } = semanticView(q);
  function add(need: Need, gain: number, scent = 0) {
    const edible = need === "eat";
    out.push({
      id: q.id,
      name: q.name,
      kind: labels[0] ?? q.kind,
      labels: edible ? labels : undefined,
      x: q.x,
      z: q.z,
      at: w.minute,
      need,
      gain,
      fresh: edible ? num(q, "fresh", 100) : 100,
      loss: edible && !attr(q, "chilled") ? num(q, "decay") : 0,
      reach: attr(q, "solid") === false ? 0 : radius(q, lib),
      scent,
      via: "",
    });
  }
  if (stock && attr(q, "edible") !== false)
    add("eat", cap(num(q, "nutrition", 49), 0, 100), cap(num(q, "scent", 1.5), 0, 18));
  if (offered.has("water")) add("drink", 70);
  if (offered.has("shelter")) add("shelter", 55);
  if (offered.has("rest")) add("rest", 60);
  if (offered.has("heat")) add("warm", 60);
  if (offered.has("social")) add("greet", 32);
  if (offered.has("danger")) add("flee", num(q, "danger", 100));
  return out;
}
function solid(e: Entity) {
  return (
    visible(e) &&
    attr(e, "solid") !== false &&
    e.kind !== "isle" &&
    num(e, "y") < 0.7 &&
    (attr(e, "solid") === true || ["object", "plant", "shelter"].includes(e.role))
  );
}
function terrain(w: World, lib: Library, h: Habitat) {
  const nodes = Array.from({ length: h.width * h.height }, (_, i) => point(h, i));
  const walls = new Uint8Array(nodes.length),
    opaque = new Array<string | undefined>(nodes.length);
  if (!h.bounded)
    nodes.forEach((p, i) => {
      if (!inland(w, p.x, p.z, 0.08)) walls[i] = 1;
    });
  for (const e of w.entities.filter(solid)) {
    const r = radius(e, lib) * (e.role === "plant" ? 0.65 : 1) + h.unit * 0.32;
    const c = index(h, e);
    const spread = Math.ceil(r / h.unit);
    const low = c < 0 ? 0 : Math.max(0, Math.floor(c / h.width) - spread) * h.width;
    const high = c < 0 ? nodes.length : Math.min(nodes.length, low + (spread * 2 + 1) * h.width);
    for (let i = low; i < high; i++)
      if (i === c || distance(e, nodes[i]) < r) {
        walls[i] = 1;
        // A large resource must not occlude its own centre. A shared cell
        // remains opaque if another obstacle also covers it.
        if (e.kind !== "pool" && !attr(e, "water")) opaque[i] = opaque[i] ? "*" : e.id;
      }
  }
  for (const e of w.entities)
    if (e.role === "walker" && visible(e) && index(h, e) >= 0) walls[index(h, e)] = 1;
  return {
    h,
    nodes,
    walls,
    opaque,
    offers: w.entities.filter(visible).flatMap((e) => facts(e, w, lib)),
  };
}
type MapView = ReturnType<typeof terrain>;
function sees(v: MapView, a: Point, b: Point, range: number, subject?: string) {
  const d = distance(a, b);
  if (d > range) return false;
  const n = Math.ceil((d * 2) / v.h.unit),
    end = index(v.h, b),
    start = index(v.h, a);
  for (let i = 1; i < n; i++) {
    const at = index(v.h, { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
    if (at !== start && at !== end && v.opaque[at] && v.opaque[at] !== subject) return false;
  }
  return true;
}
function reach(v: MapView, start: number) {
  const { h, walls, nodes } = v,
    queue = [start];
  const steps = new Int16Array(nodes.length).fill(-1),
    parent = new Int16Array(nodes.length);
  steps[start] = 0;
  for (const i of queue) {
    for (const j of [i + 1, i - h.width, i - 1, i + h.width]) {
      if (steps[j] !== -1 || walls[j] || Math.abs((i % h.width) - (j % h.width)) > 1) continue;
      parent[j] = i;
      steps[j] = steps[i] + 1;
      queue.push(j);
    }
  }
  return {
    queue,
    steps,
    path(end: number) {
      const path: number[] = [];
      if (end >= 0 && steps[end] >= 0) for (let i = end; i !== start; i = parent[i]) path.push(i);
      return path.reverse();
    },
  };
}
function plan(w: World, e: Entity, v: MapView): Plan {
  const { h, nodes } = v,
    start = index(h, e),
    old = e.mind;
  const sight = cap(num(e, "sight", 4.5), 0.1, 18),
    smell = cap(num(e, "smell", 1), 0, 4);
  const known: Clue[] = [];
  const visited = old?.visited.slice() ?? [];
  if (start >= 0) {
    const span = Math.ceil(sight / h.unit);
    const row = Math.floor(start / h.width);
    for (let z = Math.max(0, row - span); z <= Math.min(h.height - 1, row + span); z++) {
      for (
        let x = Math.max(0, (start % h.width) - span);
        x <= Math.min(h.width - 1, (start % h.width) + span);
        x++
      ) {
        const j = z * h.width + x;
        if (!v.walls[j] && sees(v, e, nodes[j], sight)) visited[j] = w.minute;
      }
    }
    visited[start] = w.minute;
  }
  const mind: Mind = { known, visited, intent: "idle", why: "" };
  const choices: Choice[] = [];
  const finish = (intent: string, why: string, path: number[] = [], goal?: Choice): Plan => {
    mind.intent = intent;
    mind.target = goal?.id;
    mind.why = why;
    return { intent, why, path, goal, choices, mind };
  };
  if (start < 0) return finish("idle", "已离开可导航地面");
  const canSee = (q: Clue) => sees(v, e, q, sight, q.id),
    canSmell = (q: Clue) => distance(e, q) <= q.scent * smell;
  for (const q of v.offers) {
    if (q.id === e.id) continue;
    const via = canSee(q) ? "看见" : canSmell(q) ? "闻到" : "";
    if (via) known.push({ ...q, via });
  }
  for (const q of old?.known || []) {
    if (
      w.minute - q.at > cap(num(e, "memory", 60), 0, 720) ||
      canSee(q) ||
      canSmell(q) ||
      known.some((c) => c.id === q.id && c.need === q.need)
    )
      continue;
    known.push({ ...q, via: "记忆" });
  }
  known.splice(64);
  const hunger = num(e, "hunger"),
    thirst = num(e, "thirst"),
    energy = num(e, "energy", 100);
  const air = sky(w),
    cold = air.temperature < num(e, "comfort", 6);
  const rain = air.weather === "rain" || air.weather === "storm";
  const threshold = cap(num(e, "appetite", 52), 1, 100);
  const demands: Record<Need, number> = {
    eat: hunger >= threshold ? hunger : 0,
    drink: thirst >= 45 ? thirst : 0,
    rest: energy < 24 ? 105 - energy : isNight(w.minute) && !attr(e, "nocturnal") ? 55 : 0,
    shelter: rain ? 82 : 0,
    warm: cold ? 76 : 0,
    greet: num(e, "loneliness") >= 50 ? num(e, "loneliness") : 0,
    flee: num(e, "fear", 50),
  };
  const evaluate = appetite(e);
  const routes = reach(v, start);
  const threats = known.filter((q) => q.need === "flee" && q.via !== "记忆");
  const danger = (p: Point) =>
    threats.reduce(
      (sum, q) =>
        sum +
        ((q.gain * demands.flee) / 100) * Math.max(0, 1 - distance(q, p) / Math.max(h.unit * 2, sight)),
      0,
    );
  const pace = cap(num(e, "speed", 0.05), 0.001, h.unit);
  for (const q of known) {
    const need = demands[q.need];
    if (q.need === "flee" || (!need && q.need !== "eat")) continue;
    let end = index(h, q);
    if (q.reach > 0 || q.need === "greet") {
      end = routes.queue.find((j) => distance(nodes[j], q) <= q.reach + h.unit * 1.1) ?? -1;
    }
    const steps = end < 0 ? -1 : routes.steps[end],
      path = routes.path(end);
    const eta = Math.max(1, Math.ceil((steps * h.unit) / pace));
    const fresh = q.fresh - (w.minute - q.at + eta) * q.loss;
    const { allowed, preference } = evaluate(q.labels ?? [q.kind]);
    const reject =
      q.need === "eat" && !allowed
        ? "不合食谱"
        : q.fresh <= 0
          ? "已变质"
          : steps < 0
            ? "不可达"
            : fresh <= 0
              ? "来不及"
              : need === 0
                ? "还不饿"
                : "";

    const risk = path.reduce((r, j) => Math.max(r, danger(nodes[j])), 0);
    const score = Math.round(
      need +
        0.42 * (q.need === "eat" ? preference : 60) +
        0.46 * Math.min(q.gain, need) +
        0.24 * fresh -
        steps * (2 + need / 40) -
        (q.via === "记忆" ? 8 : 0) -
        risk,
    );
    choices.push({ ...q, reject, score, steps, path });
  }
  choices.sort(
    (a, b) =>
      Number(!!a.reject) - Number(!!b.reject) ||
      b.score - a.score ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const best = choices.find((q) => !q.reject);
  if (danger(e) > Math.max(14, (best?.score ?? 0) * 0.3)) {
    let dest = start,
      cost = danger(e);
    for (const j of routes.queue) {
      const value = danger(nodes[j]) + routes.steps[j] * 2;
      if (value < cost) {
        dest = j;
        cost = value;
      }
    }
    if (dest !== start) return finish("flee", "发现危险，先拉开距离", routes.path(dest));
  }
  if (best)
    return finish(
      best.need,
      best.via + " · " + best.name + " · " + best.steps + " 格 · " + best.score + " 分",
      best.path,
      best,
    );
  if (demands.rest) return finish("rest", "精力不足或入夜，就地休息");
  if (!demands.eat && !demands.drink && !demands.greet && !rain && !cold && !num(e, "curiosity"))
    return finish("idle", "当前需求已满足");
  let dest = -1,
    cost = Infinity;
  for (const j of routes.queue) {
    if (j === start) continue;
    const v = (visited[j] ?? -1) * nodes.length + routes.steps[j];
    if (v < cost) {
      dest = j;
      cost = v;
    }
  }
  return dest < 0
    ? finish("idle", "四面被挡住了")
    : finish("explore", "没有合适的目标，探索未到过的地方", routes.path(dest));
}
export function consider(w: World, lib: Library, e: Entity, h = island) {
  return plan(w, e, terrain(w, lib, h));
}

export function live(w: World, lib: Library, assisted: Set<string>, h = island) {
  const actors = w.entities
    .filter((e) => attr(e, "autonomy") === true && e.role === "walker" && visible(e))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!actors.length || !w.traits.life) return;
  const rate = h.rate ?? 1;
  const view = terrain(w, lib, h);
  // Plan from one frame. Resolve destination and portion claims once, rotating ties.
  const turn = w.minute % actors.length;
  const order = actors.slice(turn).concat(actors.slice(0, turn));
  const intents = order.map((e) => ({ e, p: plan(w, e, view) }));
  const occupied = new Set(actors.map((e) => index(h, e)));
  for (const { e, p } of intents) {
    const before = e.mind?.intent;
    e.mind = p.mind;
    const d = e.data;
    d.hunger = cap((Number(d.hunger) || 0) + num(e, "metabolism", 0.089) * rate, 0, 100);
    if (d.thirst != null) d.thirst = cap(num(e, "thirst") + 0.06 * rate, 0, 100);
    if (d.loneliness != null) d.loneliness = cap(num(e, "loneliness") + 0.05 * rate, 0, 100);
    d.energy = cap((Number(d.energy) || 0) + (p.intent === "rest" ? 0.36 : -0.053) * rate, 0, 100);
    if (
      !movable(e) ||
      assisted.has(e.id) ||
      attr(e, "anchor") ||
      attr(e, "still") ||
      attr(e, "sleeping") ||
      num(e, "speed") <= 0 ||
      (e.dest && e.action === "moving")
    )
      continue;
    e.action = p.intent;
    e.focus = p.goal?.id;
    e.route = undefined;
    e.dest = undefined;
    if (before !== p.intent && p.intent === "flee")
      trace(w, {
        source: "nature",
        actors: [e.id],
        title: e.name + " 避开危险",
        en: "Moving to safety.",
        why: p.why,
      });
    if (p.path.length) {
      const next = p.path[0],
        q = point(h, next),
        len = distance(q, e);
      if (occupied.has(next)) {
        e.mind.why = "前方有同伴，等待通行";
        continue;
      }
      const step = Math.min(len, num(e, "speed"), h.unit);
      const start = index(h, e);
      e.facing = Math.atan2(q.x - e.x, q.z - e.z);
      e.oriented = true;
      e.x += ((q.x - e.x) * step) / len;
      e.z += ((q.z - e.z) * step) / len;
      occupied.delete(start);
      occupied.add(index(h, e));
      if (p.path.length > 1 || step < len) continue;
    }
    const g = p.goal;
    if (!g) continue;
    // Identity, range and stock are checked at the moment of consumption.
    const q = one(w, g.id);
    if (
      !q ||
      !visible(q) ||
      distance(e, q) > g.reach + h.unit * 1.8 ||
      (g.need === "eat" && !g.reach && index(h, q) !== index(h, e))
    )
      continue;
    if (g.need === "eat") {
      const { edible, stock: key, labels } = semanticView(q);
      if (!edible || !key || !appetite(e)(labels).allowed) continue;
      if (+q.data[key] < 1 || !Number.isFinite(+q.data[key])) continue;
      q.data[key] = +q.data[key] - 1;
      d.hunger = cap(+d.hunger - g.gain, 0, 100);
      d.lastMeal = q.name;
      if (key === "servings" && !q.data.servings) q.data.visible = false;
    } else if (g.need === "drink") d.thirst = 0;
    else if (g.need === "greet") d.loneliness = 0;
    else if (g.need === "warm" || g.need === "rest") d.energy = cap(+d.energy + 2, 0, 100);
    if (g.need === "eat" || g.need === "drink" || g.need === "greet" || before !== p.intent)
      trace(w, {
        source: "nature",
        actors: [e.id, q.id],
        title:
          e.name +
          " · " +
          {
            eat: "进食",
            drink: "喝水",
            greet: "拜访",
            warm: "取暖",
            rest: "休息",
            shelter: "避雨",
            flee: "逃离",
          }[g.need] +
          " · " +
          q.name,
        en: e.name + " reached " + q.name + ".",
        why: p.why,
        facts: [g.need],
      });
  }
}
export function validateMind(m: Mind) {
  const number = (n: number) => Number.isFinite(n) && Math.abs(n) < 1e12;
  const short = (s: string) => typeof s === "string" && s.length <= 250;
  if (
    !m ||
    !Array.isArray(m.known) ||
    m.known.length > 64 ||
    !Array.isArray(m.visited) ||
    m.visited.length > 1369 ||
    !m.visited.every((v) => v == null || number(v)) ||
    !short(m.intent) ||
    !short(m.why) ||
    !m.known.every(
      (q) =>
        q &&
        [q.x, q.z, q.at, q.gain, q.fresh, q.loss, q.scent, q.reach].every(number) &&
        [q.id, q.name, q.kind, q.via].every(short) &&
        (q.labels === undefined ||
          (Array.isArray(q.labels) && q.labels.length <= 32 && q.labels.every(short))) &&
        ["eat", "drink", "rest", "warm", "greet", "shelter", "flee"].includes(q.need),
    )
  )
    throw Error("生物记忆无效");
}
