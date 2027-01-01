import {
  type Data,
  type Entity,
  type Library,
  MAX_OBJECTS,
  type Role,
  type Species,
  type World,
  dice,
  distance,
  rand,
  size,
  unique,
  visual,
} from "./types";
function spec(
  kind: string,
  title: string,
  en: string,
  role: Role,
  radius: number,
  height: number,
  tags: string,
  defaults: Data = {},
): Species {
  return {
    kind,
    title,
    en,
    role,
    radius,
    height,
    tags: tags.split(","),
    aliases: synonyms[kind] ?? [],
    defaults,
  };
}
// Names safe for creation and editing are narrower than the search index.
// For example, a fruit tree can be found by "fruit" but isn't a piece of fruit.
const synonyms: Record<string, string[]> = {
  guji: ["cat", "kitten"],
  cottage: ["home", "house", "cabin", "hut", "cottage"],
  grove: ["tree"],
  petals: ["flower", "bloom", "blossom"],
  mushroom: ["fungus", "toadstool"],
  puff: ["bunny", "rabbit", "hare"],
  sprite: ["butterfly", "fairy"],
  pool: ["pond", "pool"],
  gem: ["crystal", "gem"],
  isle: ["islet", "island"],
  rock: ["stone", "rock", "boulder"],
};
export const native: Library = Object.fromEntries(
  [
    spec("guji", "咕叽", "Guji", "companion", 0.44, 1.48, "cat,kitten,friend,partner", {
      hunger: 22,
      energy: 88,
      joy: 78,
      speed: 0.052,
    }),
    spec(
      "cottage",
      "橡果屋",
      "Acorn cottage",
      "shelter",
      1.04,
      2.62,
      "home,house,cabin,shelter,hut,building",
      { color: "#ef7846" },
    ),
    spec("grove", "蜜果树", "Fruit tree", "plant", 0.78, 2.6, "tree,fruit,orchard,wood,garden", {
      color: "#89c750",
      fruit: 2,
      growth: 1,
      nectar: 0.75,
    }),
    spec("petals", "星瓣花", "Starflower", "plant", 0.34, 0.77, "flower,bloom,plant,blossom,pollen", {
      color: "#ff8190",
      fruit: 0,
      growth: 0.94,
      nectar: 0.84,
    }),
    spec("mushroom", "伞菌", "Mushroom", "plant", 0.33, 0.7, "mushroom,fungus,toadstool", {
      color: "#ee6547",
      growth: 0.82,
      fruit: 0,
      nectar: 0.45,
    }),
    spec("puff", "绒团", "Bun", "walker", 0.32, 0.86, "bunny,rabbit,bun,hare,animal,creature", {
      color: "#fff1d8",
      energy: 77,
      hunger: 53,
      speed: 0.044,
    }),
    spec("sprite", "芽翅", "Flitter", "wing", 0.24, 0.5, "insect,spirit,butterfly,pollinator,fairy", {
      color: "#ffb33f",
      y: 1.25,
      speed: 0.065,
      pollen: 0,
    }),
    spec("pool", "月泉", "Pond", "object", 0.94, 0.16, "pond,pool,water,spring,lily"),
    spec("gem", "流光石", "Crystal", "object", 0.38, 1.12, "crystal,light,stone,gem", {
      color: "#85ebff",
      glow: 0.56,
    }),
    spec("isle", "浮洲", "Islet", "object", 1.78, 0.5, "islet,island,land,terrain"),
    spec("cloud", "云团", "Cloud", "object", 0.92, 0.82, "cloud,sky", {
      y: 3.4,
      color: "#fffaf4",
    }),
    spec("rock", "岩石", "Rock", "object", 0.46, 0.61, "stone,rock,boulder", {
      color: "#a2abba",
    }),
  ].map((a) => [a.kind, a]),
);
export const seasons = {
  sky: "风与天气",
  life: "生活与休息",
  garden: "生长与结果",
  travel: "授粉与播种",
  balance: "林地演替",
};
export const hints: Record<string, string> = {
  sky: "随时间改变天气和风力。手动指定的天气会保持一段时间。",
  life: "居民会寻找食物、休息和躲雨。咕叽还会探访新邻居，记得最近的发现。",
  garden: "草木白天生长，雨水滋养花蜜，果实会在合适的温度下成熟。",
  balance:
    "温度与周围植株会影响生机。过密的自然后代会逐渐休眠、化为养分，给新芽腾出空间。你亲手创造的植物会保留。",
  travel: "传粉者在植株间携带花粉，授粉的植物有机会结出果实或在空地上播种。",
};
export const moods: Record<string, string> = {
  dormant: "休眠",
  hover: "悬停",
  idle: "悠闲",
  wander: "漫步",
  home: "回家",
  rest: "休息",
  eat: "觅食",
  sleep: "熟睡",
  greet: "探访",
  feed: "收集花蜜",
  carry: "传粉",
  explore: "探索",
  follow: "跟随",
  moving: "赶路",
  exchange: "使用设施",
  swim: "游泳",
  fly: "飞行",
  rule: "遵循法则",
  dance: "欢舞",
  jump: "跳跃",
  bloom: "生长",
  watch: "观察",
  shelter: "避雨",
  drink: "喝水",
  flee: "避险",
  warm: "取暖",
  stay: "停留",
  wave: "挥手",
};
export const mood = (e: Entity) => String(e.fx.action ?? e.data.action ?? moods[e.action] ?? e.action);
export const numberName = (w: World, s: Species) => {
  let index = 1;
  let name = s.en;
  while (w.entities.some((e) => e.name === name)) name = s.en + " " + ++index;
  return name;
};
export const MAX_CUSTOM = 120;
export const customObjects = (w: World) => w.entities.filter((e) => !native[visual(e)]);
export function capacity(w: World) {
  const custom = customObjects(w);
  return {
    total: w.entities.length,
    maxTotal: MAX_OBJECTS,
    custom: custom.length,
    maxCustom: MAX_CUSTOM,
    customIds: custom.map((e) => e.id),
  };
}
export function make(w: World, s: Species, x: number, z: number, p: Partial<Entity> = {}): Entity {
  if (w.entities.length >= MAX_OBJECTS)
    throw Error("这个世界已达到 " + MAX_OBJECTS + " 个物体，请先在「万物」里移除一个。隐藏仍占名额。");
  const role = p.role || s.role;
  const e: Entity = {
    id: p.id || unique(w, "e"),
    movable: p.movable ?? true,
    name: p.name || numberName(w, s),
    kind: s.family ?? s.kind,
    visual: s.family ? s.kind : undefined,
    role,
    x,
    z,
    born: w.minute,
    action: role === "plant" ? "bloom" : "idle",
    facing: 0,
    until: w.minute + Math.round(rand(w) * 12),
    data: {
      size: 1,
      ...(role === "walker"
        ? { energy: 85, hunger: 44, speed: 0.047 }
        : role === "wing"
          ? { speed: 0.062, pollen: 0, y: 1.3 }
          : role === "plant"
            ? { growth: 1, fruit: 0, nectar: 0.53 }
            : {}),
      ...s.defaults,
      ...p.data,
    },
    fx: {},
  };
  w.entities.push(e);
  return e;
}
// The terrain and navigation mesh share the coastline, including satellite islets.
export function edge(angle: number, seed: number) {
  const p = (seed % 628) / 100;
  return (
    5.08 +
    0.28 * Math.sin(3 * angle + p) +
    0.19 * Math.cos(5 * angle - p * 0.5) +
    0.11 * Math.sin(angle * 8 + 1.9) +
    0.07 * Math.sin(12 * angle + p)
  );
}
export const walkEdge = (w: World, angle: number) =>
  w.mode === "blank" ? 5.4 : edge(angle, w.seed) - 0.73;
