import type { Ability, CropRecipe, Plot } from "../../contracts/ports";
import { key } from "../properties";
import { distance, isNight, one, size, sky, trace, visible, type Entity, type World } from "../types";
import { resourceName } from "./equipment";

export const policyName = { gather: "全留给居民", seed: "留一颗播种", carry: "吃完带籽" };
export const maxPlots = 8;
const logSize = 16;
const whole = (n: unknown, min: number, max: number) =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= min && n <= max;
const keys = (v: object, list: string[]) =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).every((k) => list.includes(k));
const ref = (w: World, s: string) => key(s) && /^b[1-9]\d*$/.test(s) && +s.slice(1) <= w.seq;
export const fieldProfile = (): Ability => ({
  version: 1,
  group: "orchard",
  provides: ["feed"],
  when: "always",
  harvest: { key: "fruit", unit: "piece", capacity: 99 },
  stock: [],
});
export const cropRecipe = (input: CropRecipe["input"]): CropRecipe => ({
  version: 1,
  input,
  cost: 1,
  yield: 2,
  minutes: 240,
  when: "day",
  policy: "gather",
});

export type Tree = Entity & { port: NonNullable<Entity["port"]> & { plot: Plot } };
export const plots = (w: World) => w.entities.filter((e): e is Tree => !!e.port?.plot);
const byId = (a: Entity, b: Entity) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const supplySlot = (e: Entity) => {
  const p = e.port?.profile;
  return p && !p.wire && !p.mission && (p.provides.includes("transfer") || p.provides.includes("pump"));
};
export function inputs(w: World) {
  return w.entities
    .filter(supplySlot)
    .flatMap((e) =>
      e.port!.profile.stock.map(({ key, unit }) => ({ id: e.id, binding: e.port!.binding, key, unit })),
    );
}
export function sourceOf(w: World, input: CropRecipe["input"]) {
  const e = one(w, input.id);
  if (!e || e.port?.binding !== input.binding || !supplySlot(e)) return;
  const stock = e.port.profile.stock.find((s) => s.key === input.key && s.unit === input.unit);
  return stock && { e, stock, when: e.port.profile.when };
}
export function validateCrop(w: World, r: CropRecipe, editing = true) {
  if (
    !keys(r, ["version", "input", "cost", "yield", "minutes", "when", "policy"]) ||
    r.version !== 1 ||
    !keys(r.input, ["id", "binding", "key", "unit"]) ||
    !key(r.input.id) ||
    !ref(w, r.input.binding) ||
    ![r.input.key, r.input.unit].every((k) => key(k) && k.length <= 32) ||
    !whole(r.cost, 1, 4) ||
    !whole(r.yield, 1, 4) ||
    !whole(r.minutes, 30, 720) ||
    !["always", "day", "night"].includes(r.when) ||
    typeof r.policy !== "string" ||
    !Object.hasOwn(policyName, r.policy)
  )
    throw Error("用量和产量应为 1 至 4，生长间隔为 30 至 720 分钟，均为整数。");
  if (!editing) return; // A removed supplier stays unbound after restoring the world.
  const s = sourceOf(w, r.input);
  if (!s || s.stock.capacity < r.cost) throw Error("请重新选择容量足够、单位匹配的供给者。");
  if (s.when !== "always" && r.when !== "always" && s.when !== r.when)
    throw Error("供给和生长时段没有交集。");
}
export function checkField(w: World, e: Entity) {
  if (
    e.role !== "plant" ||
    !whole(e.data.fruit ?? 0, 0, 99) ||
    !whole(e.data.seeds ?? 0, 0, 200) ||
    !Number.isFinite(e.data.growth) ||
    Object.keys({ ...e.data, fruit: 0, seeds: 0 }).length > 56
  )
    throw Error("请选果实和种子为整数，且属性有空间的植物。");
  if (plots(w).length >= maxPlots) throw Error("一座岛最多照料 8 块种植地。");
  if (
    ["fruit", "growth", "seeds"].some(
      (k) => e.fx[k] !== undefined || w.programs?.some((p) => p.on && p.spec.to === e.id + "." + k),
    )
  )
    throw Error("请先停用改写这株植物果实、种子或生长的法则。");
}
export function validatePlot(w: World, e: Entity) {
  const { plot: p, profile: a } = e.port!;
  if (p === undefined) return;
  if (
    !keys(p, ["recipe", "ticks", "last", "blocked", "log"]) ||
    !keys(a, ["version", "when", "group", "provides", "stock", "harvest"]) ||
    !a.harvest ||
    a.group !== "orchard" ||
    a.when !== "always" ||
    a.stock.length ||
    a.provides.length !== 1 ||
    a.provides[0] !== "feed" ||
    e.role !== "plant" ||
    ["fruit", "seeds", "growth"].some((k) => e.fx[k] !== undefined) ||
    !whole(+e.data.fruit, 0, 99) ||
    !whole(+e.data.seeds, 0, 200) ||
    !whole(p.ticks, 0, 4320) ||
    (p.last !== undefined && !whole(p.last, 0, w.minute - 1)) ||
    (p.blocked !== undefined && !["missing", "empty", "full"].includes(p.blocked)) ||
    !Array.isArray(p.log) ||
    p.log.length > logSize
  )
    throw Error("种植地的能力、进度或库存无效。");
  validateCrop(w, p.recipe, false);
  if (p.ticks > p.recipe.minutes * 2 * (stageOf(e) === "root" ? 3 : 1))
    throw Error("种植进度超过本轮需要的时间。");
  let no = w.serial + 1,
    time = w.minute - 1;
  for (const row of p.log) {
    if (
      !keys(row, ["no", "time", "title", "why"]) ||
      !whole(row.time, 0, time) ||
      !whole(row.no, 1, no - 1) ||
      typeof row.title !== "string" ||
      row.title.length > 240 ||
      typeof row.why !== "string" ||
      row.why.length > 480
    )
      throw Error("种植记录与世界时间不符。");
    no = row.no;
    time = row.time;
  }
}

