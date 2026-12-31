import type { Candidate, Need, ResidentOptions, ResidentPolicy } from "../../contracts/resident";
import {
  attr,
  cap,
  distance,
  isNight,
  num,
  sky,
  visible,
  type Entity,
  type Library,
  type Point,
  type World,
} from "../types";
import { appetite } from "./semantics";
import {
  index,
  island,
  observe,
  reach,
  terrain,
  type Clue,
  type MapView,
  type Mind,
} from "./perception";
import { settleResident } from "./settlement";
import { prepareStep, commitStep } from "./decisions";

// Preserve the public entry points used by saved-world validation and the habitat demo.
export { index, island, point, radius, type Habitat, type Mind } from "./perception";

export type Choice = Clue & { steps: number; score: number; reject: string; path: number[] };
export type Plan = {
  intent: string;
  why: string;
  goal?: Choice;
  path: number[];
  choices: Choice[];
  mind: Mind;
};

// The engine owns eligibility and routes. A policy can only nominate a current candidate.
function chooseGoal(
  choices: Choice[],
  actor: string,
  minute: number,
  policy?: ResidentPolicy,
): Choice | undefined {
  const best = choices.find((c) => !c.reject);
  if (!policy || !best) return best;
  const candidates: Candidate[] = [];
  for (const c of choices) {
    if (c.reject || c.need === "flee") continue;
    candidates.push({ target: c.id, need: c.need, steps: c.steps, score: c.score, observedAt: c.at });
  }
  try {
    const result = policy({ version: 1, actor, minute, candidates });
    if (result?.version === 1 && result.actor === actor && result.minute === minute) {
      const { target, need } = result;
      return choices.find((c) => !c.reject && c.id === target && c.need === need) ?? best;
    }
  } catch {
    // A broken extension cannot interrupt the world clock.
  }
  return best;
}

