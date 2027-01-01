import { causes } from "./causes";
import { sockets, stateName, wingState } from "./living/fittings";
import { levelOf, motionLabels, currentMotor, reach } from "./living/hoist";
import { edge, inland, mood, walkEdge, isletRadius } from "./library";
import { elevation, worldY } from "./position";
import { island, index, radius, terrain, sees, sightLimit } from "./living/perception";
import { resourceName } from "./living/equipment";
import { shadeRadius, stageName, stageOf } from "./living/cultivation";
import {
  attr,
  distance,
  heading,
  isNight,
  num,
  one,
  sky,
  visible,
  visual,
  type Entity,
  type World,
  type Library,
  type Point,
} from "./types";

// All positions use the engine's x,z plane in world units. A camera, a
// quality setting or a screen pixel must never choose the simulation cell.
export function groundAt(w: World, p: Point) {
  return { land: inland(w, p.x, p.z), height: elevation(w, p.x, p.z), cell: index(island, p) };
}
export function shoreline(w: World) {
  const points = Array.from({ length: 160 }, (_, i) => {
    const a = (i * Math.PI * 2) / 160;
    const point = (r: number) => ({ x: r * Math.cos(a), z: r * Math.sin(a) });
    return {
      shore: point(w.mode === "blank" ? walkEdge(w, a) : edge(a, w.seed)),
      walk: point(walkEdge(w, a)),
    };
  });
  const islets =
    w.mode === "blank"
      ? []
      : w.entities
          .filter((e) => e.kind === "isle")
          .map((e) => ({
            id: e.id,
            x: e.x,
            z: e.z,
            radius: isletRadius(e),
            height: worldY(w, e),
            visible: visible(e),
          }));
  return { points, islets };
}
export function readObject(w: World, e: Entity, lib: Library) {
  const d = e.port?.profile,
    wire = d?.wire;
  const field = wire === "lit" || wire === "chilled" ? wire : undefined;
  const meter = field ? w.evidence?.[e.id + "." + field] : undefined;
  const issue: string[] = [];
  const facts: string[] = [];
  const actor = e.role === "walker" || e.role === "companion";
  const hunger = actor ? Math.ceil(num(e, "hunger")) : undefined;
  const x = e.x,
    z = e.z;
  const intent = e.mind?.intent;
  const control = e.hoist?.control;
  const motor = control?.engaged ? currentMotor(w, control.source) : undefined;
  const target = control
    ? motor && distance(motor, e) <= reach
      ? motor
      : undefined
    : one(w, e.focus ?? e.mind?.target);
  const goal = target && visible(target) ? target.id : undefined;
  if (hunger !== undefined) {
    facts.push("饥饿 " + hunger, "精力 " + Math.round(num(e, "energy")));
    if (num(e, "hunger") >= 82) issue.push("很饿");
  }
  const status = field ? e.fx[field] === true : undefined;
  if (field) {
    const service = field === "lit" ? "照明" : "冷藏";
    facts.push(service + (status ? "中" : "未运行"));
    if (!status && meter !== undefined) {
      const bill = causes(w.history, meter).find(
        (item) => item.kind === "entry" && item.entry.facts?.[0] === e.id + "." + field,
      );
      if (
        bill?.kind === "entry" &&
        ["outage", "yielded", "insufficient", "disconnected"].includes(bill.entry.facts![1])
      )
        issue.push(service + "停机");
    }
  }
  if (d?.wire === "source" && !d.stock.some((s) => s.key === "light" && s.amount > 0))
    issue.push("光能用尽");
  if (num(e, "servings") > 0) {
    facts.push("食物 " + num(e, "servings") + " 份", "鲜度 " + Math.round(num(e, "fresh", 100)) + "%");
    if (num(e, "fresh", 100) <= 0) issue.push("已变质");
  }
  if (e.role === "plant" && (!wire || num(e, "fruit"))) facts.push("果实 " + num(e, "fruit") + " 颗");
  if (e.port?.plot) facts.push(stageName[stageOf(e)], "种子 " + num(e, "seeds") + " 粒");
  if (num(e, "danger") > 0) issue.push("危险");
  for (const s of d?.stock ?? []) {
    const unit = s.unit === "bucket" ? "桶" : s.unit === "piece" || s.unit === "pulse" ? "份" : s.unit;
    facts.push(
      (wire === "source" && s.key === "light" ? "光能" : resourceName(s.key)) +
        " " +
        s.amount +
        "/" +
        s.capacity +
        " " +
        unit,
    );
  }
  const stroke = e.hoist?.last;
  if (e.hoist) {
    facts.push("升降台 " + levelOf(e).toFixed(2) + " m", num(e, "mass", 1) + " kg");
    if (stroke) {
      const label = motionLabels[stroke.result];
      if (["rising", "lowering", "hold", "top", "base"].includes(stroke.result)) facts.push(label);
      else issue.push(label);
      facts.push("耗能 " + stroke.used.toFixed(3) + " J");
    }
  }
  const last = stroke?.event ?? (field ? meter : e.cause);
  for (const p of e.mounts?.parts ?? [])
    facts.push(sockets[p.socket] + " · " + stateName[wingState(w, e, p)]);
  const evidence =
    last !== undefined && w.history.some((t) => t.no === last && t.actors.includes(e.id))
      ? last
      : undefined;
  const shade =
    e.port?.plot && stageOf(e) === "bearing" && !isNight(w.minute) ? shadeRadius(e) : undefined;
  if (shade) facts.push("树荫半径 " + shade.toFixed(2));
  if (e.role === "walker" && attr(e, "autonomy") === true) facts.push("视距 " + sightLimit(e));
  const bearing = ["南", "东南", "东", "东北", "北", "西北", "西", "西南"];
  if (actor || e.role === "wing")
    facts.push("朝" + bearing[((Math.round((heading(e) * 4) / Math.PI) % 8) + 8) % 8]);
  return {
    id: e.id,
    name: e.name,
    hoist: !!e.hoist,
    role: e.role,
    kind: e.kind,
    visual: visual(e),
    action: mood(e),
    intent,
    x,
    z,
    y: worldY(w, e),
    facing: heading(e),
    radius: radius(e, lib),
    shade,
    ground: groundAt(w, e),
    target: goal,
    visible: visible(e),
    wire,
    status,
    facts,
    issue,
    evidence,
    reason: e.role === "walker" && attr(e, "autonomy") === true ? e.mind?.why : undefined,
  };
}
export type ObjectView = ReturnType<typeof readObject>;
export function objectTrail(w: World, item: ObjectView) {
  const trail = causes(w.history, item.evidence, 12);
  return trail.map((t) =>
    t.kind === "entry"
      ? {
          kind: "entry" as const,
          no: t.entry.no,
          title: t.entry.title,
          why: t.entry.why,
          minute: t.entry.time,
          depth: t.depth,
          rule: t.entry.rule,
          ruleName: t.entry.rule
            ? (w.programs?.find((p) => p.id === t.entry.rule)?.name ??
              w.laws.find((l) => l.id === t.entry.rule)?.title)
            : undefined,
        }
      : { kind: t.kind, depth: t.depth },
  );
}
export function readFrame(w: World, lib: Library) {
  const items = w.entities.filter(visible).map((e) => readObject(w, e, lib));
  return {
    version: 1 as const,
    minute: w.minute,
    serial: w.serial,
    seed: w.seed,
    mode: w.mode,
    night: isNight(w.minute),
    weather: sky(w),
    items,
    events: w.history.slice(-180).map((e) => e.no),
    coast: shoreline(w),
  };
}
export function navigationOverlay(w: World, lib: Library, id: string) {
  const map = terrain(w, lib, island),
    actor = one(w, id);
  const sight =
    actor?.role === "walker" &&
    index(island, actor) >= 0 &&
    visible(actor) &&
    attr(actor, "autonomy") === true
      ? sightLimit(actor)
      : undefined;
  const cells = map.nodes.flatMap((p, i) => {
    if (map.walls[i]) return [];
    return [{ x: p.x, z: p.z, seen: !!(sight && actor && sees(map, actor, p, sight)) }];
  });
  return { unit: island.unit, cells, sight };
}
