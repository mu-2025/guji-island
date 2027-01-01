import { make, native, start } from "../library";
import { applyAbility } from "./abilities";
import { appliance, generator } from "./equipment";
import { applyFitting, wing } from "./fittings";

export function wingWorld(name: string) {
  const w = start(name, "blank", 67);
  w.mode = "island";
  w.traits.life = false;
  w.traits.garden = false;
  w.traits.sky = false;
  w.env.wind = 0.56;
  const cat = w.entities[0];
  Object.assign(cat, { x: -1.85, z: 1.35, facing: 0.15 });
  const rabbit = make(w, native.puff, 1.55, 1.45, {
    id: "pilot",
    name: "芋圆",
    data: { color: "#ffc58d", size: 1.28 },
  });
  for (const host of [cat, rabbit])
    for (const socket of ["left", "right"] as const)
      applyFitting(w, host, { socket, revision: host.mounts?.revision ?? 0, style: wing(socket) });
  const mill = make(w, native.cottage, 0, -1.25, { id: "mill", name: "翼灯小屋", data: { size: 1.06 } });
  const source = make(w, native.petals, -2.35, -1.45, {
    id: "bloom",
    name: "蓄光花",
    data: { color: "#ffe288", size: 1.34 },
  });
  applyAbility(w, source, { kind: "install", profile: generator("always", 12, 0) });
  applyAbility(w, mill, { kind: "install", profile: appliance("lit", 5) });
  applyFitting(w, mill, {
    socket: "hub",
    revision: 0,
    style: { ...wing("hub"), drive: "light", bend: 10, span: 92 },
  });
  make(w, native.grove, 2.7, -1.37, { name: "春树", data: { size: 0.78, color: "#88c451" } });
  make(w, native.petals, 2.98, 0.38, { name: "小花", data: { color: "#ffa0c5" } });
  return w;
}
