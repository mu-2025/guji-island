import { semanticView } from "../engine/living/semantics";
import { visible, type World, type Scalar } from "../engine/types";
import { objectName } from "./law-text";

export function ruleOptions(world: World) {
  const entries = world.entities.filter(visible);
  const conditions: [string, string, Scalar][] = [
    ["sky.night", "天黑了", true],
    ["sky.weather", "正在下雨", "rain"],
    ["sky.wind", "风力超过 0.5", 0.5],
  ];
  const outputs: [string, string, Scalar][] = [];
  for (const e of entries) {
    const id = e.id + ".",
      name = objectName(world, e.id) + " · ";
    conditions.push([id + "tapped", name + "被轻触", true], [id + "contact", name + "发生碰撞", true]);
    if (e.data.windRotor || e.data.power != null) conditions.push([id + "power", name + "正在供电", 0]);
    if (e.role === "walker" || e.id === "guji") {
      conditions.push([id + "hunger", name + "饥饿超过 60", 60]);
      outputs.push([id + "still", name + "停止走动", true], [id + "action", name + "跳舞", "dance"]);
    }
    const { offered, stock } = semanticView(e);
    if (stock || e.role === "plant" || e.data.food)
      conditions.push([id + "offers_food", name + "有可食用的食物", true]);
    for (const tag of ["water", "heat", "shelter"])
      if (offered.has(tag))
        conditions.push([
          id + "offers_" + tag,
          name + { water: "提供水源", heat: "提供热量", shelter: "提供庇护" }[tag],
          true,
        ]);
    if (e.data.food || stock || e.port?.profile.wire === "chilled")
      outputs.push([id + "chilled", name + "保持新鲜", true]);
    if (e.data.lit != null || e.port?.profile.wire === "lit")
      outputs.push([id + "lit", name + "点灯", true]);
    outputs.push([id + "glow", name + "发光", 1], [id + "spin", name + "旋转", 1.2]);
  }

  return { conditions, outputs };
}
