import type {
  Ability,
  Amount,
  Demand,
  Instance,
  Mission,
  Recipe,
  Resource,
} from "../../contracts/ports";
import { key } from "../properties";
import { exact, validKey, validateCatalog } from "./ports";

const validRef = (r: Instance) => exact(r, ["id", "binding"]) && validKey(r.binding) && key(r.id);

export function validateMission(p: Ability, m: Mission) {
  if (
    !exact(m, ["catalog", "demand", "nutrition", "prefer", "consumeEvery"]) ||
    p.provides.length ||
    p.wire ||
    p.renew ||
    p.descendants ||
    p.when !== "always" ||
    !exact(m.demand, ["key", "unit", "minimum"]) ||
    (m.prefer !== undefined && !validRef(m.prefer))
  )
    throw Error("需求绑定或时段无效。");
  validateCatalog(m.catalog);
  const d = m.demand;
  const slots = m.catalog.resources;
  const goal = slots.find((s) => s.key === d.key);
  if (
    !goal ||
    goal.unit !== d.unit ||
    !Number.isSafeInteger(d.minimum) ||
    d.minimum < 1 ||
    d.minimum > goal.capacity
  )
    throw Error("需求目标与资源单位或容量不匹配。");
  const eating = m.nutrition !== undefined;
  if (
    m.consumeEvery !== undefined &&
    (eating || !Number.isSafeInteger(m.consumeEvery) || m.consumeEvery < 1 || m.consumeEvery > 1440)
  )
    throw Error("消耗间隔应在 1 至 1440 分钟之间。");
  if (
    eating &&
    (!Number.isSafeInteger(m.nutrition) ||
      m.nutrition! < 1 ||
      m.nutrition! > 100 ||
      goal.capacity !== 1 ||
      p.stock.some((s) => s.key === d.key))
  )
    throw Error("进食效果必须直接对应饥饿，不能另存一份。");
  const has = (k: string) =>
    p.stock.some(
      (r) =>
        r.key === k && slots.some((s) => s.key === k && s.unit === r.unit && r.capacity === s.capacity),
    );
  if (!eating && !has(d.key)) throw Error("使用者缺少储备位置。");
  let possible = false;
  for (const a of m.catalog.recipes) {
    for (const it of [...(a.require ?? []), ...a.spend, ...a.give]) {
      if (it.owner !== "actor") continue;
      if (it.key === d.key && a.give.includes(it)) possible = true;
      if (eating && it.key === d.key && a.give.includes(it)) continue;
      if (!has(it.key)) throw Error("使用者缺少对应库存，或库存单位不符。");
    }
  }
  if (!possible) throw Error("没有能满足这项需求的行动。");
}
const slot = (key: string, unit = "piece", capacity = 1): Resource => ({ key, unit, capacity });
const amount = (owner: Amount["owner"], s: Resource, n = 1): Amount => ({
  owner,
  key: s.key,
  unit: s.unit,
  amount: n,
});
const provider = (s: Resource) => amount("provider", s);
const actor = (s: Resource) => amount("actor", s);

function objective(
  stock: Ability["stock"],
  demand: Demand,
  resources: Resource[],
  recipes: Recipe[],
  nutrition?: number,
): Ability {
  return {
    version: 1,
    when: "always",
    group: "residents",
    provides: [],
    stock,
    mission: {
      catalog: { version: 1, resources, recipes },
      demand,
      ...(nutrition ? { nutrition } : {}),
    },
  };
}

export function collect(
  resource: string,
  unit: string,
  minimum: number,
  range: number,
  duration: number,
  target?: Instance,
  prefer?: Instance,
  consumeEvery?: number,
): Ability {
  const token = slot(resource, unit, 100);
  const result = objective(
    [{ ...token, amount: 0 }],
    { key: resource, unit, minimum },
    [token],
    [
      {
        id: "collect",
        target: target ?? { group: "stations" },
        capability: "transfer",
        when: "always",
        range,
        duration,
        spend: [provider(token)],
        give: [actor(token)],
      },
    ],
  );
  if (prefer) result.mission!.prefer = prefer;
  if (consumeEvery !== undefined) result.mission!.consumeEvery = consumeEvery;
  return result;
}
const tool = slot("tool"),
  bucket = slot("bucket"),
  wellWater = slot("wellWater", "bucket", 100),
  water = slot("water", "bucket"),
  wet = slot("wet"),
  fruit = slot("fruit", "piece", 99),
  snack = slot("snack", "piece", 100),
  meal = slot("meal", "serving");
function job(id: string, capability: string, spend: Amount, give: Amount, duration = 1): Recipe {
  return {
    id,
    capability,
    when: "always",
    target: { group: "orchard" },
    duration,
    range: 1.2,
    spend: [spend],
    give: [give],
  };
}
export function forage(): Ability {
  return objective(
    [
      { ...bucket, amount: 0 },
      { ...water, amount: 0 },
    ],
    { key: "meal", unit: "serving", minimum: 1 },
    [tool, bucket, wellWater, water, wet, fruit, snack, meal],
    [
      job("fetch", "lend", provider(tool), actor(bucket)),
      { ...job("fill", "pump", provider(wellWater), actor(water)), require: [actor(bucket)] },
      job("water", "irrigate", actor(water), provider(wet)),
      job("wait", "ripen", provider(wet), provider(fruit), 3),
      job("eat", "feed", provider(fruit), actor(meal)),
      job("shortcut", "serve", provider(snack), actor(meal)),
    ],
    60,
  );
}
export type Facility = "rack" | "well" | "tree" | "snack";
export function facility(type: Facility, amount = 1, every = 0): Ability {
  const config = {
    rack: { provides: ["lend"], stock: [{ ...tool, amount }] },
    well: { provides: ["pump"], stock: [{ ...wellWater, amount }] },
    tree: { provides: ["irrigate", "ripen", "feed"], stock: [{ ...wet, amount: 0 }], harvest: fruit },
    snack: { provides: ["serve"], stock: [{ ...snack, amount }] },
  }[type];
  return {
    version: 1,
    group: "orchard",
    when: "always",
    ...config,
    ...(every && type !== "tree" ? { renew: { key: config.stock[0].key, every } } : {}),
  };
}
