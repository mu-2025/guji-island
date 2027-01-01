import {
  type Entity,
  type Library,
  type World,
  attr,
  num,
  one,
  size,
  movable,
  visible,
  visual,
  cap,
  trace,
  sky,
} from "../types";
import { floorAt, worldY } from "../position";
import { radius, type Habitat } from "./perception";
export interface Contact {
  a: string;
  b: string;
  nx: number;
  nz: number;
  ny?: -1 | 1;
  speed: number;
  start: number;
}
export function contact(w: World, id: string) {
  return w.contacts?.find((c) => c.a === id || c.b === id);
}
// One simulated minute is four ticks per real second at normal speed. Integrate
// in simulation time, never requestAnimationFrame time. Caps bound travel in each
// substep below the smallest proxy radius, even for opposite moving bodies.
export const stepSeconds = 0.25,
  substeps = 24,
  gravity = 9.8;
export const bodyRadius = (e: Entity, lib: Library) => cap(radius(e, lib), 0.1, 4);
export const bodyHeight = (e: Entity, lib: Library) => lib[visual(e)].height * size(e);
export const solidBody = (e: Entity) =>
  visible(e) &&
  e.kind !== "isle" &&
  (attr(e, "body") === "dynamic" ||
    attr(e, "solid") === true ||
    (attr(e, "solid") !== false && ["object", "shelter", "plant"].includes(e.role)));
