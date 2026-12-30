import { edge } from "../library";
import {
  attr,
  cap,
  distance,
  hash,
  movable,
  num,
  size,
  visible,
  visual,
  type Data,
  type Entity,
  type Library,
  type Point,
  type World,
} from "../types";

export type Travel = "swim" | "fly";
export function travelMode(d: Data): Travel | undefined {
  if (d.locomotion === "swim" && d.habitat === "water") return "swim";
  if (d.locomotion === "fly" && d.habitat === "air") return "fly";
}
const tau = 2 * Math.PI;
const phase = (id: string) => ((hash(id) * 0.61803398875) % 1) * tau;
const lane = (w: World, mode: Travel) => (w.mode === "blank" ? 3.3 : mode === "swim" ? 8.34 : 4.85);
const footprint = (lib: Library, e: Entity) => (lib[visual(e)]?.radius || 0.4) * size(e);
const bearing = (p: Point) => Math.atan2(p.x, p.z);
function clearance(w: World, islands: Entity[], mode: Travel, p: Point) {
  const radius = Math.hypot(p.x, p.z);
  if (mode === "fly" || w.mode === "blank") return (w.mode === "blank" ? 5.35 : 9.25) - radius;
  // Keep a buffer for surf and reefs outside the walkable shore.
  let gap = Math.min(17.9 - radius, radius - edge(Math.atan2(p.z, p.x), w.seed) - 1.36);
  for (const island of islands) gap = Math.min(gap, distance(island, p) - 1.85 * size(island));
  return gap;
}

export function poseFor(position: Point, id: string, groupId: string): Data {
  return { groupId, beatPhase: phase(id), yaw: bearing(position) + Math.PI / 2 };
}

// Reserve the whole cluster before creating any member. Preserve a requested
// origin, use the near shore by default and leave previous placements alone.
export function groupSites(
  w: World,
  lib: Library,
  mode: Travel,
  count: number,
  radius: number,
  origin?: Point,
  join?: string,
  ignore = new Set<string>(),
) {
  const islands = w.entities.filter((e) => e.kind === "isle");
  const others = w.entities.filter(
    (e) => !ignore.has(e.id) && visible(e) && (mode === "swim" ? num(e, "y") < 0.9 : num(e, "y") > 1.6),
  );
  const neighbor = join && others.find((e) => e.data.groupId === join);
  const initial = origin || neighbor || undefined;
  const step = Math.max(0.36, radius * 2 + 0.08);
  for (let turn = 0; turn < (origin ? 1 : 48); turn++) {
    const a =
      (initial ? bearing(initial) : -0.93) + ((turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * tau) / 48;
    const r = initial && !turn ? Math.hypot(initial.x, initial.z) : lane(w, mode);
    const sites: Point[] = [];
    for (let i = 0; i < count + (origin ? 80 : count * 2 + 6) && sites.length < count; i++) {
      const spread = Math.sqrt(i);
      // A stretched golden-angle spiral avoids ranks of identical clones.
      const offset = Math.cos(i * 2.39996 + 0.65) * spread * 1.05;
      const depth = Math.sin(i * 2.39996 + 0.65) * spread * 0.7;
      const theta = a + (offset * step) / Math.max(1, r);
      const ring = r + depth * step;
      const p = origin && !i ? origin : { x: ring * Math.sin(theta), z: ring * Math.cos(theta) };
      if (clearance(w, islands, mode, p) < radius) {
        if (!i && origin) throw Error("这个位置不适合整群活动，请给它们留些空间。");
        continue;
      }
      if (sites.some((q) => distance(q, p) < step * 0.85)) continue;
      if (!(origin && !i) && others.some((q) => distance(q, p) < radius + footprint(lib, q) + 0.06))
        continue;
      sites.push(p);
    }
    if (sites.length === count) return sites;
  }
  throw Error("这群伙伴需要更大的活动空间，请减少数量或缩小造型。");
}

// Shape the current upstream of a satellite island. Reactive repulsion alone
// can strand half the school on either side of a narrow channel.
function current(w: World, islands: Entity[], mode: Travel, a: number) {
  const normal = lane(w, mode);
  if (mode === "fly" || w.mode === "blank") return normal;
  let r = normal;
  for (const island of islands) {
    const d = Math.hypot(island.x, island.z),
      edge = 1.85 * size(island);
    if (d - edge > 9.1 || d + edge < 5.7) continue;
    const angle = a - bearing(island),
      width = Math.asin(Math.min(1, (edge + 1.5) / Math.max(0.01, d))) + 0.97;
    const u = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) / width;
    if (u >= 1) continue;
    const inside = d - edge > 8.42 || d + edge > 15.5;
    const laneRadius = inside ? Math.max(7.52, d - edge - 1.7) : d + edge + 1.85;
    const bend = normal + (laneRadius - normal) * (0.5 + 0.5 * Math.cos(u * Math.PI));
    r = inside ? Math.min(r, bend) : Math.max(r, bend);
  }
  return r;
}

