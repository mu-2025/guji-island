import type { Fitting, FitEdit, Socket, WingStyle } from "../../contracts/fittings";
import { one, sky, visible, cap, type Entity, type World, type Change, type Species } from "../types";
import { exact } from "./ports";
import { appliance } from "./equipment";

export const sockets = { left: "左翼", right: "右翼", hub: "前转轴" };
export const drives = { wind: "随风", light: "跟随照明", still: "固定" };
export const maxFittings = 32;
export const wing = (socket: Socket): WingStyle => ({
  asset: "wing",
  color: "#37b9ad",
  tip: "#fff2c9",
  span: 100,
  bend: 20,
  joint: socket === "hub" ? "axle" : "hinge",
  drive: "wind",
  speed: 2,
});
const valid = (n: number, a: number, b: number) => Number.isSafeInteger(n) && n >= a && n <= b;
const paint = (color: string) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color);
const socketName = (name: Socket) => typeof name === "string" && Object.hasOwn(sockets, name);
export function checkStyle(socket: Socket, s: WingStyle) {
  if (
    !socketName(socket) ||
    !exact(s, ["asset", "color", "tip", "span", "bend", "joint", "drive", "speed"]) ||
    s.asset !== "wing" ||
    !paint(s.color) ||
    !paint(s.tip) ||
    !valid(s.span, 60, 135) ||
    !valid(s.bend, 0, 40) ||
    !valid(s.speed, 1, 3) ||
    !["still", "wind", "light"].includes(s.drive) ||
    s.joint !== (s.drive === "still" ? "fixed" : socket === "hub" ? "axle" : "hinge")
  )
    throw Error("翼片的插槽、尺寸、颜色或关节不匹配。");
}
export const partAt = (e: Entity, socket: Socket) => e.mounts?.parts.find((p) => p.socket === socket);
export const socketSize = (spec: Pick<Species, "height" | "radius">, socket: Socket) => {
  const hub = socket === "hub",
    h = spec.height,
    r = spec.radius;
  const length = hub ? Math.min(h * 0.44, 1.32) : Math.min(h * 0.95, r * 2.85, 1.35);
  return {
    length,
    height: h * (hub ? 0.7 : 0.48),
    offset: hub ? r * 1.32 : r * 0.67,
    side: socket === "right" ? -1 : 1,
  };
};
export function validateFittings(w: World) {
  const ids = new Set<string>();
  for (const e of w.entities) {
    const m = e.mounts;
    if (m === undefined) continue;
    if (
      !exact(m, ["version", "revision", "parts"]) ||
      m.version !== 1 ||
      !valid(m.revision, 1, 1e9) ||
      !Array.isArray(m.parts) ||
      m.parts.length > 3 ||
      m.parts.length > m.revision
    )
      throw Error("装配版本或数量无效。");
    const used = new Set<Socket>();
    for (const p of m.parts) {
      if (
        !exact(p, ["id", "socket", "style", "phase", "lamp"]) ||
        typeof p.id !== "string" ||
        !/^f[1-9]\d{0,11}$/.test(p.id) ||
        Number(p.id.slice(1)) > w.seq ||
        ids.has(p.id) ||
        used.has(p.socket) ||
        !valid(p.phase, 0, 239)
      )
        throw Error("翼片标识、插槽或角度无效。");
      checkStyle(p.socket, p.style);
      if (
        p.style.drive === "light"
          ? typeof p.lamp !== "string" ||
            !/^b[1-9]\d{0,11}$/.test(p.lamp) ||
            Number(p.lamp.slice(1)) > w.seq
          : p.lamp !== undefined
      )
        throw Error("照明绑定无效。");
      ids.add(p.id);
      used.add(p.socket);
    }
  }
  if (ids.size > maxFittings) throw Error("本岛装配数量超过上限。");
}
export function applyFitting(w: World, e: Entity, change?: FitEdit) {
  const revision = e.mounts?.revision ?? 0;
  if (
    !change ||
    !exact(change, ["revision", "socket", "style"]) ||
    !socketName(change.socket) ||
    change.revision !== revision ||
    !valid(revision, 0, 1e9 - 1)
  )
    throw Error("装配已经变化，请重新查看。");
  const { socket, style } = change;
  const prior = partAt(e, socket);
  const parts = [...(e.mounts?.parts ?? [])];
  if (style === undefined) {
    if (!prior) throw Error("这个位置还没有翼片。");
    parts.splice(parts.indexOf(prior), 1);
  } else {
    checkStyle(socket, style);
    const light = style.drive === "light";
    if (light && e.port?.profile.wire !== "lit") throw Error("需要先给这个造物接上照明。");
    if (!prior && w.entities.reduce((n, q) => n + (q.mounts?.parts.length ?? 0), 0) >= maxFittings)
      throw Error("本岛最多安装 " + maxFittings + " 组翼片。");
    if (!prior && !valid(w.seq, 0, 1e12 - 2)) throw Error("对象编号已满。");
    const next: Fitting = {
      id: prior?.id ?? "f" + ++w.seq,
      socket,
      style: structuredClone(style),
      phase: prior?.phase ?? 0,
      ...(light ? { lamp: e.port!.binding } : {}),
    };
    if (prior) parts[parts.indexOf(prior)] = next;
    else parts.push(next);
  }
  e.mounts = { version: 1, revision: revision + 1, parts };
}
export function fitChanges(w: World, id: string, socket: Socket, style?: WingStyle): Change[] {
  const e = one(w, id);
  if (!e || !visible(e)) throw Error("请重新选择可见造物。");
  const ops: Change[] = [];
  if (style?.drive === "light" && !e.port)
    ops.push({ op: "ability", id, ability: { kind: "install", profile: appliance("lit", 5) } });
  if (style?.drive === "light" && e.port && e.port.profile.wire !== "lit")
    throw Error("已有其他能力。可以随风或固定，原能力仍然保留。");
  ops.push({
    op: "fit",
    id,
    fit: { revision: e.mounts?.revision ?? 0, socket, ...(style ? { style } : {}) },
  });
  return ops;
}
export type WingState = "moving" | "stopped" | "unpowered";
export const stateName = { moving: "运动中", stopped: "静止", unpowered: "未供电" };
export function wingState(w: World, e: Entity, p: Fitting): WingState {
  if (!visible(e) || p.style.drive === "still") return "stopped";
  if (p.style.drive === "light") {
    if (e.port?.binding !== p.lamp || e.port?.profile.wire !== "lit") return "unpowered";
    return e.fx.lit === true ? "moving" : "unpowered";
  }
  return sky(w).wind > 0 ? "moving" : "stopped";
}
// A visual indicator follows actual energy allocation. It makes no second
// request and has no authority to lift the host or produce electricity.
export function tickFittings(w: World) {
  for (const e of w.entities) {
    for (const p of e.mounts?.parts ?? []) {
      if (wingState(w, e, p) !== "moving") continue;
      const gain = p.style.drive === "wind" ? cap(sky(w).wind * 2, 0.08, 1.5) : 1;
      p.phase = (p.phase + Math.max(1, Math.round(gain * 10 * p.style.speed))) % 240;
    }
  }
}
