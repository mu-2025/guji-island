import { animal, type Anatomy } from "./anatomy";
import { clean, key, data, safeRole } from "../properties";
import {
  type Data,
  type Species,
  type World,
  type Library,
  type Point,
  distance,
  size,
  visible,
  visual,
} from "../types";
import { inland } from "../library";
import factory from "./parts.js?raw";
import finned from "./finned.js?raw";
import winged from "./winged.js?raw";
// A generic script may move only on a specific event. Its idle pose says
// nothing about that action, even if it has the same names as a built-in rig.
export function rigChecks(source?: string) {
  if (source === finned) return { parts: ["body", "dorsal", "pectoral fin"], moving: ["tail fin"] };
  if (source === winged) return { parts: ["breast", "head", "tail"], moving: ["wing"] };
}

export type Triple = [number, number, number];
export type Part = {
  tilt?: number;
  phase?: number;
  joint?: "swing" | "stride" | "breathe" | "look" | "blink" | "wag" | "ear";
  id: string;
  parent?: string;
  form: string;
  at?: Triple;
  size?: Triple;
  color?: string;
  axis?: "x" | "y" | "z";
  rate?: number;
  repeat?: number;
  arm?: number;
  script?: string;
};
export type Blueprint = {
  kind: string;
  title: string;
  en: string;
  template?: "windmill" | "lamp" | "animal" | "food";
  color?: string;
  blades?: number;
  anatomy?: Anatomy;
  aliases?: string[];
  defaults?: Data;
  role?: Species["role"];
  parts?: Part[];
};
const wood = "#815137",
  cream = "#fff2c7";