// Steering runs on the world clock. Read one common snapshot and apply
// the resulting velocities together so array order never chooses a leader.
export function moveGroups(w: World, lib: Library, assisted: Set<string>) {
  if (!w.traits.life) return;
  const movers = w.entities.filter((e) => e.role === "object" && travelMode(e.data) && visible(e));
  if (!movers.length) return;
  const islands = w.entities.filter((e) => e.kind === "isle");
  const active = movers.filter(
    (e) =>
      movable(e) &&
      !assisted.has(e.id) &&
      !e.dest &&
      !attr(e, "anchor") &&
      !attr(e, "follow") &&
      !attr(e, "still") &&
      !attr(e, "sleeping") &&
      attr(e, "body") !== "dynamic" &&
      num(e, "speed", 0.11) > 0,
  );
  const moving = new Set(active);
  const lanes = new Map(active.map((e) => [e, current(w, islands, travelMode(e.data)!, bearing(e))]));
  const next = active.map((e) => {
    const mode = travelMode(e.data)!;
    const group = String(e.data.groupId || e.id);
    const phase0 = phase(group),
      clock = w.minute * 0.043 + phase0;
    const beat = num(e, "beatPhase", phase(e.id));
    const speed = cap(num(e, "speed", 0.11), 0, 0.35);
    const rad = Math.hypot(e.x, e.z),
      a = bearing(e);
    const reach = footprint(lib, e);
    const laneRadius = lanes.get(e)!;
    const near = laneRadius + 0.36 * Math.sin(clock) + 0.15 * Math.sin(clock * 1.72 + beat);
    // Flow round the coast, a weak common current rather than a fixed rail.
    const slope = (current(w, islands, mode, a + 0.06) - laneRadius) / (0.06 * laneRadius);
    const pull = cap((near - rad) * 0.4 + slope, -1.55, 1.55);
    let dx = Math.cos(a) + Math.sin(a) * pull,
      dz = -Math.sin(a) + Math.cos(a) * pull;
    let sx = 0,
      sz = 0,
      ax = 0,
      az = 0,
      total = 0,
      avoidX = 0,
      avoidZ = 0;
    for (const q of movers) {
      if (q === e || travelMode(q.data) !== mode) continue;
      const d = distance(q, e),
        spacing = reach + footprint(lib, q) + 0.08;
      if (d < spacing * 1.18) {
        const force = (1.18 - d / spacing) * 2.6;
        avoidX += force * (d ? (e.x - q.x) / d : Math.sin(beat));
        avoidZ += force * (d ? (e.z - q.z) / d : Math.cos(beat));
      }
      if (q.data.groupId !== group || !moving.has(q)) continue;
      const rel = bearing(q) - a;
      // Shortest arc avoids steering through the island to regroup.
      sx += Math.atan2(Math.sin(rel), Math.cos(rel)) * rad;
      sz += Math.hypot(q.x, q.z) - lanes.get(q)! - (rad - laneRadius);
      const heading = q.oriented ? q.facing : num(q, "yaw", a + Math.PI / 2);
      ax += Math.sin(heading);
      az += Math.cos(heading);
      total++;
    }
    let pace = cap(rad / laneRadius, 0.7, 1.3) + 0.07 * Math.sin(beat + 0.9 * clock);
    if (total) {
      const along = sx / total,
        across = sz / total;
      pace += cap(0.32 * along, -0.6, 0.6);
      dx += (0.38 * ax) / total + 0.39 * across * Math.sin(a);
      dz += (0.38 * az) / total + 0.39 * across * Math.cos(a);
    }
    if (mode === "swim" && w.mode === "island") {
      const coast = edge(Math.atan2(e.z, e.x) - 0.075, w.seed);
      const outward = cap(coast + 1.96 + reach - rad, 0, 1.4) * 1.8;
      avoidX += Math.sin(a) * outward;
      avoidZ += Math.cos(a) * outward;
    }
    if (mode === "swim" && w.mode === "island")
      for (const island of islands) {
        const d = distance(e, island);
        if (d > 0) {
          const force = cap(1.85 * size(island) + reach + 1.45 - d, 0, 1.6) * 1.5;
          avoidX += (force * (e.x - island.x)) / d;
          avoidZ += (force * (e.z - island.z)) / d;
        }
      }
    dx += avoidX;
    dz += avoidZ;
    const previous = e.oriented ? e.facing : num(e, "yaw", a + Math.PI / 2);
    const delta = Math.atan2(dx, dz) - previous;
    const angle = previous + cap(Math.atan2(Math.sin(delta), Math.cos(delta)), -0.36, 0.36);
    const length = speed * cap((pace * Math.hypot(dx, dz)) / 1.32, 0.22, 1.65);
    // Slide along a boundary instead of repeatedly pushing into it. If an
    // island was just moved on top of a swimmer, allow steps outwards.
    const limit = Math.min(reach, clearance(w, islands, mode, e));
    for (const offset of [0, -0.3, 0.3, -0.65, 0.65, -1, 1, -1.48, 1.48, -2, 2, Math.PI]) {
      const turn = angle + offset;
      const point = { x: e.x + Math.sin(turn) * length, z: e.z + Math.cos(turn) * length };
      if (
        Math.abs(point.x) <= 18 &&
        Math.abs(point.z) <= 18 &&
        clearance(w, islands, mode, point) >= limit
      )
        return { e, angle: turn, point };
    }
    return { e, angle, point: e };
  });
  for (const { e, angle, point } of next) {
    e.x = point.x;
    e.z = point.z;
    e.oriented = true;
    e.facing = Math.atan2(Math.sin(angle), Math.cos(angle));
    e.action = travelMode(e.data) === "swim" ? "swim" : "fly";
    assisted.add(e.id);
  }
}