function plan(w: World, e: Entity, v: MapView, policy?: ResidentPolicy): Plan {
  const { h, nodes } = v;
  const start = index(h, e);
  const { mind, sight } = observe(w, e, v);
  const { known, visited } = mind;
  const choices: Choice[] = [];
  const finish = (intent: string, why: string, path: number[] = [], goal?: Choice): Plan => {
    mind.intent = intent;
    mind.target = goal?.id;
    mind.why = why;
    return { intent, why, path, goal, choices, mind };
  };
  if (start < 0) return finish("idle", "已离开可导航地面");
  const hunger = num(e, "hunger"),
    thirst = num(e, "thirst"),
    energy = num(e, "energy", 100);
  const air = sky(w),
    cold = air.temperature < num(e, "comfort", 6);
  const rain = air.weather === "rain" || air.weather === "storm";
  const threshold = cap(num(e, "appetite", 52), 1, 100);
  const demands: Record<Need, number> = {
    eat: hunger >= threshold ? hunger : 0,
    drink: thirst >= 45 ? thirst : 0,
    rest: energy < 24 ? 105 - energy : isNight(w.minute) && !attr(e, "nocturnal") ? 55 : 0,
    shelter: rain ? 82 : 0,
    warm: cold ? 76 : 0,
    greet: num(e, "loneliness") >= 50 ? num(e, "loneliness") : 0,
    flee: num(e, "fear", 50),
  };
  const evaluate = appetite(e);
  const routes = reach(v, start);
  const threats = known.filter((q) => q.need === "flee" && q.via !== "记忆");
  const danger = (p: Point) =>
    threats.reduce(
      (sum, q) =>
        sum +
        ((q.gain * demands.flee) / 100) * Math.max(0, 1 - distance(q, p) / Math.max(h.unit * 2, sight)),
      0,
    );
  const pace = cap(num(e, "speed", 0.05), 0.001, h.unit);
  for (const q of known) {
    const need = demands[q.need];
    if (q.need === "flee" || (!need && q.need !== "eat")) continue;
    let end = index(h, q);
    if (q.reach > 0 || q.need === "greet") {
      end = routes.queue.find((j) => distance(nodes[j], q) <= q.reach + h.unit * 1.1) ?? -1;
    }
    const steps = end < 0 ? -1 : routes.steps[end],
      path = routes.path(end);
    const eta = Math.max(1, Math.ceil((steps * h.unit) / pace));
    const fresh = q.fresh - (w.minute - q.at + eta) * q.loss;
    const { allowed, preference } = evaluate(q.labels ?? [q.kind]);
    const reject =
      q.need === "eat" && !allowed
        ? "不合食谱"
        : q.fresh <= 0
          ? "已变质"
          : steps < 0
            ? "不可达"
            : fresh <= 0
              ? "来不及"
              : need === 0
                ? "还不饿"
                : "";

    const risk = path.reduce((r, j) => Math.max(r, danger(nodes[j])), 0);
    const score = Math.round(
      need +
        0.42 * (q.need === "eat" ? preference : 60) +
        0.46 * Math.min(q.gain, need) +
        0.24 * fresh -
        steps * (2 + need / 40) -
        (q.via === "记忆" ? 8 : 0) -
        risk,
    );
    choices.push({ ...q, reject, score, steps, path });
  }
  choices.sort(
    (a, b) =>
      Number(!!a.reject) - Number(!!b.reject) ||
      b.score - a.score ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const baseline = choices.find((q) => !q.reject);
  if (danger(e) > Math.max(14, (baseline?.score ?? 0) * 0.3)) {
    let dest = start,
      cost = danger(e);
    // On a small island the safest distant cell can be across the threat.
    // Check the actual next stride before interrupting a registered goal.
    if (e.port?.profile.mission) {
      for (const j of routes.queue) {
        if (routes.steps[j] > 1) break;
        if (j === start) continue;
        const q = nodes[j],
          fraction = Math.min(1, pace / distance(q, e));
        const value = danger({ x: e.x + (q.x - e.x) * fraction, z: e.z + (q.z - e.z) * fraction });
        if (value < cost) {
          dest = j;
          cost = value;
        }
      }
      return finish(
        "flee",
        dest === start ? "暂时没有更安全的落脚点" : "发现危险，先拉开距离",
        routes.path(dest),
      );
    }
    for (const j of routes.queue) {
      const value = danger(nodes[j]) + routes.steps[j] * 2;
      if (value < cost) {
        dest = j;
        cost = value;
      }
    }
    if (dest !== start) return finish("flee", "发现危险，先拉开距离", routes.path(dest));
  }
  const best = chooseGoal(choices, e.id, w.minute, policy);
  if (best)
    return finish(
      best.need,
      best.via + " · " + best.name + " · " + best.steps + " 格 · " + best.score + " 分",
      best.path,
      best,
    );
  if (demands.rest) return finish("rest", "精力不足或入夜，就地休息");
  if (!demands.eat && !demands.drink && !demands.greet && !rain && !cold && !num(e, "curiosity"))
    return finish("idle", "当前需求已满足");
  let dest = -1,
    cost = Infinity;
  for (const j of routes.queue) {
    if (j === start) continue;
    const v = (visited[j] ?? -1) * nodes.length + routes.steps[j];
    if (v < cost) {
      dest = j;
      cost = v;
    }
  }
  return dest < 0
    ? finish("idle", "四面被挡住了")
    : finish("explore", "没有合适的目标，探索未到过的地方", routes.path(dest));
}
export function consider(w: World, lib: Library, e: Entity, h = island, policy?: ResidentPolicy) {
  return plan(w, e, terrain(w, lib, h), policy);
}

export function live(
  w: World,
  lib: Library,
  assisted: Set<string>,
  h = island,
  options?: ResidentOptions,
) {
  const actors = w.entities
    .filter((e) => attr(e, "autonomy") === true && e.role === "walker" && visible(e))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!actors.length || !w.traits.life) return;
  const view = terrain(w, lib, h);
  // Plan from one frame. Resolve destination and portion claims once, rotating ties.
  const turn = w.minute % actors.length;
  const order = actors.slice(turn).concat(actors.slice(0, turn));
  const intents = order.map((e) => {
    const p = plan(w, e, view, options?.choose);
    return { e, p, stage: prepareStep(w, e, view, p, assisted, options) };
  });
  const occupied = new Set(actors.map((e) => index(h, e)));
  for (const { e, p, stage } of intents) {
    if (stage) {
      const step = commitStep(w, lib, e, p, stage, view, occupied, assisted, options);
      options?.receipts?.push({ version: 1, actor: e.id, minute: w.minute, ...step });
      continue;
    }
    const result = settleResident(w, e, p, h, occupied, assisted);
    options?.receipts?.push({
      version: 1,
      actor: e.id,
      minute: w.minute,
      intent: p.intent,
      target: p.goal?.id,
      result,
    });
  }
}
export function validateMind(m: Mind) {
  const number = (n: number) => Number.isFinite(n) && Math.abs(n) < 1e12;
  const short = (s: string) => typeof s === "string" && s.length <= 250;
  if (
    !m ||
    !Array.isArray(m.known) ||
    m.known.length > 64 ||
    !Array.isArray(m.visited) ||
    m.visited.length > 1369 ||
    !m.visited.every((v) => v == null || number(v)) ||
    !short(m.intent) ||
    !short(m.why) ||
    !m.known.every(
      (q) =>
        q &&
        [q.x, q.z, q.at, q.gain, q.fresh, q.loss, q.scent, q.reach].every(number) &&
        [q.id, q.name, q.kind, q.via].every(short) &&
        (q.labels === undefined ||
          (Array.isArray(q.labels) && q.labels.length <= 32 && q.labels.every(short))) &&
        ["eat", "drink", "rest", "warm", "greet", "shelter", "flee"].includes(q.need),
    )
  )
    throw Error("生物记忆无效");
}
