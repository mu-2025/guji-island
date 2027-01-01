import { make, native, start } from "../library";
import { applyAbility } from "./abilities";
import { supply } from "./equipment";
import { applyFitting, wing } from "./fittings";
import { applyHoist, motors, preset } from "./hoist";

export function liftWorld(name: string) {
  const w = start(name, "blank", 92);
  w.mode = "island";
  Object.assign(w.traits, { sky: false, life: false, garden: false });
  w.env.wind = 0.8;
  Object.assign(w.entities[0], { x: 0, z: 2.5 });
  const tower = make(w, native.cottage, 0, -1.9, {
    id: "windmill",
    name: "三叶风车",
    data: { size: 0.88 },
  });
  applyFitting(w, tower, { socket: "hub", revision: 0, style: { ...wing("hub"), bend: 15 } });
  const cell = make(w, native.gem, 2.42, -1.52, { id: "cell", name: "备用电池", data: { size: 0.95 } });
  applyAbility(w, cell, { kind: "install", profile: supply("battery", "piece", 5, 0, "always") });
  const ore = make(w, native.rock, 1.81, 0.78, {
    id: "ore",
    name: "蓝矿台",
    data: { size: 1.34, color: "#626abf" },
  });
  const spare = make(w, native.rock, -1.81, 0.78, {
    id: "spare",
    name: "赤矿台",
    data: { size: 1.05, color: "#e88450" },
  });
  const wheel = motors(w).find((m) => m.kind === "wheel")!;
  applyHoist(w, ore, { kind: "install", setup: { ...preset(wheel), mass: 3 } });
  applyHoist(w, spare, { kind: "install", setup: { ...preset(wheel), direction: "hold", mass: 1.5 } });
  make(w, native.petals, -3, 0.2, { name: "雪花", data: { size: 0.9, color: "#fff1d9" } });
  make(w, native.petals, 2.6, 1.6, { name: "金盏花", data: { size: 1.12, color: "#ffc74d" } });
  return w;
}
