import type { Need } from "../../contracts/resident";
import { semanticView } from "./semantics";
import {
  attr,
  cap,
  distance,
  num,
  size,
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
export type Clue = Point & {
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
export function terrain(w: World, lib: Library, h: Habitat) {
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
export type MapView = ReturnType<typeof terrain>;
export function sees(v: MapView, a: Point, b: Point, range: number, subject?: string) {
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
export function reach(v: MapView, start: number) {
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

export const sightLimit = (e: Entity) => cap(num(e, "sight", 4.5), 0.1, 18);
export function observe(w: World, e: Entity, v: MapView) {
  const { h, nodes } = v,
    start = index(h, e),
    old = e.mind;
  const sight = sightLimit(e),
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
  if (start < 0) return { mind, sight };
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
  return { mind, sight };
}
