import { start, native, make } from "../../src/engine/library";
import { type World, type Data, one, visible } from "../../src/engine/types";
import { point, index, consider } from "../../src/engine/living/brain";
import { advance } from "../../src/engine/rules";
export const grid = { width: 16, height: 10, unit: 0.5, bounded: true, rate: 1 };
export const cell = (x: number, y: number) => x + y * grid.width;
export const pos = (i: number) => point(grid, i);
export const ids = (w: World) => w.entities.filter(visible);
export const profiles: Record<string, Data> = {
  bear: { likes_fish: 95, likes_honey: 88, likes_apple: 65, likes_berry: 72, fear: 55 },
  rabbit: { diet: "apple,berry,carrot", likes_carrot: 100, likes_apple: 90, likes_berry: 65, fear: 100 },
  fox: { diet: "fish,berry", likes_fish: 97, likes_berry: 45, fear: 10, danger: 105 },
  squirrel: {
    diet: "apple,berry,nut",
    likes_nut: 100,
    likes_apple: 76,
    likes_berry: 80,
    curiosity: 1,
    fear: 85,
  },
};
export const labels: Record<string, string> = {
  bear: "小熊",
  rabbit: "兔子",
  fox: "狐狸",
  squirrel: "松鼠",
  fish: "鲜鱼",
  apple: "苹果",
  berry: "浆果",
  carrot: "胡萝卜",
  honey: "蜂蜜",
  nut: "坚果",
  water: "水源",
  rock: "石头",
  tree: "松树",
  home: "小屋",
  heater: "火堆",
  fridge: "冷藏格",
  mill: "风车",
  lamp: "路灯",
  ball: "弹球",
  custom: "星星果",
};
export const foods: Record<string, number[]> = {
  fish: [68, 4, 6],
  honey: [52, 3, 0],
  apple: [32, 2, 1],
  berry: [24, 1.5, 2],
  carrot: [55, 3, 1],
  nut: [64, 4, 0],
  custom: [70, 3, 0],
};
export const where = (e: { x: number; z: number }) => index(grid, e);
export function empty(seed = 42) {
  const w = start("Habitat", "blank", seed);
  w.traits = { life: true, travel: false, garden: false, sky: false, balance: false };
  w.entities[0].data.visible = false;
  w.env.wind = 1;
  return w;
}
export function put(w: World, kind: string, i: number, id?: string, values: Data = {}) {
  const { x, z } = pos(i);
  const animal = profiles[kind],
    food = foods[kind];
  const spec = animal
    ? native.puff
    : kind === "home"
      ? native.cottage
      : kind === "water"
        ? native.pool
        : native.gem;
  const data: Data = {
    icon: kind,
    solid: false,
    glow: 0,
    ...(animal
      ? {
          autonomy: true,
          metabolism: 2,
          hunger: 78,
          appetite: 35,
          thirst: 0,
          energy: 90,
          sight: 2.25,
          speed: 0.5,
          memory: 24,
          ...animal,
        }
      : food
        ? { servings: 1, food: kind, nutrition: food[0], scent: food[1], decay: food[2], fresh: 100 }
        : kind === "heater"
          ? { heat: true }
          : kind === "water"
            ? { water: true }
            : kind === "rock" || kind === "tree"
              ? { solid: true, size: 0.67 }
              : {}),
    ...values,
  };
  const e = make(w, spec, x, z, { name: labels[kind], id, data });
  return e;
}
export function inspect(w: World, id: string) {
  return consider(w, native, one(w, id)!, grid);
}
export function tick(w: World) {
  advance(w, native, [], undefined, grid);
}
export function meadow() {
  const w = empty();
  put(w, "bear", 103, "cub");
  put(w, "rabbit", 38, "bunny");
  put(w, "squirrel", 126, "nutkin");
  for (const i of [52, 68, 84, 100, 73, 74, 90, 106]) put(w, "rock", i);
  for (const i of [1, 16, 15, 30, 96, 144, 146, 157, 159, 118]) put(w, "tree", i);
  put(w, "fish", 50, "fish", { chilled: true });
  put(w, "honey", 60);
  put(w, "nut", 92);
  put(w, "carrot", 35);
  put(w, "apple", 42);
  put(w, "berry", 114);
  put(w, "water", 121);
  put(w, "home", 24);
  put(w, "heater", 132);
  return w;
}

