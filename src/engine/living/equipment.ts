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
  if (p.wire === "source") return phaseName[p.when] + "供能";
  if (p.wire === "lit") return "照明";
  if (p.wire === "chilled") return "冷藏";
  return p.stock.map((s) => s.key).join(" · ") || p.group;
}
