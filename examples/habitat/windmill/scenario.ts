import type { PowerBill } from "../../../src/contracts/electricity";
import { native } from "../../../src/engine/library";
import { advance } from "../../../src/engine/rules";
import { distance, num, one, trace, type World } from "../../../src/engine/types";
import { compatible, port, validateCircuit } from "../../../src/engine/living/electricity";
import type { RelationDraft } from "../../../src/contracts/relations";
import type { Change } from "../../../src/engine/types";
import { previewRelation } from "../../../src/engine/relations";
import { act, cell, empty, grid, put } from "../scenes";

export const dusk = 19 * 60;
export const length = 32;
export const breeze = (step: number) => {
  if (step >= 6 && step < 11) return 0;
  if (step >= 22 && step < 26) return 2;
  return 1;
};

export type Night = { world: World; wind: null | 0 | 1 | 2; arrived?: number; undo?: Change[] };
export type Adjustment =
  | { op: "relation"; request: RelationDraft }
  | { op: "undo" }
  | { op: "priority"; first: string | null }
  | { op: "wire"; port: string; device: string | null }
  | { op: "wind"; level: Night["wind"] };

export function startNight(): Night {
  const w = empty();
  w.minute = dusk;
  w.name = "无风之夜";
  w.env.wind = breeze(0) / 3;
  put(w, "mill", cell(3, 3), "mill", { windRotor: true });
  put(w, "lamp", cell(7, 5), "post", { lit: false });
  put(w, "fish", cell(10, 4), "catch", { decay: 4 });
  put(w, "home", cell(13, 6), "cabin");
  put(w, "bear", cell(1, 6), "walker", { metabolism: 0, hunger: 5, sight: 10 });
  for (const [id, name, provides] of [
    ["bulb", "路灯", "light"],
    ["beacon", "信号灯", "light"],
    ["box", "冷藏箱", "cooling"],
    ["locker", "冰柜", "cooling"],
  ]) {
    const light = provides === "light";
    const device = put(w, light ? "lamp" : "fridge", light ? cell(7, 5) : cell(10, 4), id, { provides });
    device.name = name;
  }
  w.circuit = {
    version: 1,
    cursor: 0,
    sources: [{ id: "mill", capacity: 2, connected: true }],
    loads: [
      { target: "post", field: "lit", device: "bulb", connected: true, units: 1, priority: 1 },
      { target: "catch", field: "chilled", device: "box", connected: true, units: 1, priority: 0 },
    ],
    paths: [{ walker: "walker", lights: ["post"], darkSpeed: 0.4 }],
  };
  return { world: w, wind: null };
}

export function readings(n: Night) {
  const w = n.world;
  return {
    elapsed: w.minute - dusk,
    arrived: n.arrived,
    fresh: num(one(w, "catch")!, "fresh"),
    distance: distance(one(w, "walker")!, one(w, "cabin")!) / grid.unit,
  };
}

export function adjust(n: Night, change: Adjustment): Night {
  const next = structuredClone(n);
  const w = next.world;
  const c = w.circuit!;
  if (change.op === "relation") {
    const plan = previewRelation(w, change.request);
    if (plan.status !== "ready") throw Error(plan.reason);
    act(w, plan.operation);
    next.undo = [...(next.undo ?? []), plan.reverse].slice(-32);
    return next;
  }
  if (change.op === "undo") {
    const reverse = next.undo?.pop();
    if (!reverse) throw Error("没有可撤销的法则修改。");
    act(w, { ...reverse, name: "撤销上次法则修改" });
    return next;
  }
  let title: string;
  let paths: string[];
  if (change.op === "priority") {
    if (change.first !== null && !c.loads.some((l) => port(l) === change.first))
      throw Error("请指定已知的用电端口。");
    for (const l of c.loads) l.priority = Number(change.first === port(l));
    title = change.first === null ? "同级轮换" : change.first === "post.lit" ? "照明优先" : "冷藏优先";
    paths = c.loads.map((l) => l.target + ".priority_" + l.field);
  } else if (change.op === "wind" && [null, 0, 1, 2].includes(change.level)) {
    next.wind = change.level;
    title = change.level == null ? "跟随天气" : ["停风", "微风", "强风"][change.level];
    paths = ["sky.windSetting"];
    if (w.evidence) delete w.evidence["sky.wind"];
  } else if (change.op === "wire") {
    const line = c.loads.find((l) => port(l) === change.port);
    if (!line || (change.device !== null && !compatible(w, change.device, line.field)))
      throw Error("设备已移除或能力不匹配。");
    if (change.device !== null) line.device = change.device;
    line.connected = change.device !== null;
    title = change.device
      ? "接入" + one(w, change.device)!.name
      : "断开" + (one(w, line.device)?.name ?? change.port);
    paths = [line.target + ".wire_" + line.field];
  } else throw Error("无法识别这项调整。");
  validateCircuit(c);
  const event = trace(w, {
    source: "player",
    actors: [],
    parents: [],
    basis: "observed",
    title,
    en: "The circuit setting changed.",
    why: "玩家确认了这项调整。",
  });
  for (const path of paths) (w.evidence ??= {})[path] = event.no;
  return next;
}

// Both a preview and a committed minute run the same engine on a fresh copy.
export function stepNight(n: Night) {
  const before = readings(n);
  if (before.elapsed >= length) throw Error("这一晚已经结束。");
  const next = structuredClone(n);
  const w = next.world;
  const level = next.wind ?? breeze(before.elapsed);
  if (before.elapsed === 0 || w.env.wind !== level / 3 || !w.evidence?.["sky.wind"]) {
    const manual = w.evidence?.["sky.windSetting"];
    const weakening = w.env.wind > level / 3;
    const event = trace(w, {
      source: "nature",
      actors: [],
      parents: manual ? [manual] : [],
      basis: "observed",
      title: weakening && level === 1 ? "风力减弱为微风" : ["风停了", "微风", "强风"][level],
      en: "Wind at the rotor.",
      why: next.wind === null ? "这一分钟的自然风力。" : "这一分钟使用指定风力。",
    });
    (w.evidence ??= {})["sky.wind"] = event.no;
  }
  w.env.wind = level / 3;
  const bills: PowerBill[] = [];
  advance(w, native, [], undefined, grid, undefined, bills);
  const after = readings(next);
  if (after.distance < 0.5 && next.arrived == null) next.arrived = w.minute;
  const record = {
    bill: bills[0],
    cause: before.fresh > after.fresh ? w.evidence?.["catch.fresh"] : w.evidence?.["catch.chilled"],
    rules:
      w.programs
        ?.filter((p) => p.kind === "relate")
        .map((p) => ({ id: p.id, name: p.name, result: p.result ?? (p.on ? "未触发" : "已停用") })) ??
      [],
    ...readings(next),
    moved: before.distance - after.distance,
    lost: before.fresh - after.fresh,
  };
  return { next, record };
}
