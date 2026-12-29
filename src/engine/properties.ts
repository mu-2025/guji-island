import { cap, skies, type Data, type Role } from "./types";
const reserved = new Set([
  "__proto__",
  "prototype",
  "constructor",
  "valueOf",
  "toString",
  "toJSON",
  "hasOwnProperty",
]);
export function key(s: unknown) {
  return (
    typeof s === "string" &&
    /^[A-Za-z][\w-]{0,56}$/.test(s) &&
    !reserved.has(s) &&
    !Object.hasOwn(Object.prototype, s)
  );
}
const roles = ["walker", "wing", "plant", "shelter", "object"];
export function clean(a: unknown, n = 96) {
  return typeof a === "string"
    ? a
        .replace(/[\u0000-\u001f]/g, " ")
        .trim()
        .slice(0, n)
    : "";
}
export function coord(v: unknown) {
  return typeof v === "number" && isFinite(v) && Math.abs(v) <= 18;
}
export function safeRole(v: unknown, defaultRole: Role = "object"): Role {
  if (v == null) return defaultRole;
  if (!roles.includes(String(v))) throw Error("无法识别的生态角色");
  return v as Role;
}
export function data(a: unknown): Data {
  if (a == null) return {};
  if (typeof a !== "object" || Array.isArray(a) || Object.keys(a).length > 56)
    throw Error("属性过多，暂时不能保存");
  const d: Data = {};
  for (const [k, v] of Object.entries(a)) {
    if (!key(k)) throw Error("属性名需要调整");
    if (typeof v === "number" && isFinite(v)) d[k] = cap(v, -100000, 100000);
    else if (typeof v === "string") d[k] = clean(v, 110);
    else if (typeof v === "boolean") d[k] = v;
    else throw Error("不支持的属性值 " + k);
  }
  const limits: Record<string, number[]> = {
    size: [0.08, 5],
    vx: [-4, 4],
    vy: [-4, 4],
    vz: [-4, 4],
    mass: [0.1, 100],
    elasticity: [0, 1],
    friction: [0, 5],
    spring: [0, 25],
    growth: [0.04, 1],
    hunger: [0, 100],
    thirst: [0, 100],
    loneliness: [0, 100],
    fear: [0, 100],
    appetite: [1, 100],
    sight: [0.1, 18],
    memory: [0, 720],
    metabolism: [0, 20],
    fresh: [0, 100],
    decay: [0, 20],
    nutrition: [1, 100],
    servings: [0, 99],
    scent: [0, 18],
    danger: [0, 1000],
    joy: [0, 100],
    energy: [0, 100],
    fruit: [0, 99],
    speed: [0, 1],
    y: [-1, 9],
    altitude: [-1, 14],
    yaw: [-100, 100],
    glow: [0, 6],
    opacity: [0, 1],
    nectar: [0, 1],
    spin: [-15, 15],
    ripe: [0, 200],
    seeds: [0, 200],
    pollen: [0, 200],
  };
  for (const [k, [a, b]] of Object.entries(limits)) {
    if (d[k] === undefined) continue;
    if (!isFinite(+d[k])) throw Error(k + " 需要数值");
    d[k] = cap(+d[k], a, b);
  }
  for (const k of ["color", "tint"])
    if (d[k] != null && !/^#[0-9a-f]{6}$/i.test(String(d[k]))) throw Error("请使用六位颜色值");
  return d;
}
export function climate(d: Data) {
  const r: Data = {};
  if (d.weather !== undefined) {
    if (!Object.hasOwn(skies, String(d.weather))) throw Error("无法识别这种天气");
    r.weather = d.weather;
  }
  if (d.wind != null && isFinite(+d.wind)) r.wind = cap(+d.wind, 0, 4);
  if (d.temperature != null && isFinite(+d.temperature)) r.temperature = cap(+d.temperature, -90, 90);
  return r;
}
