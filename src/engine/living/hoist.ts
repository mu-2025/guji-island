import type {
  DriveControl,
  DriveSetup,
  HoistEdit,
  Motor,
  MotionResult,
} from "../../contracts/mechanics";
import { key } from "../properties";
import { attr, movable, one, visible, type World, type Entity } from "../types";

import { partAt } from "./fittings";
import { exact } from "./ports";
import { gravity } from "./physics";

export const maxLifts = 8,
  reach = 5,
  epsilon = 1e-8;
export const motionLabels: Record<MotionResult, string> = {
  rising: "上升",
  lowering: "下降",
  top: "已到顶",
  base: "已落地",
  hold: "已制动",
  open: "轴已断开",
  missing: "动力端已更换或移除",
  busy: "位置由其他动作控制",
  far: "超过传动距离",
  hidden: "造物已隐藏",
  locked: "位置已锁定",
  calm: "停风",
  empty: "电池用完",
  closed: "未到供给时段",
  heavy: "负载过重",
  contact: "碰到阻挡",
  invalid: "不能接入，已制动",
};
const offered = (w: World, e: Entity): Motor[] => {
  if (e.hoist || !visible(e)) return [];
  const out: Motor[] = [];
  const blade = partAt(e, "hub");
  if (blade?.style.drive === "wind" && !w.circuit?.sources.some((s) => s.id === e.id))
    out.push({ kind: "wheel", id: e.id, binding: blade.id });
  const port = e.port;
  if (
    port &&
    !port.profile.wire &&
    port.profile.provides.includes("transfer") &&
    port.profile.stock.some((s) => s.key === "battery" && s.unit === "piece")
  )
    out.push({ kind: "battery", id: e.id, binding: port.binding });
  return out;
};
export const motors = (w: World): Motor[] => w.entities.flatMap((e) => offered(w, e));
export function currentMotor(w: World, ref: Motor) {
  const e = one(w, ref.id);
  return e && offered(w, e).some((m) => sameMotor(m, ref)) ? e : undefined;
}
export const sameMotor = (a: Motor, b: Motor) =>
  a.kind === b.kind && a.id === b.id && a.binding === b.binding;
export const motorKey = (s: Motor) => [s.kind, s.id, s.binding].join("/");
export const preset = (source: Motor): DriveSetup => ({
  source,
  gear: 1,
  limit: 2,
  engaged: true,
  direction: "raise",
  mass: 2,
  friction: 0.1,
});
export const levelOf = (e: Entity) => Number(e.data.y ?? 0);
export const rigSetup = (e: Entity): DriveSetup => ({
  ...e.hoist!.control,
  mass: Number(e.data.mass ?? 1),
  friction: Number(e.data.friction ?? 0.1),
});
const valid = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;
const whole = (n: number, min: number, max: number) => Number.isSafeInteger(n) && valid(n, min, max);
const index = (s: string, w: World, prefix: string) =>
  typeof s === "string" &&
  s.startsWith(prefix) &&
  /^[fbh][1-9]\d{0,11}$/.test(s) &&
  +s.slice(1) <= w.seq;
