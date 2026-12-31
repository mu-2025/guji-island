import type { ActionReceipt, ActionView, Mission, Offer, Status } from "../../contracts/ports";
import type { ResidentOptions, Receipt } from "../../contracts/resident";
import { distance, num, one, type World, type Entity, type Library } from "../types";
import { goal, held, identity, inspectPorts, isCurrent, nominate, settlePort } from "./ports";
import { index, reach, type MapView } from "./perception";
import { plan, snapshot } from "./planning.mjs";
import { settleResident } from "./settlement";
import type { Plan } from "./brain";
import { intentName, explainPort } from "./mission-labels";
import { noteEffort, experiences } from "./experience";
import { reconsider } from "./reconsider";

function estimate(e: Entity, view: ActionView, map: MapView, mission: Mission, successful?: string) {
  const desired = goal(view, mission.catalog, mission.demand);
  if (view.stock[desired.key] < desired.minimum) {
    // A valid but empty shop cannot make a rejected meal reachable. Only
    // rule out an input when no observed action could ever provide it.
    const produced = new Set(view.actions.flatMap((a) => Object.keys(a.give)));
    const possible = view.actions.some(
      (a) =>
        a.give[desired.key] &&
        [a.spend, a.require].every((items) =>
          Object.entries(items).every(([key, n]) => view.stock[key] >= n || produced.has(key)),
        ),
    );
    if (!possible) return { status: "unavailable" as const, expanded: 0 };
  }
  const { h } = map;
  // A resident vacates its start when estimating a later journey.
  const walkable = { ...map, walls: map.walls.slice() };
  walkable.walls[view.at] = 0;
  const cache = new Map<number, ReturnType<typeof reach>>();
  const pace = Math.min(h.unit, num(e, "speed"));
  const travel = (from: number, to: number, first?: boolean) => {
    if (!cache.has(from)) cache.set(from, reach(walkable, from));
    const route = cache.get(from)!,
      steps = route.steps[to];
    if (steps < 0 || pace <= 0) return Infinity;
    if (!first) return steps * Math.ceil(h.unit / pace);
    if (!steps) return 0;
    const next = route.path(to)[0];
    return (
      Math.ceil(distance(e, map.nodes[next]) / pace - 1e-9) + (steps - 1) * Math.ceil(h.unit / pace)
    );
  };
  const { prefer } = mission;
  const actions = view.actions.map((a) => ({
    ...a,
    ...(a.approach && pace > 0 ? { initialTravel: Math.ceil(a.approach / pace) } : {}),
    ...((prefer ? a.target.id === prefer.id && a.target.binding === prefer.binding : a.id === successful)
      ? { favor: true }
      : {}),
  }));
  const model = snapshot(view.at, view.stock, actions, view.capacities);
  return plan(model, desired, travel);
}

export function forecast(w: World, e: Entity, map: MapView, choose?: ResidentOptions["nominate"]) {
  const mission = e.port!.profile.mission!;
  const { view, rejected, exceeded } = inspectPorts(w, e, mission.catalog, map);
  const recent = experiences(w, view.actor).filter((m) => view.actions.some((a) => a.id === m.action));
  const success = recent.find(
    (m) => m.outcome === "completed" && recent.find((x) => x.action === m.action) === m,
  );
  let reference = exceeded
    ? { status: "budget" as const, expanded: 0 }
    : estimate(e, view, map, mission, success?.action);
  let selected: Offer | undefined;
  let reason: (typeof recent)[number] | undefined;
  let fallback = false;
  let idle: Status = "unavailable";
  if (reference.status !== "ready") idle = reference.status;
  else if (!reference.steps.length) idle = "satisfied";
  else {
    let first = reference.steps[0];
    const original = reference;
    // Only replace an exchange for the goal itself. The alternative must
    // be able to cover the remaining demand on its own, within the cap.
    const alt = reconsider(view, mission.demand, first, recent);
    const candidate = alt && view.actions.find((a) => a.id === alt.proposal.action);
    const observed = alt && recent.find((m) => m.event === alt.event);
    if (candidate && observed) {
      const alternative = estimate(e, { ...view, actions: [candidate] }, map, mission);
      const tolerance = observed.expires - observed.minute - 1;
      if (
        alternative.status === "ready" &&
        alternative.steps[0] === candidate.id &&
        alternative.cost <= reference.cost + tolerance
      ) {
        reason = observed;
        first = candidate.id;
        reference = alternative;
      }
    }
    selected = view.actions.find((a) => a.id === first);
    if (choose)
      try {
        const suggestion = choose(
          structuredClone(view),
          structuredClone(mission.demand),
          first,
          structuredClone(recent),
        );
        const valid =
          suggestion && isCurrent(w, e, suggestion)
            ? view.actions.find((a) => a.id === suggestion.action && !a.unavailable)
            : undefined;
        if (valid) {
          if (valid.id !== first) {
            reason = undefined;
            reference = original;
          }
          selected = valid;
        } else fallback = true;
      } catch {
        fallback = true;
      }
  }
  const path = selected ? reach(map, view.at).path(selected.site) : [];
  return { view, reference, rejected, selected, idle, path, fallback, reason };
}

