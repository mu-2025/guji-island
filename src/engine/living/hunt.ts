import {
  attr,
  cap,
  distance,
  movable,
  num,
  one,
  size,
  trace,
  visible,
  type Entity,
  type World,
} from "../types";
import { updateAnswer } from "../outcomes";
import { worldY } from "../position";
import { appetite } from "./semantics";

// Consumption is opt-in. A name, a tag, an open jaw or a collision never makes
// an arbitrary creation edible. Old library instances retain their stable kinds.
export const predator = (e: Entity) =>
  e.kind === "island_crocodile_v1" ? "crocodile" : e.kind === "island_shark_v1" ? "shark" : undefined;
export const smallFish = (e: Entity) => e.kind === "island_fish_v1" || e.kind === "island_shoal_v1";

export type Hunt = { turn?: number; target: string; born: number; bite: number; elapsed: number };
export const huntLimit = 360;
const closing = 5;
const free = (e: Entity) =>
  e.role === "object" && movable(e) && visible(e) && !attr(e, "anchor") && attr(e, "body") !== "dynamic";

export function canHunt(h: Entity, f: Entity) {
  return (
    !!predator(h) &&
    smallFish(f) &&
    free(h) &&
    free(f) &&
    !attr(h, "still") &&
    !attr(h, "sleeping") &&
    attr(f, "edible") !== false &&
    appetite(h)(["fish", "seafood", "meat", "animal"]).allowed
  );
}

export function cancelHunt(w: World, h: Entity) {
  const a = h.hunt;
  if (!a) return;
  delete h.hunt;
  if (a.turn)
    updateAnswer(
      w,
      a.turn,
      trace(w, {
        source: "system",
        status: "failed",
        actors: [h.id, a.target],
        parents: [a.turn],
        title: "追逐已中断",
        en: "The hunt stopped without a catch.",
        why: "位置、目标或指令已改变。",
      }),
    );
}
export function startHunt(w: World, h: Entity, target?: string) {
  const f = one(w, target);
  if (!f || !canHunt(h, f)) throw Error("请检查捕食对象、位置锁和可食状态。");
  if (w.entities.some((e) => e !== h && e.hunt?.target === f.id))
    throw Error("已经有伙伴在追这条鱼了。");
  if (h.hunt?.target === f.id && h.hunt.born === f.born) return f.id;
  cancelHunt(w, h);
  h.hunt = { target: f.id, born: f.born, bite: 0, elapsed: 0 };
  h.dest = undefined;
  h.action = "idle";
  return f.id;
}

export function validateHunts(w: World) {
  const claimed = new Set<string>();
  for (const h of w.entities) {
    if (h.hunt === undefined) continue;
    const a = h.hunt;
    const f = a && one(w, a.target);
    if (
      !f ||
      !predator(h) ||
      !smallFish(f) ||
      f.born !== a.born ||
      claimed.has(f.id) ||
      (a.turn !== undefined && (!Number.isSafeInteger(a.turn) || a.turn < 1 || a.turn > w.serial)) ||
      !Number.isInteger(a.bite) ||
      a.bite < 0 ||
      a.bite >= closing ||
      !Number.isInteger(a.elapsed) ||
      a.elapsed < a.bite ||
      a.elapsed > huntLimit
    )
      throw Error("存档中的捕食任务无效。");
    claimed.add(f.id);
  }
}

// Follow live coordinates. The shoal can still swim until actual contact.
// Shrinking is a temporary overlay, so an interrupted bite never consumes stock.
export function huntStep(w: World, h: Entity, f: Entity, a: Hunt) {
  const gap = distance(h, f);
  const reach = (predator(h) === "shark" ? 1.05 : 1.43) * size(h);
  if (!canHunt(h, f) || f.born !== a.born || ++a.elapsed > huntLimit || (a.bite && gap > reach + 0.05))
    return "lost";
  const angle = gap > 0.001 ? Math.atan2(f.x - h.x, f.z - h.z) : h.facing;
  h.oriented = true;
  h.facing = angle;
  Object.assign(h.fx, { yaw: angle, heading: 0, jawOpen: gap > reach + 1 ? 0.3 : 1, action: "追鱼" });
  if (gap > reach + 0.001 && !a.bite) {
    const step = Math.min(gap - reach, 0.22);
    h.x += Math.sin(angle) * step;
    h.z += Math.cos(angle) * step;
    return "pursuing";
  }
  if (Math.abs(worldY(w, h) - worldY(w, f)) > 0.65 * size(h)) return "lost";
  const remaining = 1 - ++a.bite / closing;
  h.fx.action = "进食";
  h.fx.jawOpen = Math.min(1, remaining * 1.5);
  const mouth = reach * (0.62 + 0.38 * remaining);
  f.x = cap(h.x + Math.sin(angle) * mouth, -18, 18);
  f.z = cap(h.z + Math.cos(angle) * mouth, -18, 18);
  f.fx.size = Math.max(0.08, size(f) * remaining);
  if (remaining) return "biting";
  if (h.data.hunger != null)
    h.data.hunger = cap((Number(h.data.hunger) || 0) - cap(num(f, "nutrition", 49), 0, 100), 0, 100);
  if (h.data.lastMeal != null || Object.keys(h.data).length < 80) h.data.lastMeal = f.name;
  return "caught";
}
