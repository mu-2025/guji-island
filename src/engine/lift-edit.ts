import type { DriveSetup } from "../contracts/mechanics";
import { edit } from "./changes";
import { advance } from "./rules";
import { one, type World, type Change, type Entity, type Library } from "./types";
import { decimal } from "./living/transmission";
import { motionLabels, rigSetup } from "./living/hoist";

export function liftChange(e: Entity, setup?: DriveSetup): Change {
  const h = e.hoist;
  if (!h && !setup) throw Error("还没有升降台。");
  if (!h) return { op: "hoist", id: e.id, hoist: { kind: "install", setup: setup! } };
  const ref = { binding: h.binding, revision: h.revision };
  return {
    op: "hoist",
    id: e.id,
    hoist: setup ? { kind: "adjust", ...ref, setup } : { kind: "remove", ...ref },
  };
}
export function driveCommand(e: Entity, change: Partial<DriveSetup>) {
  return liftChange(e, { ...rigSetup(e), ...change });
}
export function previewLift(w: World, lib: Library, e: Entity, setup: DriveSetup) {
  const operation = liftChange(e, structuredClone(setup));
  const before = structuredClone(w),
    after = structuredClone(w);
  const label = e.name + " · " + (e.hoist ? "改变传动" : "安装升降台");
  edit(
    after,
    lib,
    { ops: [operation], origin: "control", cn: label, en: "", species: [], laws: [] },
    label,
  );
  advance(before, lib, []);
  advance(after, lib, []);
  const current = one(after, e.id)?.hoist?.last;
  if (!current) throw Error("无法核对升降结果。");
  const notes = [
    motionLabels[current.result] +
      " · " +
      decimal(current.from) +
      " → " +
      decimal(current.to) +
      " m，预计使用 " +
      decimal(current.used) +
      " J。",
  ];
  for (const other of before.entities) {
    if (other.id === e.id || !other.hoist?.last) continue;
    const r = one(after, other.id)?.hoist?.last;
    if (r && Math.abs(r.to - other.hoist.last.to) > 1e-8)
      notes.push(
        other.name +
          " 下一分钟高度由 " +
          decimal(other.hoist.last.to) +
          " 变为 " +
          decimal(r.to) +
          " m。",
      );
  }
  if (setup.source.kind === "battery" && setup.direction === "raise" && current.used > 0)
    notes.push("共用此电池的升降台合计扣 1 份电量。");
  if (w.laws.some((l) => l.on)) notes.push("预演未计入自定义脚本。");
  const minute = w.minute,
    serial = w.serial;
  return {
    notes,
    label,
    confirm(world: World) {
      if (w !== world || w.minute !== minute || serial !== w.serial || one(w, e.id) !== e)
        throw Error("世界已经变化，请重新预演。");
      return structuredClone(operation);
    },
  };
}
