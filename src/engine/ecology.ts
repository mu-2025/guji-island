import { offers } from "./living/semantics";
import { inheritAbility } from "./living/abilities";
import { afterMeal, cultivate } from "./living/cultivation";
import { detachPower } from "./living/electricity";
import { recordDecay } from "./living/meter-events";
import { live, type Habitat } from "./living/brain";
import { moveGroups } from "./living/groups";
import { inland, make, spot } from "./library";
import { waypoint } from "./navigation";
import {
  type Entity,
  type Library,
  type Point,
  type Sky,
  type World,
  attr,
  cap,
  distance,
  isNight,
  MAX_OBJECTS,
  movable,
  num,
  one,
  rand,
  size,
  skies,
  sky,
  trace,
  visible,
} from "./types";

const pace = (e: Entity) => cap(num(e, "speed", e.role === "wing" ? 0.067 : 0.052), 0, 1);
function event(
  w: World,
  main: Entity,
  other: Entity | undefined,
  title: string,
  en: string,
  why: string,
) {
  const actors = other ? [main.id, other.id] : [main.id];
  return trace(w, {
    title,
    en,
    why,
    source: main.id === "guji" ? "guji" : "nature",
    actors,
  });
}
function target(e: Entity, q: Entity, action: string, w: World) {
  e.route = undefined;
  e.action = action;
  e.focus = q.id;
  e.dest = { x: q.x, z: q.z };
  e.until = w.minute + 180;
}
function wait(e: Entity, action: string, until: number) {
  e.dest = undefined;
  e.route = undefined;
  e.focus = undefined;
  e.action = action;
  e.until = until;
}
function closest(e: Entity, list: Entity[], condition: (q: Entity) => boolean) {
  let d = Infinity,
    pick: Entity | undefined;
  for (const other of list) {
    if (e === other || !visible(other) || !condition(other)) continue;
    const n = distance(e, other);
    if (n < d) {
      d = n;
      pick = other;
    }
  }
  return pick;
}
export function stride(e: Entity, p: Point, v: number, margin = 0) {
  if (!movable(e)) return false;
  const dx = p.x - e.x,
    dz = p.z - e.z,
    d = Math.hypot(dx, dz);
  const remaining = d - margin;
  if (remaining <= 0) return true;
  const step = Math.min(remaining, cap(v, 0, 2));
  if (step === 0) return false;
  // Never leave a sub-millimetre gap on the last step. Rules can have a
  // smaller arrival tolerance than the one used for coarse path finding.
  if (step === d) {
    e.x = p.x;
    e.z = p.z;
  } else {
    e.x += dx * (step / d);
    e.z += dz * (step / d);
  }
  if (d > 0.001 && !e.data.lockYaw) {
    e.facing = Math.atan2(dx, dz);
    e.oriented = true;
  }
  return step >= remaining;
}
function roam(w: World, e: Entity, lib: Library) {
  e.route = undefined;
  e.action = "wander";
  e.focus = undefined;
  e.until = w.minute + 146;
  const reach = e.role === "wing" ? 3.5 : 2.5;
  for (let i = 0; i < 12; i++) {
    const a = rand(w) * Math.PI * 2,
      d = 0.6 + rand(w) * reach,
      x = e.x + Math.cos(a) * d,
      z = e.z + Math.sin(a) * d;
    if (
      inland(w, x, z, 0.31) &&
      !w.entities.some(
        (q) => q !== e && distance(q, { x, z }) < lib[q.kind].radius * size(q) * 0.74 + 0.32,
      )
    ) {
      e.dest = { x, z };
      return;
    }
  }
  wait(e, "idle", w.minute + 28);
}
function pollinate(w: World, e: Entity, flower: Entity, lib: Library) {
  if (flower.port?.plot) return;
  const wild = String(e.data.lastFlower || "");
  if (wild === flower.id || num(flower, "nectar") < 0.12) return;
  const has = num(e, "pollen") > 0 && wild;
  e.data.pollen = 1;
  e.data.lastFlower = flower.id;
  flower.data.nectar = cap(num(flower, "nectar") - 0.32, 0, 1);
  if (has) {
    const old = num(flower, "seeds");
    flower.data.seeds = old + 1;
    const from = one(w, wild);
    if (old === 0 || rand(w) < 0.18) {
      event(
        w,
        e,
        flower,
        e.name + " 为 " + flower.name + " 授粉",
        e.name +
          " carried pollen " +
          (from ? "from " + from.name + " " : "") +
          "to " +
          flower.name +
          ".",
        (from ? "从 " + from.name + " 带来的花粉" : "采集的花粉") + " 落在另一株植物上。它有机会结籽。",
      );
    }
    const plants = w.entities.filter((q) => q.role === "plant");
    const capacity = Math.min(30, 20 + 4 * w.entities.filter((q) => q.kind === "isle").length);
    const pressure = plants.length / capacity;
    const probability = 0.24 * cap((1 - pressure) * 2.8, 0, 1);
    if (
      old >= 1 &&
      rand(w) < probability &&
      w.entities.length < Math.min(MAX_OBJECTS, 48) &&
      (!lib[flower.visual ?? flower.kind].source ||
        w.entities.filter((q) => lib[q.visual ?? q.kind].source).length < 12)
    ) {
      const pos = spot(w, lib, 0.3, flower);
      if (
        distance(pos, flower) > 3 ||
        w.entities.some((q) => distance(q, pos) < 0.32 + lib[q.kind].radius * size(q) * 0.6)
      )
        return;
      const type = lib[flower.visual ?? flower.kind];
      const parentColor = String(flower.data.color || "#8ab558");
      let shade = parentColor;
      const cross = from?.kind === flower.kind && from.data.color && from.data.color !== parentColor;
      if (cross && from) {
        shade =
          "#" +
          [1, 3, 5]
            .map((k) => {
              const a = parseInt(parentColor.slice(k, k + 2), 16),
                b = parseInt(String(from.data.color).slice(k, k + 2), 16);
              return Math.round(a * 0.63 + b * 0.37)
                .toString(16)
                .padStart(2, "0");
            })
            .join("");
      }
      const seed = make(w, type, pos.x, pos.z, {
        data: {
          growth: 0.12,
          fruit: 0,
          nectar: 0,
          size: cap(size(flower) * (0.82 + 0.26 * rand(w)), 0.48, 1.35),
          color: shade,
          generation: num(flower, "generation") + 1,
        },
      });
      if (cross && from) seed.data.parent = from.name;
      seed.origin = flower.id;
      inheritAbility(w, flower, seed);
      flower.data.seeds = 0;
      trace(w, {
        title: seed.name + " 萌芽了",
        why:
          e.name +
          " 给 " +
          flower.name +
          " 授过几次粉，附近恰好有空地，一粒种子发了芽。" +
          (cross ? "它还继承了 " + from?.name + " 的部分颜色。" : ""),
        en: "A seed from " + flower.name + " sprouted nearby!",
        source: "nature",
        actors: [seed.id, flower.id, e.id],
      });
    }
  }
}
function visit(w: World, e: Entity, q: Entity, lib: Library) {
  const t = w.minute;
  if (e.action === "eat" && num(q, "fruit") >= 1) {
    const before = Math.round(num(e, "hunger"));
    q.data.fruit = Math.floor(num(q, "fruit")) - 1;
    e.data.hunger = Math.max(0, before - 49);
    e.data.joy = cap(num(e, "joy", 55) + 9, 0, 100);
    e.data.lastMeal = q.name;
    afterMeal(w, e, q);
    event(
      w,
      e,
      q,
      e.name + " 在 " + q.name + " 找到食物",
      e.id === "guji"
        ? "I found a snack at " + q.name + "!"
        : e.name + " took some fruit from " + q.name + ".",
      "饥饿值达到 " + before + "。" + q.name + " 还有成熟果实，吃完后剩 " + q.data.fruit + " 个。",
    );
    wait(e, "rest", t + 18);
  } else if (e.action === "home") {
    wait(e, isNight(t) ? "sleep" : "rest", t + 100);
  } else if (e.action === "shelter") {
    event(
      w,
      e,
      q,
      e.name + " 到 " + q.name + " 躲雨",
      e.name + " took shelter at " + q.name + ".",
      "正在下雨，附近有可避雨的住所。",
    );
    wait(e, "shelter", t + 210);
  } else if (e.action === "feed" || e.action === "carry") {
    pollinate(w, e, q, lib);
    wait(e, "hover", t + 18 + Math.floor(24 * rand(w)));
  } else if (e.action === "greet") {
    const friend = q.name;
    e.data.friend = friend;
    e.data.joy = cap(num(e, "joy", 62) + 6, 0, 100);
    event(
      w,
      e,
      q,
      "咕叽去看了 " + friend,
      "I went to see " + friend + ".",
      "吃饱、精力充足时，咕叽会去探访身边的伙伴或新事物。",
    );
    wait(e, "wave", t + 15);
  } else wait(e, "idle", t + 12);
}
function navigate(w: World, e: Entity, p: Point, q: Entity | undefined, lib: Library, margin: number) {
  const flying = e.role === "wing" || num(e, "y") > 0.4 || !inland(w, e.x, e.z);
  const v = pace(e);
  if (!v) return false;
  if (flying || distance(e, p) <= margin + v) return stride(e, p, v, margin);
  const next = waypoint(w, e, lib, q, p, margin);
  if (!next) {
    if (distance(e, p) <= margin + 0.27) return true;
    roam(w, e, lib);
    return false;
  }
  if (next === p) return stride(e, p, v, margin);
  if (stride(e, next, v)) {
    e.route?.shift();
    if (!e.route?.length && distance(e, p) < margin + 0.13) return true;
  }
  return false;
}
function resident(w: World, e: Entity, lib: Library, assisted: boolean) {
  const t = w.minute,
    night = isNight(t),
    air = sky(w),
    rain = air.weather === "rain" || air.weather === "storm";
  const wing = e.role === "wing";
  if (!wing) {
    const before = num(e, "hunger");
    e.data.hunger = cap(+e.data.hunger + 0.089, 0, 100);
    if (before < 82 && num(e, "hunger") >= 82 && !w.entities.some((a) => num(a, "fruit") >= 1))
      event(
        w,
        e,
        undefined,
        e.name + " 没找到吃的",
        e.id === "guji"
          ? "I'm hungry. There's no ripe fruit left."
          : e.name + " is hungry. There is no ripe fruit left.",
        "饥饿值达到 82，但岛上没有成熟果实。",
      );
    e.data.energy = cap(
      +e.data.energy + (e.action === "sleep" || e.action === "rest" ? 0.36 : -0.053),
      0,
      100,
    );
    if (e.id === "guji" && t % 35 === 0)
      e.data.joy = cap(num(e, "joy") + (num(e, "hunger") < 65 ? 1 : -2), 0, 100);
  }
  if (!movable(e) || assisted || attr(e, "still") || !visible(e) || !pace(e)) return;
  if ((e.action === "shelter" && !rain) || (e.action === "sleep" && !night && num(e, "energy") > 33)) {
    wait(e, "idle", t);
  }
  if (e.until <= t || (!e.dest && rain && e.action !== "shelter" && !wing && t % 23 === 0)) {
    const list = w.entities;
    e.dest = undefined;
    e.focus = undefined;
    const home = closest(
      e,
      list,
      (q) => q.role === "shelter" || (!!q.data.provides && offers(q, "shelter")),
    );
    const hungry = num(e, "hunger") >= 52;
    const fruit = hungry ? closest(e, list, (q) => num(q, "fruit") >= 1) : undefined;
    const flower = wing
      ? closest(
          e,
          list,
          (q) =>
            q.role === "plant" &&
            !q.port?.plot &&
            q.id !== e.data.lastFlower &&
            num(q, "nectar") > 0.13 &&
            num(q, "growth", 1) > 0.45,
        )
      : undefined;
    if (wing) {
      if ((night || rain) && !attr(e, "nocturnal")) wait(e, "sleep", t + 40);
      else if (flower && rand(w) < 0.84) target(e, flower, num(e, "pollen") ? "carry" : "feed", w);
      else roam(w, e, lib);
    } else if (home && rain && num(e, "hunger") < 78) {
      if (editDistance(e, home, lib) < 0.6) wait(e, "shelter", t + 100);
      else target(e, home, "shelter", w);
    } else if (hungry && fruit) target(e, fruit, "eat", w);
    else if ((night && !attr(e, "nocturnal")) || num(e, "energy") < 20) {
      if (home && editDistance(e, home, lib) > 0.55) target(e, home, "home", w);
      else wait(e, night ? "sleep" : "rest", t + 140);
    } else if (e.id === "guji" && rand(w) < 0.54) {
      const fresh = list.filter(
        (q) =>
          q !== e &&
          visible(q) &&
          q.name !== e.data.friend &&
          (q.role === "walker" || (q.born > t - 360 && q.born > w.intro)),
      );
      const pal = fresh[Math.floor(rand(w) * fresh.length)];
      if (pal) target(e, pal, "greet", w);
      else roam(w, e, lib);
    } else roam(w, e, lib);
  }
  if (e.dest) {
    const q = one(w, e.focus);
    if (q) e.dest = { x: q.x, z: q.z };
    const margin = q
      ? wing
        ? 0.28
        : lib[q.kind].radius * size(q) * (q.role === "plant" ? 0.53 : 0.84) + 0.37
      : 0;
    if (navigate(w, e, e.dest, q, lib, margin)) {
      if (q) visit(w, e, q, lib);
      else wait(e, "idle", t + 10 + Math.floor(rand(w) * 39));
    }
  }
}
function editDistance(e: Entity, q: Entity, lib: Library) {
  return distance(e, q) - lib[q.kind].radius * size(q) * 0.84;
}
function plant(w: World, e: Entity) {
  const t = w.minute,
    air = sky(w);
  if (t % 6) return;
  const age = t - e.born;
  const lonely = num(e, "seeds") < 1;
  const wet = air.weather === "rain" || air.weather === "storm";
  const rate =
    (isNight(t) ? 0.07 : 1) * (wet ? 1.8 : 1) * cap(1 - Math.abs(air.temperature - 22) / 25, 0, 1);
  if (w.traits.balance !== false && t % 60 === 0) {
    // Wild descendants compete locally. Player-created specimens can always recover.
    const rivals = w.entities.filter(
      (q) => q !== e && q.role === "plant" && distance(e, q) < 1.41 && num(q, "growth") > 0.48,
    ).length;
    const warmth = air.temperature > 2 && air.temperature < 40;
    const stress = 1.3 * rivals + (warmth ? 0 : 3) + (e.origin && age > 2 * 1440 ? 2.4 : 0);
    const recovery = (wet ? 3 : 1.85) + (lonely ? 0 : 0.68);
    const before = num(e, "vigor", 100);
    const vigor = cap(before + recovery - stress, e.origin ? 0 : 16, 100);
    e.data.vigor = Math.round(vigor * 10) / 10;
    if (before > 29 && vigor <= 29) {
      event(
        w,
        e,
        undefined,
        e.name + " 开始休眠",
        e.name + " is resting. It needs space and warmth.",
        "附近有 " + rivals + " 株竞争植物，气温 " + air.temperature + "°C，生机降到 30 以下。",
      );
    }
    if (before < 30 && vigor >= 30)
      event(w, e, undefined, e.name + " 恢复生长", e.name + " is growing again!", "生机恢复到了 30。");
    if (e.origin && vigor <= 0) {
      const near = closest(e, w.entities, (q) => q.role === "plant");
      if (near && distance(near, e) < 2.1) near.data.vigor = cap(num(near, "vigor", 100) + 18, 0, 100);
      event(
        w,
        e,
        near && distance(near, e) < 2.1 ? near : undefined,
        e.name + " 化为春泥",
        e.name + " returned to the soil.",
        "这株自然萌发的后代耗尽了生机。周围的植物可以利用它留下的养分。",
      );
      if (w.circuit) detachPower(w, w.circuit, e.id);
      w.entities = w.entities.filter((q) => q !== e);
      return;
    }
    if (num(e, "fruit") && age > 900 && rand(w) < 0.046) e.data.fruit = Math.max(0, num(e, "fruit") - 1);
  }
  if (num(e, "vigor", 100) < 30 && w.traits.balance !== false) {
    e.data.growth = Math.max(0.34, +e.data.growth - 0.008);
    e.data.nectar = 0;
    e.action = "dormant";
    return;
  } else if (e.action === "dormant") e.action = "bloom";
  e.data.growth = cap(+e.data.growth + 0.019 * rate, 0, 1);
  e.data.nectar = cap(+e.data.nectar + 0.012 * rate, 0, 1);
  const seeds = num(e, "seeds");
  if (num(e, "growth") >= 0.96 && num(e, "fruit") < 4) {
    const ripe = num(e, "ripe") + rate * (1 + Math.min(4, seeds) * 0.45);
    if (ripe >= (e.kind === "grove" ? 54 : 88)) {
      e.data.fruit = Math.floor(num(e, "fruit")) + 1;
      e.data.ripe = 0;
      if (num(e, "fruit") === 1 || e.id === one(w, "guji")?.focus) {
        event(
          w,
          e,
          undefined,
          e.name + " 结出了果实",
          "There is fresh fruit on " + e.name + ".",
          (wet ? "雨水" : "日光") +
            " 帮助它生长。" +
            (seeds ? "传粉让果实成熟得更快。" : "温度适合果实成熟。"),
        );
      }
    } else e.data.ripe = ripe;
  }
}
function atmosphere(w: World) {
  const t = w.minute;
  if (!w.traits.sky || w.env.weatherUntil > t) return;
  const before = sky(w).weather;
  const options: Sky[] = ["clear", "clear", "rain", "fog", "storm", "snow"];
  const next = before === "clear" ? options[1 + Math.floor(rand(w) * 5)] : "clear";
  w.env = {
    weather: next,
    weatherUntil: t + Math.round((next === "clear" ? 260 : 100) + 230 * rand(w)),
    wind: Math.round((next === "storm" ? 1.4 : 0.16 + rand(w) * 0.84) * 100) / 100,
    temperature: next === "snow" ? -3 : Math.round(14 + rand(w) * 14),
  };
  const hasLift = w.entities.some((e) => e.hoist);
  if (hasLift && w.evidence?.["sky.wind"] && w.evidence["sky.wind"] === w.envCause)
    delete w.evidence["sky.wind"];
  if (before !== sky(w).weather) {
    w.envCause = trace(w, {
      title: "天气转为" + skies[next],
      ...(w.circuit || hasLift ? { basis: "observed" as const } : {}),
      why: "风与天气法则推进，上一段天气结束了。",
      en: "The weather changed from " + before + " to " + next + ".",
      source: "nature",
      actors: [],
    }).no;
    if ((w.circuit || hasLift) && w.envFx.wind == null) (w.evidence ??= {})["sky.wind"] = w.envCause;
  }
}
export function ecology(
  w: World,
  lib: Library,
  assisted: Set<string>,
  habitat?: Habitat,
  residents?: import("../contracts/resident").ResidentOptions,
  observations?: import("./outcomes").Observations,
) {
  atmosphere(w);
  cultivate(w);
  for (const q of w.entities) {
    if (num(q, "servings") > 0 && num(q, "decay") > 0 && !attr(q, "chilled")) {
      const before = num(q, "fresh", 100);
      q.data.fresh = cap(before - num(q, "decay"), 0, 100);
      if (w.circuit?.loads.some((l) => l.target === q.id && l.field === "chilled"))
        recordDecay(w, q.id, before, q.data.fresh);
    }
  }
  for (const e of w.entities) {
    const target = attr(e, "follow");
    if (typeof target !== "string" || assisted.has(e.id) || !movable(e) || attr(e, "still")) continue;
    const other = one(w, target);
    if (other && other !== e && visible(other)) {
      const order = w.orders?.find((o) => o.actor === e.id && o.program && o.target === other.id);
      const { x, z } = e;
      navigate(w, e, other, other, lib, lib[other.kind].radius * size(other) + 0.38);
      if (order && (x !== e.x || z !== e.z) && w.programs?.some((p) => p.id === order.program && p.won))
        observations?.set(order, { moved: true });
      e.action = "follow";
      assisted.add(e.id);
    }
  }
  moveGroups(w, lib, assisted);
  live(w, lib, assisted, habitat, residents);
  for (const e of [...w.entities]) {
    const order =
      observations &&
      e.dest &&
      e.action === "moving" &&
      !assisted.has(e.id) &&
      w.orders?.find((o) => o.actor === e.id && o.move);
    const { x, z } = e;
    if (e.role === "walker" && attr(e, "autonomy") === true) {
      if (
        e.dest &&
        e.action === "moving" &&
        !assisted.has(e.id) &&
        navigate(w, e, e.dest, undefined, lib, 0)
      )
        wait(e, "idle", w.minute);
    } else {
      if (e.role === "plant" && w.traits.garden && !e.port?.plot) plant(w, e);
      if (
        ((e.role === "walker" || e.role === "companion") && w.traits.life) ||
        (e.role === "wing" && w.traits.travel)
      )
        resident(w, e, lib, assisted.has(e.id));
      else if (e.dest && e.action === "moving" && !assisted.has(e.id) && stride(e, e.dest, pace(e)))
        wait(e, "idle", w.minute + 30);
    }
    if (order && (x !== e.x || z !== e.z) && (e.action === "moving" || e.action === "idle"))
      observations?.set(order, { ...observations.get(order), moved: true });
  }
}