const speed = (v: number) => cap(v, -4, 4);
export function physics(w: World, lib: Library, assisted: Set<string>, habitat?: Habitat) {
  for (const e of w.entities)
    if (attr(e, "windRotor")) {
      const rate = cap(sky(w).wind * 1.5, 0, 6);
      e.fx.rotorSpeed ??= rate;
      // A request cannot increase the measured production of a wired rotor.
      const metered = w.circuit?.sources.some((s) => s.id === e.id);
      if (metered) e.fx.power = Math.min(1, rate);
      else e.fx.power ??= Math.min(1, rate);
      for (const key of ["rotorSpeed", "power"]) {
        const path = e.id + "." + key;
        if (!(metered && key === "power") && w.programs?.some((p) => p.won && p.spec.to === path))
          continue;
        const parent = w.evidence?.["sky.wind"];
        if (parent) (w.evidence ??= {})[path] = parent;
        else if (w.evidence) delete w.evidence[path];
      }
    }
  const old = w.contacts || [];
  if (!old.length && !w.entities.some((e) => attr(e, "body") === "dynamic")) return;
  const hits = new Map<string, Contact>();
  const bodies = w.entities
    .filter(solidBody)
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((e) => {
      const active =
        attr(e, "body") === "dynamic" &&
        movable(e) &&
        !assisted.has(e.id) &&
        !attr(e, "anchor") &&
        !attr(e, "still") &&
        !e.dest;
      const mass = cap(num(e, "mass", 1), 0.1, 100);
      return {
        e,
        inverse: active ? 1 / mass : 0,
        r: bodyRadius(e, lib),
        top: bodyHeight(e, lib),
        y: worldY(w, e),
        vx: active ? speed(num(e, "vx")) : 0,
        vy: active ? speed(num(e, "vy")) : 0,
        vz: active ? speed(num(e, "vz")) : 0,
        bounce: cap(num(e, "elasticity", 0.55), 0, 1),
      };
    });
  const moving = bodies.filter((b) => b.inverse);
  const d = stepSeconds / substeps;
  for (let t = 0; t < substeps; t++) {
    for (const b of moving) {
      const e = b.e,
        tether = one(w, String(attr(e, "tether") || ""));
      const k = cap(num(e, "spring", 0), 0, 25);
      if (tether && k) {
        b.vx = speed(b.vx + (tether.x - e.x) * k * d * b.inverse);
        b.vz = speed(b.vz + (tether.z - e.z) * k * d * b.inverse);
      }
      e.x += b.vx * d;
      e.z += b.vz * d;
      const ground = floorAt(w, e);
      const floating = ground === 0 && attr(e, "floats");
      b.vy = speed(b.vy + (floating ? (0.12 - b.y) * 20 - b.vy * 5 : -gravity) * d);
      b.y += b.vy * d;
      if (b.y <= ground) {
        b.y = ground;
        b.vy = b.vy < -0.18 ? -b.vy * b.bounce : 0;
        const drag = 1 - cap(num(e, "friction", 0.7), 0, 5) * d;
        b.vx *= drag;
        b.vz *= drag;
      }
      if (b.y >= 12) {
        b.y = 12;
        b.vy = Math.min(0, b.vy);
      }
    }
    for (const a of moving)
      for (const b of bodies) {
        if (b === a || (b.inverse && a.e.id > b.e.id) || a.y >= b.y + b.top || b.y >= a.y + a.top)
          continue;
        const dx = b.e.x - a.e.x,
          dz = b.e.z - a.e.z,
          r = a.r + b.r;
        if (Math.abs(dx) > r || Math.abs(dz) > r) continue;
        const dist = Math.hypot(dx, dz);
        if (dist > r) continue;
        const nx = dist ? dx / dist : 1,
          nz = dist ? dz / dist : 0,
          sum = a.inverse + b.inverse;
        const normal = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        const impulse = (-(1 + Math.min(a.bounce, b.bounce)) * Math.min(0, normal)) / sum;
        for (const [body, sign] of [
          [a, -1],
          [b, 1],
        ] as const) {
          if (!body.inverse) continue;
          body.e.x += (sign * nx * (r - dist) * body.inverse) / sum;
          body.e.z += (sign * nz * (r - dist) * body.inverse) / sum;
          body.vx = speed(body.vx + sign * nx * impulse * body.inverse);
          body.vz = speed(body.vz + sign * nz * impulse * body.inverse);
        }
        const id = a.e.id + "/" + b.e.id;
        if (hits.size < 128 && !hits.has(id)) {
          const prev = old.find((q) => !q.ny && q.a === a.e.id && q.b === b.e.id);
          hits.set(id, {
            a: a.e.id,
            b: b.e.id,
            nx,
            nz,
            speed: Math.max(0, -normal),
            start: prev?.start ?? w.minute,
          });
        }
      }
    for (const b of moving)
      for (const axis of ["x", "z"] as const) {
        const extent = habitat?.bounded
          ? ((axis === "x" ? habitat.width : habitat.height) * habitat.unit) / 2
          : 18;
        const edge = Math.max(0, extent - b.r);
        if (Math.abs(b.e[axis]) > edge) {
          b.e[axis] = cap(b.e[axis], -edge, edge);
          if (axis === "x") b.vx *= -b.bounce;
          else b.vz *= -b.bounce;
        }
      }
  }
  for (const b of moving) {
    Object.assign(b.e.data, { vx: b.vx, vy: b.vy, vz: b.vz, altitude: cap(b.y, 0, 12) });
    assisted.add(b.e.id);
  }
  w.contacts = [...hits.values()];
  reportContacts(
    w,
    old.filter((c) => !c.ny),
    hits,
  );
}
export function reportContacts(w: World, old: Contact[], hits: Map<string, Contact>) {
  for (const c of [
    ...[...hits.values()].filter((q) => q.start === w.minute),
    ...old.filter((q) => !hits.has(q.a + "/" + q.b)),
  ]) {
    const on = hits.has(c.a + "/" + c.b);
    const event = trace(w, {
      title: on ? "开始接触" : "结束接触",
      source: "nature",
      actors: [c.a, c.b],
      parents: [],
      why: [c.a, c.b].map((id) => one(w, id)?.name || id).join(" · "),
      en: on ? "Contact began." : "Contact ended.",
      facts: ["法向速度 " + c.speed.toFixed(2)],
    });
    for (const id of [c.a, c.b])
      if (one(w, id)) {
        (w.evidence ??= {})[id + ".contact"] = event.no;
        if (on) w.evidence[id + ".hit"] = event.no;
      }
  }
}
