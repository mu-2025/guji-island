import type { DriveSetup, Motor } from "../contracts/mechanics";
import type { ActionReceipt, Instance } from "../contracts/ports";
import {
  compareGoals,
  stepTrial,
  watchPreview,
  type CurrentGoal,
  type GoalReport,
  type Trial,
} from "./edit-forecast";
import { one, type World, type Change, type Entity, type Library } from "./types";
import { decimal } from "./living/transmission";
import { currentMotor, motionLabels, rigSetup } from "./living/hoist";
import { plots, stageOf } from "./living/cultivation";

export function liftChange(e: Entity, setup?: DriveSetup): Change {
  const h = e.hoist;
  if (!h && !setup) throw Error("还没有升降台。");
  if (!h) return { op: "hoist", id: e.id, hoist: { kind: "install", setup: setup! } };
  const ref = { binding: h.binding, revision: h.revision };
  return {
    op: "hoist",
    id: e.id,
    hoist: setup ? { kind: "adjust", ...ref, setup } : { kind: "remove", ...ref },
  };
}
export function driveCommand(e: Entity, change: Partial<DriveSetup>) {
  return liftChange(e, { ...rigSetup(e), ...change });
}
function step(trial: Trial, lib: Library) {
  const actions: ActionReceipt[] = [];
  stepTrial(trial, lib, { actions });
  return { w: trial.world, actions };
}

function labelOf(w: World, e: Entity) {
  return w.entities.some((q) => q.id !== e.id && q.name === e.name) ? e.name + " · " + e.id : e.name;
}
const battery = (e?: Entity) =>
  e?.port?.profile.stock.find((r) => r.key === "battery" && r.unit === "piece")?.amount;

// A battery can also feed crops and residents. Compare committed work
// in the two copies: their final balances can both be zero.
function sharing(
  w: World,
  refs: (Motor | undefined)[],
  before: ReturnType<typeof step>,
  after: ReturnType<typeof step>,
) {
  const cells = refs.filter((s): s is Motor => s?.kind === "battery");
  const changes: { id: string; name: string; before: string; after: string }[] = [];
  if (!cells.length) return changes;
  const shared = (r: Instance) => cells.some((s) => s.id === r.id && s.binding === r.binding);
  for (const tree of plots(w)) {
    const { input, yield: fruit } = tree.port.plot.recipe;
    if (input.key !== "battery" || input.unit !== "piece" || !shared(input)) continue;
    const was = one(before.w, tree.id)?.port?.plot?.last === w.minute;
    const now = one(after.w, tree.id)?.port?.plot?.last === w.minute;
    if (was === now) continue;
    const harvest = stageOf(tree) === "bearing";
    const yes = harvest ? "结出 " + fruit + " 颗" : "完成生长";
    const no = harvest ? "未结果" : "延后生长";
    changes.push({
      id: tree.id,
      name: labelOf(w, tree),
      before: was ? yes : no,
      after: now ? yes : no,
    });
  }
  function draws(actions: ActionReceipt[]) {
    const byActor = new Map<string, { source: Instance; amount: number }>();
    for (const a of actions) {
      const source = a.target;
      if (!source || a.status !== "completed") continue;
      const spent = a.changes.find(
        (c) => c.owner === source.id && c.key === "battery" && c.unit === "piece" && c.before > c.after,
      );
      if (spent) byActor.set(a.actor.id, { source, amount: spent.before - spent.after });
    }
    return byActor;
  }
  const left = draws(before.actions),
    right = draws(after.actions);
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const actor = one(w, id);
    const a = left.get(id),
      b = right.get(id);
    if (!actor || (!(a && shared(a.source)) && !(b && shared(b.source)))) continue;
    const switched = a && b && (a.source.id !== b.source.id || a.source.binding !== b.source.binding);
    if (!switched && a?.amount === b?.amount) continue;
    const use = (draw: typeof a) => {
      if (!draw) return "未取电";
      const at = one(w, draw.source.id);
      return (switched && at ? labelOf(w, at) + " · " : "") + "取电 " + draw.amount + " 份";
    };
    changes.push({ id, name: labelOf(w, actor), before: use(a), after: use(b) });
  }
  return changes;
}