export const isletRadius = (e: Entity) => 1.52 * size(e);
export function inland(w: World, x: number, z: number, pad = 0) {
  if (Math.hypot(x, z) < walkEdge(w, Math.atan2(z, x)) - pad) return true;
  if (w.mode === "blank") return false;
  return w.entities.some(
    (e) => e.kind === "isle" && Math.hypot(x - e.x, z - e.z) < isletRadius(e) - pad,
  );
}
export function spot(
  w: World,
  lib: Library,
  radius: number,
  base?: { x: number; z: number },
  water = false,
) {
  let best = { x: 0, z: 0 },
    score = -Infinity;
  for (let j = 0; j < 80; j++) {
    const a = rand(w) * 6.283185,
      r = base ? 0.7 + rand(w) * 2.3 : water ? 6.5 + rand(w) * 2.25 : Math.sqrt(rand(w)) * 4.4;
    const point = {
      x: (base?.x || 0) + r * Math.cos(a),
      z: (base?.z || 0) + r * Math.sin(a),
    };
    if (!water && !inland(w, point.x, point.z, Math.min(0.7, radius * 0.7))) continue;
    const clearance = Math.min(
      10,
      ...w.entities.map((e) => distance(e, point) - (lib[e.kind]?.radius || 0.4) * size(e) - radius),
    );
    if (clearance > score) {
      score = clearance;
      best = point;
    }
    if (clearance > 0.13) break;
  }
  return best;
}
export function start(name: string, mode: World["mode"], seed: number): World {
  const w: World = {
    version: 1,
    name,
    mode,
    seed,
    rng: seed,
    seq: 0,
    serial: 0,
    minute: 540,
    env: { weather: "clear", wind: 0.36, temperature: 21, weatherUntil: 800 },
    envFx: {},
    entities: [],
    laws: [],
    history: [],
    archive: [],
    traits: {
      sky: true,
      life: true,
      garden: true,
      travel: true,
      balance: true,
    },
    intro: 540,
  };
  const rng = dice(seed);
  const g = make(w, native.guji, mode === "blank" ? 0 : 0.14, mode === "blank" ? 0 : 1.55, {
    id: "guji",
  });
  g.action = "watch";
  g.until = w.minute + 70;
  g.facing = 0.11;
  if (mode === "blank") return w;
  // A garden layout, not a script. Only positions, traits and visual variations are seeded.
  const place = (kind: string, x: number, z: number, name: string, data: Data = {}) =>
    make(w, native[kind], x, z, { name, data });
  const side = rng() > 0.64 ? -1 : 1;
  place("cottage", -1.43 * side, -1.49, "Nest", { yaw: 0.35 * side });
  const trees = [
    [-3.25, -0.36, 1],
    [-0.23, -3.33, 0.86],
    [1.64, -2.13, 1.14],
    [3.47, -0.46, 0.9],
    [-2.83, 1.7, 0.66],
  ];
  const leaf = ["#91ca48", "#ffab60", "#95d663", "#64bf72", "#ff91a0"];
  trees.forEach(([x, z, r], i) =>
    place(
      "grove",
      x * side + (rng() - 0.5) * 0.26,
      z + (rng() - 0.5) * 0.23,
      ["Pip", "Maple", "Pippa", "Moss", "Peach"][i],
      {
        size: r,
        fruit: Math.floor(rng() * 4) + 1,
        color: leaf[i],
        yaw: rng() * 6,
      },
    ),
  );
  place("pool", 2.06 * side, 1.36, "Dew", { size: 1.08, yaw: -0.26 });
  for (const [x, z] of [
    [-1.25, 2.94],
    [-3.55, 0.94],
    [-0.27, -0.8],
    [3.13, 1.77],
    [0.84, 3.29],
    [2.73, -1.47],
  ]) {
    const kind = rng() < 0.33 ? "mushroom" : "petals";
    place(kind, x * side, z, numberName(w, native[kind]), {
      yaw: rng() * 0.5,
      size: 0.7 + rng() * 0.46,
      color:
        kind === "mushroom"
          ? "#ef6a42"
          : ["#fff3b0", "#ff7799", "#bd9afa", "#ff9858"][Math.floor(rng() * 4)],
    });
  }
  place("puff", -1.68 * side, 0.74, "Mochi", {
    hunger: 45 + Math.floor(rng() * 35),
  });
  place("puff", 0.93 * side, -0.48, "Tofu", { color: "#deb7ec", size: 0.82 });
  place("sprite", 0.55, -0.3, "Zuzu", { color: "#ffb936", y: 1.42 });
  place("sprite", -2.55, 0.78, "Mint", { color: "#6cd6ee", y: 1.72 });
  return w;
}