export function prepareStep(
  w: World,
  e: Entity,
  map: MapView,
  base: Plan,
  assisted: Set<string>,
  options?: ResidentOptions,
): "held" | "fleeing" | "unreachable" | ReturnType<typeof forecast> | undefined {
  if (!e.port?.profile.mission) return;
  if (assisted.has(e.id) || held(w, e) || num(e, "speed") <= 0) return "held";
  if (base.intent === "flee") return "fleeing";
  if (index(map.h, e) < 0) return "unreachable";
  return forecast(w, e, map, options?.nominate);
}
type Stage = NonNullable<ReturnType<typeof prepareStep>>;
export function commitStep(
  w: World,
  lib: Library,
  e: Entity,
  base: Plan,
  stage: Stage,
  map: MapView,
  occupied: Set<number>,
  assisted: Set<string>,
  options?: ResidentOptions,
): Pick<Receipt, "intent" | "target" | "result"> {
  const mission = e.port!.profile.mission!;
  const current = typeof stage === "string" ? undefined : stage;
  const offer = current?.selected;
  const destination = offer && one(w, offer.target.id);
  let receipt: ActionReceipt = {
    version: 1,
    minute: w.minute,
    actor: identity(e),
    action: offer?.id ?? "",
    status: typeof stage === "string" ? stage : stage.idle,
    changes: [],
    ...(offer ? { target: { ...offer.target } } : {}),
  };
  const declaration = offer && mission.catalog.recipes.find((r) => r.id === offer.id.split("/")[0]);
  if (!offer || !destination || !current || !declaration) {
    const result = settleResident(
      w,
      e,
      base,
      map.h,
      occupied,
      stage === "held" ? new Set(assisted).add(e.id) : assisted,
    );
    noteEffort(w, e, receipt);
    options?.actions?.push(receipt);
    return { intent: base.intent, target: base.goal?.id, result };
  }
  const name = intentName(declaration.id);
  const moving = distance(e, destination) > declaration.range;
  const path = moving ? (current.path.length ? current.path : [offer.site]) : [];
  const why = (moving ? "前往" : "正在") + destination.name + " · " + name;
  const p: Plan = {
    intent: moving ? "moving" : "exchange",
    path,
    why,
    choices: [],
    mind: { ...base.mind, intent: moving ? "moving" : "exchange", why, target: destination.id },
  };
  const result = settleResident(w, e, p, map.h, occupied, assisted);
  e.focus = destination.id;
  if (moving) receipt.status = result === "blocked" ? "blocked" : result === "held" ? "held" : "moving";
  else if (result === "held") receipt.status = "held";
  else receipt = settlePort(w, e, mission.catalog, lib, map.h, nominate(current.view, offer.id));

  noteEffort(w, e, receipt);
  e.mind!.why = (
    (current.reason ? "上次落空，换一处试试。" : "") +
    destination.name +
    " · " +
    name +
    " · " +
    explainPort(receipt.status)
  ).slice(0, 240);
  options?.actions?.push(receipt);
  const status =
    receipt.status === "completed"
      ? "exchanged"
      : receipt.status === "working"
        ? "working"
        : receipt.status === "blocked"
          ? "blocked"
          : receipt.status === "moving"
            ? "moving"
            : receipt.status === "held"
              ? "held"
              : "unavailable";
  return { intent: p.intent, target: destination.id, result: status };
}