function pieces(b: Blueprint): Part[] {
  const out: Part[] = [];
  function put(
    id: string,
    form: string,
    at: Triple,
    size: Triple,
    color?: string,
    extra: Partial<Part> = {},
  ) {
    out.push({ id, form, at, size, color, ...extra });
  }
  switch (b.template) {
    case "windmill":
      put("tower", "tower", [0, 0.65, 0], [0.78, 1.3, 0.78]);
      put("rim", "cylinder", [0, 0.1, 0], [0.89, 0.2, 0.89], cream);
      put("roof", "cone", [0, 1.5, 0], [0.92, 0.56, 0.92], "#df7048");
      put("door", "box", [0, 0.34, 0.354], [0.25, 0.47, 0.065], wood);
      put("rotor", "ball", [0, 1.1, 0.43], [0.2, 0.2, 0.2], wood, { axis: "z", rate: 0.7 });
      put("spar", "box", [0, 0, 0], [0.04, 0.67, 0.045], wood, {
        parent: "rotor",
        arm: 0.32,
        repeat: b.blades ?? 4,
      });
      put("sail", "box", [0.06, 0, 0], [0.19, 0.46, 0.045], cream, {
        parent: "rotor",
        arm: 0.48,
        repeat: b.blades ?? 4,
      });
      break;
    case "lamp":
      put("base", "cylinder", [0, 0.08, 0], [0.42, 0.16, 0.42], wood);
      put("pole", "cylinder", [0, 0.55, 0], [0.09, 1, 0.09], wood);
      put("light", "ball", [0, 1.1, 0], [0.47, 0.51, 0.47]);
      put("hat", "cone", [0, 1.4, 0], [0.57, 0.32, 0.57], wood);
      break;
    case "animal":
      out.push(...animal(b.anatomy));
      break;
    case "food":
      put("fruit", "ball", [0, 0.21, 0], [0.45, 0.42, 0.44]);
      put("leaf", "ball", [0.09, 0.42, 0], [0.22, 0.06, 0.1], "#62964b");
      break;
    case undefined:
      break;
    default:
      throw Error("未知蓝图模板");
  }
  for (const q of b.parts ?? []) {
    const idx = out.findIndex((p) => p.id === q.id);
    if (idx >= 0 && b.template) out[idx] = { ...out[idx], ...q };
    else out.push(q);
  }
  return out;
}
const bad = (): never => {
  throw Error("造物蓝图的部件、连接点或尺寸无效。请检查父节点、数量和颜色。");
};
export function blueprint(b: Blueprint): Species {
  if (!b || !key(b.kind) || (b.parts != null && (!Array.isArray(b.parts) || b.parts.length > 80)))
    return bad();
  if (b.anatomy != null && (typeof b.anatomy !== "object" || Array.isArray(b.anatomy))) return bad();
  const plan = b.anatomy?.plan;
  if (plan != null && (b.template !== "animal" || !["legs", "fins", "wings"].includes(plan)))
    throw Error("这个身体结构需要自定义造型，不能直接使用现有蓝图。");
  if (plan === "fins" || plan === "wings") {
    if (b.parts?.length) throw Error("带额外部件的游鱼或飞鸟需要自定义造型。");
    const swim = plan === "fins";
    const defaults = data({
      color: b.color ?? (swim ? "#ff9345" : "#6798e3"),
      size: swim ? 0.62 : 0.68,
      speed: swim ? 0.115 : 0.145,
      ...(swim ? { longBody: b.anatomy?.build === "long" } : { y: 3.2 }),
      ...(b.anatomy?.belly ? { belly: b.anatomy.belly } : {}),
      ...b.defaults,
      habitat: swim ? "water" : "air",
      locomotion: swim ? "swim" : "fly",
      autonomy: false,
      solid: false,
    });
    return {
      kind: b.kind,
      title: clean(b.title, 26) || b.kind,
      en: clean(b.en, 40) || b.kind,
      role: "object",
      aliases: b.aliases,
      tags: [plan, String(defaults.habitat)],
      height: swim ? 0.64 : 1,
      radius: swim ? 0.7 : 0.78,
      defaults,
      source: swim ? finned : winged,
      desc: swim
        ? "Blueprint v2 · fins · +Z forward, finColor, belly, longBody"
        : "Blueprint v2 · wings · +Z forward, wingColor, beakColor, belly",
    };
  }
  const parts = pieces(b),
    points = new Map<string, { r: number; y: number; orbit: number }>();
  let height = 0,
    radius = 0,
    count = 0;
  const color =
    b.color ??
    { animal: "#c47a3b", food: "#e46849", lamp: "#ffe299", windmill: "#539ad6" }[
      b.template ?? "windmill"
    ];
  const defaults = data({
    color,
    ...(b.template === "lamp"
      ? { lit: false }
      : b.template === "animal"
        ? { autonomy: true, size: 0.76 }
        : b.template === "food"
          ? { solid: false, servings: 1, nutrition: 40, food: b.kind, consumable: true }
          : b.template === "windmill"
            ? { windRotor: true, size: 0.8 }
            : {}),
    ...b.defaults,
  });
  const compiled = parts.map((p) => {
    const {
      id,
      parent,
      form,
      at = [0, 0, 0],
      size: s = [0.3, 0.3, 0.3],
      color,
      repeat = 1,
      axis = "z",
      rate = 0,
      arm = 0,
      tilt = 0,
      joint,
      phase = 0,
      script,
    } = p;
    if (
      !key(id) ||
      points.has(id) ||
      !["group", "box", "ball", "cylinder", "tower", "cone", "custom"].includes(form) ||
      (parent != null && (!key(parent) || !points.has(parent))) ||
      !["x", "y", "z"].includes(axis) ||
      !Number.isInteger(repeat) ||
      repeat < 1 ||
      repeat > 16 ||
      !Number.isFinite(tilt) ||
      Math.abs(tilt) > Math.PI * 2 ||
      !Number.isFinite(phase) ||
      Math.abs(phase) > 10 ||
      (joint != null &&
        !["swing", "stride", "breathe", "look", "blink", "wag", "ear"].includes(joint)) ||
      !Number.isFinite(rate) ||
      Math.abs(rate) > 15 ||
      !Number.isFinite(arm) ||
      Math.abs(arm) > 4 ||
      !Array.isArray(at) ||
      !Array.isArray(s) ||
      at.length !== 3 ||
      s.length !== 3 ||
      [...at, ...s].some((v) => !Number.isFinite(v) || Math.abs(v) > 6) ||
      s.some((v) => v < 0.005) ||
      (color != null && !/^#[a-f0-9]{6}$/i.test(color)) ||
      (form === "custom" && (typeof script !== "string" || script.length > 12000))
    )
      return bad();
    count += repeat;
    if (count > 100) return bad();
    const base = points.get(parent ?? "") ?? { r: 0, y: 0, orbit: 0 };
    const orbit = base.orbit + Math.abs(arm);
    const r = base.r + Math.hypot(at[0], at[2]),
      y = base.y + at[1];
    if (repeat === 1) points.set(id, { r, y, orbit });
    else if (parts.some((q) => q.parent === id)) return bad();
    // Use the sweep, not just the resting pose, for repeated moving parts.
    const extent = Math.max(s[0], s[2], arm ? s[1] : 0) / 2;
    radius = Math.max(
      radius,
      b.template === "windmill" && p.parent === "rotor" && !b.parts?.length
        ? Math.hypot(base.r + s[2] / 2, Math.hypot(Math.abs(at[0]) + s[0] / 2, orbit + s[1] / 2))
        : r + orbit + extent,
    );
    height = Math.max(height, y + orbit + (arm ? extent : s[1] / 2));
    return {
      id,
      parent,
      form,
      at,
      s,
      color,
      repeat,
      axis,
      rate,
      arm,
      tilt,
      joint,
      phase,
      script: form === "custom" ? script : undefined,
    };
  });
  if (
    !compiled.some((p) => p.form !== "group") ||
    radius > 4 ||
    height > 6 ||
    height <= 0 ||
    new Set(compiled.map((p) => p.id)).size !== compiled.length
  )
    return bad();
  return {
    kind: b.kind,
    title: clean(b.title, 36) || clean(b.en, 36) || b.kind,
    en: clean(b.en, 48) || b.kind,
    role: safeRole(b.role, b.template === "animal" ? "walker" : "object"),
    tags: [b.template ?? "model"],
    aliases: b.aliases,
    radius: Math.max(0.1, radius),
    height,
    defaults,
    desc: "Blueprint v1 · " + (b.template ?? "parts") + " · " + compiled.map((p) => p.id).join(","),
    source: "const parts=" + JSON.stringify(compiled) + ";\n" + factory,
  };
}
export function findSite(w: World, lib: Library, p: Point, r: number, auto = false): Point | undefined {
  const obstacles = w.entities
    .filter((e) => e.kind !== "isle" && visible(e) && !e.data.anchor && Number(e.data.y || 0) < 1)
    .map((e) => ({ x: e.x, z: e.z, r: lib[visual(e)].radius * size(e) }));
  const free = (q: Point) =>
    inland(w, q.x, q.z, Math.min(0.7, r * 0.65)) && !obstacles.some((e) => distance(q, e) < r + e.r);
  if (free(p)) return p;
  // Prefer the nearest legal point on the requested side of the island.
  if (auto)
    for (let ring = 1; ring <= 18; ring++) {
      const n = ring * 8;
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        const q = { x: p.x + 0.14 * ring * Math.cos(a), z: p.z + 0.14 * ring * Math.sin(a) };
        if (Math.abs(q.x) <= 18 && Math.abs(q.z) <= 18 && free(q)) return q;
      }
    }
  // A dense island may still have a small pocket missed by random sampling.
  if (auto)
    for (let i = 1; i <= 1600; i++) {
      const a = i * 2.399963229728653,
        rho = Math.sqrt(i / 1600) * 5;
      const q = { x: Math.cos(a) * rho, z: Math.sin(a) * rho };
      if (free(q)) return q;
    }
  return undefined;
}