// Managed fruit cannot be conjured by a temporary visual overlay.
export const fieldKey = (e: Entity | undefined, k: string) =>
  !!e?.port?.plot && ["fruit", "seeds", "growth"].includes(k);
export const stageOf = (e: Entity): keyof typeof stageName =>
  +e.data.growth >= 0.6
    ? "bearing"
    : +e.data.seeds > 0
      ? "sprouting"
      : +e.data.growth >= 0.2
        ? "root"
        : "bare";
export const stageName = { bearing: "结果期", sprouting: "育苗中", root: "老根恢复", bare: "等种子" };
export function orchardStats(w: World) {
  const sites = plots(w).filter(visible);
  const residents = w.entities.filter((e) => e.role === "walker" || e.role === "companion");
  return {
    time: w.minute,
    fruit: sites.reduce((n, e) => n + +e.data.fruit, 0),
    seeds: sites.reduce((n, e) => n + +e.data.seeds, 0),
    bearing: sites.filter((e) => stageOf(e) === "bearing").length,
    hunger: Math.ceil(Math.max(0, ...residents.map((e) => +e.data.hunger))),
  };
}
export type Morning = ReturnType<typeof orchardStats>;
export function validateMornings(w: World) {
  if (w.mornings === undefined) return;
  if (!Array.isArray(w.mornings) || w.mornings.length > 7) throw Error("清晨记录过多。");
  let before = w.minute + 1;
  for (const m of w.mornings) {
    if (
      !keys(m, ["time", "fruit", "seeds", "bearing", "hunger"]) ||
      !whole(m.time, 0, before - 1) ||
      m.time % 1440 !== 480 ||
      !whole(m.fruit, 0, maxPlots * 99) ||
      !whole(m.seeds, 0, maxPlots * 200) ||
      !whole(m.bearing, 0, maxPlots) ||
      !whole(m.hunger, 0, 100)
    )
      throw Error("清晨记录的日期或数值无效。");
    before = m.time;
  }
}
export function morning(w: World) {
  if (w.minute % 1440 === 480 && w.entities.some((e) => e.port?.plot))
    w.mornings = [orchardStats(w), ...(w.mornings ?? [])].slice(0, 7);
}
export const shadeRadius = (e: Entity) => 1.8 * size(e);
export const shadedBy = (w: World, e: Entity) =>
  w.entities.find(
    (q) =>
      q !== e &&
      q.port?.plot &&
      visible(q) &&
      stageOf(q) === "bearing" &&
      distance(e, q) <= shadeRadius(q),
  );
const open = (w: World, phase: CropRecipe["when"]) =>
  phase === "always" || (phase === "night") === isNight(w.minute);
export function fieldView(w: World, e: Tree) {
  const p = e.port.plot,
    r = p.recipe,
    stage = stageOf(e),
    source = sourceOf(w, r.input);
  const required = r.minutes * 2 * (stage === "root" ? 3 : 1);
  const shade = !isNight(w.minute) ? shadedBy(w, e) : undefined;
  const climate = sky(w);
  const paused = !w.traits.garden
    ? "请在法则里开启「生长与结果」"
    : !visible(e)
      ? "显示这株植物后恢复"
      : stage === "bare"
        ? "等附近的树播种"
        : !open(w, r.when)
          ? r.when === "day"
            ? "等天亮"
            : "等入夜"
          : climate.temperature <= 2 || climate.temperature >= 40
            ? "气温需高于 2°C 且低于 40°C"
            : undefined;
  const blocked: Plot["blocked"] =
    !source || !visible(source.e)
      ? "missing"
      : source.stock.amount < r.cost
        ? "empty"
        : stage === "bearing" && +e.data.fruit + r.yield > 4
          ? "full"
          : undefined;
  return { stage, source, required, shade, paused, blocked, closed: !!source && !open(w, source.when) };
}
export const recovery = {
  missing: "请显示供给者或重选原料",
  empty: "等补货、补满库存或换原料",
  full: "等居民采收，树上最多结 4 颗",
};
function record(w: World, tree: Tree, title: string, why: string, others: Entity[] = []) {
  const event = trace(w, {
    title,
    why,
    cropEvent: true,
    source: "nature",
    basis: "observed",
    parents: [],
    actors: [...new Set([tree.id, ...others.map((e) => e.id)])],
    en: "The orchard changed.",
  });
  const log = tree.port.plot.log;
  log.unshift({ no: event.no, time: event.time, title, why });
  if (log.length > logSize) log.pop();
}

