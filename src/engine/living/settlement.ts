import type { StepResult } from "../../contracts/resident";
import {
  attr,
  cap,
  distance,
  movable,
  num,
  one,
  trace,
  visible,
  type Entity,
  type World,
} from "../types";
import type { Plan } from "./brain";
import { index, point, type Habitat } from "./perception";
import { appetite, semanticView } from "./semantics";
import { afterMeal } from "./cultivation";

// This is the only phase of autonomous resident behavior that writes to the world.
export function settleResident(
  w: World,
  e: Entity,
  p: Plan,
  h: Habitat,
  occupied: Set<number>,
  assisted: Set<string>,
): StepResult {
  const rate = h.rate ?? 1;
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
    return "held";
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
    const start = index(h, e);
    if (!len || (next !== start && occupied.has(next))) {
      e.mind.why = "前方有同伴，等待通行";
      return "blocked";
    }
    const step = Math.min(len, num(e, "speed"), h.unit);
    e.facing = Math.atan2(q.x - e.x, q.z - e.z);
    e.oriented = true;
    e.x += ((q.x - e.x) * step) / len;
    e.z += ((q.z - e.z) * step) / len;
    occupied.delete(start);
    occupied.add(index(h, e));
    if (p.path.length > 1 || step < len) return "moving";
  }
  const g = p.goal;
  if (!g) return p.path.length ? "moving" : "idle";
  // Identity, range and stock are checked at the moment of consumption.
  const q = one(w, g.id);
  if (
    !q ||
    !visible(q) ||
    distance(e, q) > g.reach + h.unit * 1.8 ||
    (g.need === "eat" && !g.reach && index(h, q) !== index(h, e))
  )
    return "unavailable";
  if (g.need === "eat") {
    const { edible, stock: key, labels } = semanticView(q);
    if (!edible || !key || !appetite(e)(labels).allowed) return "unavailable";
    if (+q.data[key] < 1 || !Number.isFinite(+q.data[key])) return "unavailable";
    q.data[key] = +q.data[key] - 1;
    d.hunger = cap(+d.hunger - g.gain, 0, 100);
    d.lastMeal = q.name;
    if (key === "fruit") afterMeal(w, e, q);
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
  return g.need === "eat" ? "consumed" : "reached";
}
