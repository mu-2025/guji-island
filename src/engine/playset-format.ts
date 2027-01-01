import type { Playset, Slot } from "../contracts/playset";
import type { Signal } from "../contracts/relations";

export const roles: Record<Slot, string> = {
  lit: "照明设备",
  chilled: "冷藏设备",
  resident: "地面居民",
  plant: "空闲植物",
  supply: "原料供应",
};
export const signals: Record<Signal, string> = {
  always: "始终",
  night: "天黑后",
  outside: "在外时",
  nightOutside: "天黑且在外",
  home: "回家后",
  rain: "下雨时",
  calm: "停风时",
};
export const maxBytes = 16 * 1024;
export function conditionName({ when, unless }: { when: Signal; unless?: Signal }) {
  return when === "always" && unless === "night"
    ? "白天"
    : signals[when] + (unless ? "，除非" + signals[unless] : "");
}
function invalid(): never {
  throw Error("玩法包的版本、权限、对象或规则不匹配。请使用完整的 v1 文件。");
}
const int = (n: unknown, min: number, max: number) =>
  Number.isInteger(n) && Number(n) >= min && Number(n) <= max;
const only = (v: object, names: string[]) => {
  if (!v || typeof v !== "object" || Array.isArray(v) || Object.keys(v).some((k) => !names.includes(k)))
    invalid();
};
const known = (map: object, name: unknown) => typeof name === "string" && Object.hasOwn(map, name);
export function validatePlayset(p: Playset) {
  only(p, ["format", "version", "slots", "rules", "permissions"]);
  if (
    p.format !== "guji-playset" ||
    p.version !== 1 ||
    !Array.isArray(p.slots) ||
    !int(p.slots.length, 1, 16) ||
    p.slots.some((role) => !known(roles, role)) ||
    !Array.isArray(p.rules) ||
    !int(p.rules.length, 1, 8) ||
    !Array.isArray(p.permissions) ||
    !int(p.permissions.length, 1, 2)
  )
    invalid();
  const used = new Set<number>(),
    crops = new Set<number>(),
    permissions = new Set<string>();
  const check = (slot: number, valid: Slot[]) => {
    if (!int(slot, 0, p.slots.length - 1) || !valid.includes(p.slots[slot])) invalid();
    used.add(slot);
  };
  for (const rule of p.rules) {
    if (!rule) invalid();
    permissions.add(rule.kind);
    if (rule.kind === "power") {
      only(rule, [
        "kind",
        "target",
        "subject",
        "when",
        "unless",
        "priority",
        "value",
        "remaining",
        "nights",
      ]);
      check(rule.target, ["lit", "chilled"]);
      if (rule.subject !== undefined) {
        check(rule.subject, ["resident"]);
        if (
          ![rule.when, rule.unless].some((k) => k === "nightOutside" || k === "outside" || k === "home")
        )
          invalid();
      }
      if (
        !known(signals, rule.when) ||
        typeof rule.value !== "boolean" ||
        !int(rule.priority, 0, 10) ||
        (rule.unless !== undefined &&
          (!known(signals, rule.unless) ||
            String(rule.unless) === "always" ||
            rule.unless === rule.when)) ||
        (rule.remaining !== undefined &&
          (!int(rule.remaining, 1, 14400) || rule.nights !== undefined)) ||
        (rule.nights !== undefined && !int(rule.nights, 1, 7))
      )
        invalid();
    } else if (rule.kind === "crop") {
      only(rule, ["kind", "input", "target", "cost", "yield", "minutes", "when", "policy"]);
      check(rule.target, ["plant"]);
      check(rule.input, ["supply"]);
      if (
        crops.has(rule.target) ||
        !int(rule.minutes, 30, 720) ||
        !int(rule.cost, 1, 4) ||
        !int(rule.yield, 1, 4) ||
        !["day", "night", "always"].includes(rule.when) ||
        !["gather", "seed", "carry"].includes(rule.policy)
      )
        invalid();
      crops.add(rule.target);
    } else invalid();
  }
  if (
    used.size !== p.slots.length ||
    permissions.size !== p.permissions.length ||
    new Set(p.permissions).size !== permissions.size ||
    p.permissions.some((k) => !permissions.has(k))
  )
    invalid();
}
export function parsePlayset(raw: string): Playset {
  if (typeof raw !== "string" || new TextEncoder().encode(raw).length > maxBytes) invalid();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw Error("请打开玩法包 JSON 文件。");
  }
  validatePlayset(data);
  return data;
}