// Dormant sites are planted first. One seed is an actual transfer, never a
// queued promise. The actor's position selects the site after a real meal.
function sow(w: World, tree: Tree, carrier?: Entity) {
  const from = carrier ?? tree;
  const sites = plots(w).filter(
    (q) =>
      visible(q) &&
      !+q.data.seeds &&
      stageOf(q) !== "bearing" &&
      distance(from, q) <= (carrier ? 2 : 4.5),
  );
  const site = sites.sort(
    (a, b) =>
      Number(stageOf(b) === "bare") - Number(stageOf(a) === "bare") ||
      distance(from, a) - distance(from, b) ||
      byId(a, b),
  )[0];
  if (!site) return;
  if (!carrier) tree.data.fruit = +tree.data.fruit - 1;
  site.data.seeds = 1;
  site.port.plot.ticks = 0;
  delete site.port.plot.blocked;
  record(
    w,
    site,
    site.name + " · 落下一粒种子",
    (carrier
      ? carrier.name + " 吃完" + tree.name + "的果实，带来果核"
      : tree.name + " 留出 1 颗果实，余 " + tree.data.fruit + " 颗") +
      "。种子 0 → 1，下一个生长周期可发芽。",
    carrier ? [carrier, tree] : [tree],
  );
}
export function afterMeal(w: World, actor: Entity, target: Entity) {
  if (!target.port?.plot) return;
  const tree = target as Tree;
  record(
    w,
    tree,
    actor.name + " 吃了" + target.name + "的果实",
    "树上还剩 " + target.data.fruit + " 颗，饥饿降到 " + Math.ceil(+actor.data.hunger) + "。",
    [actor],
  );
  if (w.traits.garden && tree.port.plot.recipe.policy === "carry") sow(w, tree, actor);
}

// One pass per advance. Sample light and growth before writes, recheck the
// shared supplier on each commit, then disperse seeds after all harvests.
export function cultivate(w: World) {
  if (!w.traits.garden) return;
  const rows = plots(w).map((e) => ({ e, ...fieldView(w, e) }));
  rows.sort((a, b) => (a.e.port.plot.last ?? -1) - (b.e.port.plot.last ?? -1) || byId(a.e, b.e));
  const disperse: Tree[] = [];
  for (const { e, required, stage, source, shade, paused, closed } of rows) {
    const p = e.port.plot,
      r = p.recipe;
    if (paused || p.last === w.minute) continue;
    p.ticks = Math.min(required, p.ticks + (shade ? 1 : 2));
    if (p.ticks < required || closed) continue;
    const blocked = fieldView(w, e).blocked;
    if (blocked || !source) {
      if (blocked && p.blocked !== blocked) {
        p.blocked = blocked;
        record(
          w,
          e,
          e.name + " · " + { missing: "供给中断", empty: "原料不够", full: "等采收" }[blocked],
          recovery[blocked] + "，本次没有扣料。",
        );
      }
      if (blocked === "full" && r.policy === "seed" && +e.data.fruit >= 1) disperse.push(e);
      continue;
    }
    const { stock, e: provider } = source;
    stock.amount -= r.cost;
    p.last = w.minute;
    p.ticks = 0;
    delete p.blocked;
    const cost =
      provider.name +
      " · " +
      resourceName(stock.key) +
      " " +
      (stock.amount + r.cost) +
      " → " +
      stock.amount +
      "。";
    if (stage === "bearing") {
      e.data.fruit = +e.data.fruit + r.yield;
      e.data.growth = +e.data.growth >= 0.95 ? 0.8 : +e.data.growth >= 0.75 ? 0.6 : 0.25;
      record(
        w,
        e,
        e.name + " · 结出 " + r.yield + " 颗",
        cost +
          "果实 " +
          (+e.data.fruit - r.yield) +
          " → " +
          e.data.fruit +
          "。" +
          (e.data.growth === 0.25 ? "进入休养期，有种子能更快恢复。" : ""),
        [provider],
      );
      if (r.policy === "seed") disperse.push(e);
    } else {
      const seeded = stage === "sprouting";
      if (seeded) e.data.seeds = +e.data.seeds - 1;
      e.data.growth = 1;
      record(
        w,
        e,
        e.name + " · " + (seeded ? "种子长成新树" : "老根重新长成"),
        cost + (seeded ? "用掉 1 粒种子。" : "无种子，花了三倍时间。") + "下轮可以结果。",
        [provider],
      );
    }
  }
  for (const e of disperse) sow(w, e);
}
