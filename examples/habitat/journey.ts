// Isolated habitat exercise. Uses the reference planner as a reader, never
// imports speculative stock into the world, and advances exactly one game minute.
import { portEvent } from "../../src/engine/living/experience";
import { plan, snapshot } from "./planning.mjs";
import type {
  ActionReceipt,
  ActionView,
  Catalog,
  Demand,
  Instance,
  Nomination,
  Offer,
  Status,
} from "../../src/contracts/ports";
import {
  held,
  identity,
  inspectPorts,
  goal,
  isCurrent,
  nominate,
  usePort,
} from "../../src/engine/living/ports";
import { terrain, index, reach } from "../../src/engine/living/perception";
import { settleResident } from "../../src/engine/living/settlement";
import { consider, type Plan } from "../../src/engine/living/brain";
import { distance, one, num, trace, visible, type World, type Entity } from "../../src/engine/types";
import { native } from "../../src/engine/library";
import { advance } from "../../src/engine/rules";
import { grid } from "./scenes";

export type Request = { actor: Instance; demand: Demand };
export type Selection = (view: ActionView, demand: Demand, first: string) => Nomination | undefined;

function estimate(w: World, e: Entity, view: ActionView, desired: ReturnType<typeof goal>) {
  // Remove only this walker's occupancy from hypothetical future routes.
  const travelMap = terrain({ ...w, entities: w.entities.filter((q) => q !== e) }, native, grid);
  const distances = new Map<number, ReturnType<typeof reach>>();
  const travel = (from: number, to: number, first?: boolean) => {
    if (!distances.has(from)) distances.set(from, reach(travelMap, from));
    const route = distances.get(from)!;
    const steps = route.steps[to];
    const pace = Math.min(grid.unit, num(e, "speed"));
    if (steps < 0 || pace <= 0) return Infinity;
    if (first) {
      const next = route.path(to)[0] ?? to;
      const firstLeg = distance(e, travelMap.nodes[next]);
      return Math.ceil((firstLeg + Math.max(0, steps - 1) * grid.unit) / pace);
    }
    return Math.ceil((steps * grid.unit) / pace);
  };
  const model = snapshot(view.at, view.stock, view.actions, view.capacities);
  return plan(model, desired, travel);
}

export function inspectJourney(w: World, catalog: Catalog, request: Request, choose?: Selection) {
  const actor = one(w, request.actor.id);
  if (
    !actor ||
    !visible(actor) ||
    identity(actor).binding !== request.actor.binding ||
    actor.role !== "walker" ||
    index(grid, actor) < 0
  )
    throw Error("行动者已失效。");
  const map = terrain(w, native, grid);
  const { view, rejected, exceeded } = inspectPorts(w, actor, catalog, map);
  const desired = goal(view, catalog, request.demand);
  const reference = estimate(w, actor, view, desired);
  const base = consider(w, native, actor, grid);
  let selected: Offer | undefined;
  let idle: Status = "unavailable";
  let fallback = false;
  if (held(w, actor) || num(actor, "speed") <= 0) idle = "held";
  else if (base.intent === "flee") idle = "fleeing";
  else if (exceeded) idle = "budget";
  else if (reference.status !== "ready") idle = reference.status;
  else if (!reference.steps.length) idle = "satisfied";
  else {
    selected = view.actions.find((a) => a.id === reference.steps[0]);
    if (choose) {
      try {
        const proposal = choose(
          structuredClone(view),
          structuredClone(request.demand),
          reference.steps[0],
        );
        const suggestion =
          proposal && isCurrent(w, actor, proposal)
            ? view.actions.find((a) => a.id === proposal.action && !a.unavailable)
            : undefined;
        if (suggestion) selected = suggestion;
        else fallback = true;
      } catch {
        fallback = true;
      }
    }
  }
  const path = selected ? reach(map, view.at).path(selected.site) : [];
  return { view, reference, rejected, selected, fallback, base, path, idle };
}

function walk(
  w: World,
  actor: Entity,
  base: Plan,
  path: number[],
  occupied: Set<number>,
  flee: boolean,
) {
  const current = index(grid, actor);
  occupied.delete(current);
  const intent: Plan = flee
    ? base
    : {
        intent: "moving",
        path,
        choices: [],
        why: "沿当前可达路径前进。",
        mind: { ...base.mind, intent: "moving", target: undefined, why: "沿当前可达路径前进。" },
      };
  const result = settleResident(w, actor, intent, grid, occupied, new Set());
  occupied.add(index(grid, actor));
  return result === "held" || result === "moving" || result === "blocked" ? result : "interrupted";
}

function commit(
  w: World,
  catalog: Catalog,
  stage: ReturnType<typeof inspectJourney>,
  occupied: Set<number>,
): ActionReceipt {
  const { view, selected, base, path, idle } = stage;
  const actor = one(w, view.actor.id)!;
  const receipt: ActionReceipt = {
    version: 1,
    minute: w.minute,
    actor: view.actor,
    action: selected?.id ?? "",
    status: idle,
    changes: [],
  };
  if (!selected) {
    if (idle === "fleeing") {
      const step = walk(w, actor, base, base.path, occupied, true);
      if (step !== "moving") receipt.status = step;
    }
    return receipt;
  }
  const proposal = nominate(view, selected.id);
  const target = one(w, selected.target.id);
  if (!target || !visible(target) || identity(target).binding !== selected.target.binding)
    return { ...receipt, status: "missing" };
  receipt.target = selected.target;
  const rule = catalog.recipes.find((a) => a.id === selected.id.split("/")[0])!;
  if (distance(actor, target) > rule.range) {
    // A slow walker can have entered the final cell without reaching its centre.
    if (!path.length && distance(actor, target) > 0) path.push(selected.site);
    const status = walk(w, actor, base, path, occupied, false);
    return { ...receipt, status };
  }
  const result = usePort(w, actor, catalog, native, grid, proposal);
  if (result.status === "shortage") {
    result.event = trace(w, {
      ...(result.shortageOwners?.includes(target.id)
        ? {
            portEvent: portEvent(w.minute, result.actor, selected.target, result.action, "shortage"),
          }
        : {}),
      title: actor.name + " 到达时库存不足",
      en: "Stock was insufficient on arrival.",
      why: "临近执行时再次核对库存，没有扣减或到账。",
      actors: [actor.id, target.id],
      parents: [],
      source: "system",
      basis: "observed",
      facts: [result.action, result.status],
    }).no;
  }
  return result;
}

export function journeyMinute(w: World, catalog: Catalog, requests: Request[], choose?: Selection) {
  if (
    w.mode !== "blank" ||
    w.traits.life ||
    w.laws.length ||
    w.programs?.length ||
    !requests.length ||
    requests.length > 8 ||
    new Set(requests.map((r) => r.actor.id)).size !== requests.length
  )
    throw Error("只在独立合成场景中每位居民每分钟提案一次。");
  const minute = w.minute;
  const order = [...requests].sort((a, b) => (a.actor.id < b.actor.id ? -1 : 1));
  const first = minute % order.length;
  const stages = order
    .slice(first)
    .concat(order.slice(0, first))
    .map((r) => inspectJourney(w, catalog, r, choose));
  const occupied = new Set(
    w.entities.filter((e) => visible(e) && e.role === "walker").map((e) => index(grid, e)),
  );
  const results = stages.map((stage) => {
    const receipt = commit(w, catalog, stage, occupied);
    return {
      receipt,
      reference: stage.reference,
      alternatives: stage.view.actions,
      fallback: stage.fallback,
      rejected: stage.rejected,
    };
  });
  advance(w, native, [], undefined, grid);
  return { minute, results };
}