import { edit } from "../../src/engine/changes";
import { type Change, attr, dice, sky } from "../../src/engine/types";
export function act(w: World, ...ops: Change[]) {
  return edit(
    w,
    native,
    { ops, species: [], laws: [], origin: "control", en: "Experiment", cn: ops[0]?.name || "调整实验" },
    "沙盘操作",
  );
}
export function wind(w: World, permanent = false) {
  if (w.programs?.some((p) => p.id === "gust")) act(w, { op: "cancel", id: "gust" });
  act(w, {
    op: "task",
    name: "吹风",
    id: "gust",
    control: { to: "sky.wind", value: 1, mode: permanent ? "hold" : "once", minutes: 3 },
  });
}
export function circuit() {
  const w = empty();
  w.env.wind = 0;
  put(w, "mill", 51, "mill", { rotorSpeed: 0, power: 0 });
  put(w, "lamp", 60, "lamp", { lit: false });
  put(w, "fish", 87, "fish", { fresh: 100, decay: 10 });
  put(w, "bear", 132, "cub", { hunger: 20 });
  put(w, "apple", 141, "apple");
  for (const i of [1, 2, 13, 14, 25, 31, 79, 82, 96, 112, 129, 154, 155]) put(w, "tree", i);
  const wire = (
    id: string,
    name: string,
    read: string,
    to: string,
    value: boolean | number,
  ): Change => ({
    op: "relate",
    id,
    name,
    control: { when: [{ read, op: "gt", value: 0 }], to, value },
  });
  act(
    w,
    wire("turn", "有风 → 叶片转动", "sky.wind", "mill.rotorSpeed", 1),
    wire("generate", "叶片转动 → 发电", "mill.rotorSpeed", "mill.power", 1),
    wire("light", "有电 → 路灯亮", "mill.power", "lamp.lit", true),
    wire("chill", "有电 → 鱼保鲜", "mill.power", "fish.chilled", true),
  );
  return w;
}
export function arena() {
  const w = empty();
  put(w, "ball", cell(4, 5), "ball", {
    body: "dynamic",
    size: 0.48,
    vx: 2,
    friction: 0.04,
    elasticity: 1,
  });
  for (const x of [1, 12])
    for (let y = 3; y <= 7; y++) put(w, "rock", cell(x, y), undefined, { elasticity: 1 });
  put(w, "lamp", cell(12, 2), "lamp", { lit: false });
  for (const i of [0, 1, 14, 15, 17, 31, 144, 126, 158, 159]) put(w, "tree", i);
  act(w, {
    op: "relate",
    id: "impact",
    name: "撞击 → 亮灯 3 分钟",
    control: {
      when: [{ read: "ball.hit", op: "eq", value: true }],
      to: "lamp.lit",
      mode: "event",
      minutes: 3,
      value: true,
    },
  });
  return w;
}
export function chase() {
  const w = empty();
  put(w, "rabbit", 70, "bunny", { hunger: 85 });
  put(w, "fox", 69, "fox", { hunger: 72 });
  put(w, "fish", 34, "fish");
  put(w, "carrot", 67);
  put(w, "apple", 44);
  put(w, "water", 92);
  put(w, "home", 34 + 80);
  for (const i of [9, 16, 30, 41, 89, 105, 121, 127, 130, 155, 143]) put(w, "tree", i);
  return w;
}
export const samples = [meadow, chase, circuit, arena, empty];
export function forageTrial(seed: number) {
  const rand = dice(seed);
  const w = empty(seed),
    b = put(w, "bear", 0, "cub", { sight: 1, hunger: 70, metabolism: 0 });
  const blocked = new Set<number>();
  for (let i = 0; i < 40; i++) {
    const at = 1 + Math.floor(rand() * 158);
    if (!blocked.has(at)) {
      put(w, "rock", at);
      blocked.add(at);
    }
  }
  put(w, "custom", 159, "fruit", { scent: 0 });
  // Independent connectivity oracle. The animal itself never sees this answer.
  const queue = [0],
    seen = new Set(queue);
  for (const i of queue)
    for (const j of [i + 1, i - 1, i + 16, i - 16]) {
      if (j < 0 || j >= 160 || Math.abs((i % 16) - (j % 16)) > 1 || blocked.has(j) || seen.has(j))
        continue;
      queue.push(j);
      seen.add(j);
    }
  let n = 0,
    collisions = 0;
  for (; n < 500 && !b.data.lastMeal; n++) {
    tick(w);
    if (blocked.has(where(b))) collisions++;
  }
  return { seed, possible: seen.has(159), ok: !!b.data.lastMeal, n, collisions };
}
export function chainTrial(enabled: boolean) {
  const w = circuit();
  wind(w);
  if (!enabled) act(w, { op: "toggle", id: "light", on: false });
  return Array.from({ length: 7 }, () => {
    tick(w);
    return [
      sky(w).wind,
      attr(one(w, "mill")!, "rotorSpeed"),
      attr(one(w, "mill")!, "power"),
      Number(attr(one(w, "lamp")!, "lit")),
    ].join("");
  });
}

// Derive the table and export from the same simulation as the live controls.
export function compare() {
  return [
    { name: "林间觅食", build: meadow, order: "" },
    { name: "危险与避让", build: chase, order: "" },
    { name: "吹风 3 步", build: circuit, order: "once" },
    { name: "持续吹风", build: circuit, order: "hold" },
    { name: "持续吹风，禁用保鲜", build: circuit, order: "off" },
    { name: "碰撞点灯", build: arena, order: "" },
  ].map(({ name, build, order }) => {
    const w = build();
    if (order) wind(w, order !== "once");
    if (order === "off") act(w, { op: "toggle", id: "chill", on: false });
    const frames = Array.from({ length: 30 }, (_, i) => {
      tick(w);
      const fish = one(w, "fish"),
        lamp = one(w, "lamp"),
        mill = one(w, "mill");
      return {
        step: i + 1,
        wind: sky(w).wind,
        power: mill && attr(mill, "power"),
        lit: lamp && attr(lamp, "lit"),
        chilled: fish && !!attr(fish, "chilled"),
        fresh: fish && fish.data.fresh,
        animals: ids(w)
          .filter((e) => e.role === "walker")
          .map((e) => ({ name: e.name, position: where(e), goal: e.mind?.intent, why: e.mind?.why })),
        contacts: w.contacts?.length || 0,
      };
    });
    const events = w.history
      .filter((t) => t.source !== "player")
      .map((t) => ({
        step: t.time - 539,
        title: t.title,
        why: t.why,
        number: t.no,
        parents: t.parents,
      }));
    return { name, frames, events };
  });
}
