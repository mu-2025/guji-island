import { make, native, start } from "../library";
import { previewRelation } from "../relations";
import { install } from "./programs";
import { applyAbility } from "./abilities";
import { appliance, generator } from "./equipment";

// Both islands use the ordinary light and food ledger. The name on the
// unpowered rock deliberately matches the original lamp.
export function relayWorld(receiver: boolean) {
  const w = start(receiver ? "萤花湾" : "星灯港", "blank", receiver ? 652 : 651);
  w.mode = "island";
  w.minute = 1140;
  w.traits.sky = false;
  w.traits.garden = false;
  Object.assign(w.entities[0], { x: 0, z: 2.6, until: w.minute + 80 });
  const traveler = make(w, native.puff, -2.4, -0.9, {
    id: receiver ? "guest" : "runner",
    name: receiver ? "莓莓" : "小橙",
    data: { autonomy: true, sight: 6, color: receiver ? "#e7c4ff" : "#ffb88a", speed: 0.15, hunger: 15 },
  });
  make(w, native.cottage, 1.8, -0.9, { name: "晚风小屋", data: { solid: false, size: 0.85 } });
  const lamp = make(w, receiver ? native.petals : native.gem, -1.2, 0.55, {
    id: receiver ? "firefly" : "guide",
    name: receiver ? "萤花" : "星灯",
    data: { size: 1.4 },
  });
  const box = make(w, receiver ? native.gem : native.mushroom, 1.9, 1.2, {
    id: receiver ? "keeper" : "basket",
    name: receiver ? "冰晶" : "菇篮",
    data: { size: 1.4, fruit: 0, servings: 1, edible: true, fresh: 100, food: "fruit", decay: 1 },
  });
  const source = make(w, receiver ? native.mushroom : native.petals, -0.4, -2.75, {
    id: receiver ? "sunhat" : "blossom",
    name: receiver ? "电伞菌" : "电花",
    data: { size: 1.35, fruit: 0 },
  });
  make(w, native.rock, -2.3, 2, { name: receiver ? "星灯" : "灰岩" });
  applyAbility(w, source, { kind: "install", profile: generator("always", 90, 0) });
  applyAbility(w, lamp, { kind: "install", profile: appliance("lit", 2) });
  applyAbility(w, box, { kind: "install", profile: appliance("chilled", 5) });
  w.circuit!.paths.push({ walker: traveler.id, lights: [lamp.id], darkSpeed: 0.25 });
  if (!receiver) {
    for (const c of [
      { field: "lit", target: lamp.id, subject: traveler.id, when: "nightOutside", priority: 9 },
      { field: "chilled", target: box.id, when: "always", unless: "night", priority: 8 },
    ] as const) {
      const plan = previewRelation(w, { version: 1, op: "add", value: true, ...c });
      if (plan.status !== "ready") throw Error(plan.reason);
      install(w, plan.operation);
    }
  }
  return w;
}