function checkControl(w: World, e: Entity, c: DriveControl) {
  const m = c?.source;
  if (
    !exact(c, ["source", "gear", "limit", "engaged", "direction"]) ||
    !exact(m, ["id", "binding", "kind"]) ||
    !key(m.id) ||
    m.id === e.id ||
    !["wheel", "battery"].includes(m.kind) ||
    !index(m.binding, w, m.kind === "wheel" ? "f" : "b") ||
    typeof c.engaged !== "boolean" ||
    ![1, 2, 4].includes(c.gear) ||
    !valid(c.limit, 0.5, 4) ||
    !["raise", "hold", "lower"].includes(c.direction)
  )
    throw Error("请核对动力端、传动比和行程。");
}
export function validateHoists(w: World) {
  const ids = new Set<string>();
  for (const e of w.entities) {
    const h = e.hoist;
    if (h === undefined) continue;
    if (
      !exact(h, ["version", "binding", "revision", "control", "command", "last"]) ||
      h.version !== 1 ||
      !index(h.binding, w, "h") ||
      ids.has(h.binding) ||
      !whole(h.revision, 1, 1e9)
    )
      throw Error("升降台版本或编号无效。");
    checkControl(w, e, h.control);
    if (!Number.isFinite(e.data.y) || !Number.isFinite(e.data.mass) || !Number.isFinite(e.data.friction))
      throw Error("升降台缺少有效的高度、质量或摩擦。");
    ids.add(h.binding);
    const r = h.last;
    if (
      h.command !== undefined &&
      (!whole(h.command, 1, w.serial) ||
        (r && h.command >= r.event) ||
        w.history.some(
          (t) =>
            t.no === h.command && (t.source !== "player" || !t.operation || !t.actors.includes(e.id)),
        ))
    )
      throw Error("升降指令与足迹不符。");
    if (
      r !== undefined &&
      (!exact(r, [
        "at",
        "event",
        "result",
        "from",
        "to",
        "mass",
        "available",
        "used",
        "stored",
        "loss",
        "obstacle",
      ]) ||
        !whole(r.at, 0, w.minute - 1) ||
        !whole(r.event, 1, w.serial) ||
        typeof r.result !== "string" ||
        !Object.hasOwn(motionLabels, r.result) ||
        !valid(r.from, -3, 12) ||
        !valid(r.to, -3, 12) ||
        !valid(r.mass, 0.1, 100) ||
        !valid(r.available, 0, 6 + epsilon) ||
        !valid(r.used, 0, r.available + epsilon) ||
        !valid(r.loss, 0, 400) ||
        !valid(r.stored, -400, 6 + epsilon) ||
        Math.abs(r.used - r.stored - r.loss) > epsilon ||
        Math.abs(r.stored - r.mass * gravity * (r.to - r.from)) > epsilon ||
        (r.obstacle !== undefined && !key(r.obstacle)) ||
        (r.result === "contact") !== (r.obstacle !== undefined) ||
        r.to - r.from > 0.35 + epsilon ||
        r.from - r.to > 0.2 + epsilon ||
        (r.to > r.from && !["rising", "top", "contact"].includes(r.result)) ||
        (r.to < r.from && !["lowering", "base", "contact"].includes(r.result)) ||
        (r.result === "rising" && r.to <= r.from) ||
        (r.result === "lowering" && r.to >= r.from) ||
        (r.used > 0 && r.to <= r.from))
    )
      throw Error("升降记录的能量或时刻无效。");
    if (
      r &&
      w.history.some(
        (t) => t.no === r.event && (t.time !== r.at || t.source !== "nature" || t.actors[0] !== e.id),
      )
    )
      throw Error("升降记录与足迹不符。");
  }
  if (ids.size > maxLifts) throw Error("本岛最多 8 台升降台。");
}
export function canCarry(e: Entity) {
  return (
    e.role === "object" &&
    e.kind !== "isle" &&
    !e.data.consumable &&
    !e.data.locomotion &&
    !e.data.groupId
  );
}
export function heldLift(e: Entity) {
  return (
    attr(e, "body") === "dynamic" ||
    attr(e, "solid") === false ||
    attr(e, "anchor") ||
    attr(e, "follow") ||
    attr(e, "still") ||
    e.fx.y !== undefined ||
    attr(e, "altitude") !== undefined ||
    e.dest ||
    e.hunt
  );
}
export function applyHoist(w: World, e: Entity, op?: HoistEdit) {
  const old = e.hoist;
  if (
    !op ||
    !["install", "adjust", "remove"].includes(op.kind) ||
    (op.kind === "install"
      ? old !== undefined
      : !old || op.binding !== old.binding || op.revision !== old.revision)
  )
    throw Error("连接已经变化，请重新指定。");
  if (op.kind === "remove") {
    if (!exact(op, ["kind", "binding", "revision"])) throw Error("拆卸操作无效。");
    delete e.hoist;
    return;
  }
  if (
    !exact(op, op.kind === "install" ? ["kind", "setup"] : ["kind", "binding", "revision", "setup"]) ||
    !exact(op.setup, ["source", "gear", "limit", "direction", "engaged", "mass", "friction"])
  )
    throw Error("请输入完整的升降参数。");
  const { mass, friction, ...control } = op.setup;
  checkControl(w, e, control);
  if (!valid(mass, 0.1, 100) || !valid(friction, 0, 1))
    throw Error("质量应为 0.1 至 100 kg，摩擦为 0 至 1。");
  if (
    !old &&
    (!canCarry(e) || heldLift(e) || !movable(e) || !visible(e) || !valid(levelOf(e), 0, control.limit))
  )
    throw Error("请选择可见、未锁定、位于行程内的静止地面物件。");
  if (!old && w.entities.filter((x) => x.hoist).length >= maxLifts) throw Error("本岛最多 8 台升降台。");
  const motor = currentMotor(w, control.source);
  if (
    !motor &&
    !(
      old &&
      sameMotor(old.control.source, control.source) &&
      (!control.engaged || control.direction === "hold")
    )
  )
    throw Error("请重新选择随风前转轴或电量供给。升降台不能串联。");
  if (
    !old &&
    w.entities.some(
      (q) => q.hoist?.control.source.id === e.id && currentMotor(w, q.hoist.control.source),
    )
  )
    throw Error("这件造物正在提供动力，不能接成回路。");
  if (old && old.control.limit !== control.limit && levelOf(e) > control.limit + epsilon)
    throw Error("请先下降到新行程内，再降低上限。");
  if (
    (!old && !whole(w.seq, 0, 1e12 - 2)) ||
    !whole(old?.revision ?? 0, 0, 1e9 - 1) ||
    Object.keys({ ...e.data, y: 0, mass, friction }).length > 56
  )
    throw Error("造物的属性或编号已满。");
  e.data.y ??= 0;
  e.data.mass = mass;
  e.data.friction = friction;
  e.hoist = {
    version: 1,
    binding: old?.binding ?? "h" + ++w.seq,
    revision: (old?.revision ?? 0) + 1,
    control: structuredClone(control),
  };
}
