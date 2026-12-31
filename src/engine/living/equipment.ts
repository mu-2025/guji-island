import type { Ability } from "../../contracts/ports";
export const phaseName = { day: "白天", night: "夜间", always: "全天" };

export function generator(when: Ability["when"], amount: number, every: number): Ability {
  return {
    version: 1,
    group: "grid",
    provides: ["supply"],
    when,
    wire: "source",
    stock: [{ key: "light", unit: "pulse", capacity: 100, amount }],
    ...(every ? { renew: { key: "light", every } } : {}),
  };
}
export function appliance(wire: "lit" | "chilled", priority: number): Ability {
  return {
    version: 1,
    group: "grid",
    provides: [wire === "lit" ? "light" : "cooling"],
    when: "always",
    wire,
    stock: [],
    priority,
  };
}
export function supply(
  key: string,
  unit: string,
  amount: number,
  every: number,
  when: Ability["when"],
): Ability {
  return {
    version: 1,
    group: "stations",
    provides: ["transfer"],
    when,
    stock: [{ key, unit, capacity: 100, amount }],
    ...(every ? { renew: { key, every } } : {}),
  };
}

export function abilityName(p: Ability) {
  if (p.mission) return p.mission.nutrition ? "果园觅食" : "收集" + resourceName(p.mission.demand.key);
  if (p.wire === "source") return phaseName[p.when] + "供能";
  if (p.wire === "lit") return "照明";
  if (p.wire === "chilled") return "冷藏";
  if (p.harvest) return "浇水结果";
  return p.stock.map((s) => resourceName(s.key)).join(" · ") || p.group;
}
const labels = new Map(
  Object.entries({
    tool: "备用桶",
    bucket: "水桶",
    wellWater: "井水",
    water: "桶中水",
    wet: "浇水进度",
    fruit: "果实",
    snack: "现成果实",
    battery: "电量",
    moonlight: "月光",
  }),
);
export const resourceName = (key: string) => labels.get(key) ?? key;