function forecast(
  w: World,
  lib: Library,
  e: Entity,
  setup: DriveSetup,
  operation: Change,
  watch: ReturnType<typeof watchPreview>,
) {
  const label = e.name + " · " + (e.hoist ? "改变传动" : "安装升降台");
  const { a, b } = watch.pair(lib, label, operation);
  const baseline = step(a, lib);
  const trial = step(b, lib);
  const before = a.world,
    after = b.world;
  const current = one(after, e.id)?.hoist?.last;
  if (!current) throw Error("无法核对升降结果。");
  const source = one(w, setup.source.id);
  const notes = [
    (source ? labelOf(w, source) : "原动力端") +
      (setup.source.kind === "wheel" ? "（风轮）" : "（电池）") +
      " · " +
      setup.gear +
      " 倍 · " +
      setup.mass +
      " kg",
    motionLabels[current.result] +
      " · " +
      decimal(current.from) +
      " → " +
      decimal(current.to) +
      " m，耗能 " +
      decimal(current.used) +
      " J。",
  ];
  for (const other of before.entities) {
    if (other.id === e.id || !other.hoist?.last) continue;
    const r = one(after, other.id)?.hoist?.last;
    if (r && Math.abs(r.to - other.hoist.last.to) > 1e-8)
      notes.push(
        other.name +
          " 下一分钟高度由 " +
          decimal(other.hoist.last.to) +
          " 变为 " +
          decimal(r.to) +
          " m。",
      );
  }
  if (setup.source.kind === "battery" && setup.direction === "raise" && current.used > 0)
    notes.push("共用此电池的升降台合计扣 1 份电量。");
  const refs = [e.hoist?.control.source, setup.source];
  const seen = new Set<string>();
  for (const ref of refs) {
    if (ref?.kind !== "battery" || seen.has(ref.id)) continue;
    const provider = currentMotor(w, ref);
    const left = battery(currentMotor(after, ref));
    if (!provider || left === undefined) continue;
    seen.add(ref.id);
    notes.push(labelOf(w, provider) + " · 全岛结算 " + battery(provider) + " → " + left + " 份。");
  }
  if (w.laws.some((l) => l.on)) notes.push("预演未计入自定义脚本。");
  const impacts = sharing(w, refs, baseline, trial);
  return { first: { notes, label, impacts }, a, b };
}
export function previewLift(
  w: World,
  lib: Library,
  e: Entity,
  setup: DriveSetup,
  currentGoal?: CurrentGoal,
) {
  const draft = structuredClone(setup);
  const operation = liftChange(e, draft);
  const watch = watchPreview(w, currentGoal, "重新预演");
  const { first, a, b } = forecast(w, lib, e, draft, operation, watch);
  const evidence = JSON.stringify(first);
  const from = w.minute;
  const verify = (world: World) => {
    watch.verify(world);
    if (one(world, e.id) !== e) throw Error("升降台已改变，请重新预演。");
  };
  // Reuse the already settled first minute. Stop at the exact deadline,
  // even if it falls before the usual half-hour forecast window.
  function* extend(until: number): Generator<void, GoalReport> {
    while (a.world.minute < until) {
      stepTrial(a, lib);
      stepTrial(b, lib);
      yield;
    }
    verify(w);
    const goals = compareGoals(a, b);
    if (!goals) throw Error("无法核对目标时刻。");
    return { from, until, goals };
  }
  return {
    ...first,
    from,
    due: watch.due,
    verify,
    goals: compareGoals(a, b),
    later: a.goal && a.goal.due > from + 1 ? extend(a.goal.due) : undefined,
    confirm(world: World) {
      verify(world);
      if (JSON.stringify(forecast(w, lib, e, draft, operation, watch).first) !== evidence)
        throw Error("世界已经变化，请重新预演。");
      return structuredClone(operation);
    },
  };
}
