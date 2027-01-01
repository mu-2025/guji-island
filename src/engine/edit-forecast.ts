import type { PowerBill } from "../contracts/electricity";
import type { ActionReceipt } from "../contracts/ports";
import {
  afterGoalEdit,
  afterGoalMinute,
  expectation,
  goalRows,
  readValue,
  shortfall,
  tracking,
  type IslandGoal,
} from "./island-goals";
import { advance, editSnapshot } from "./rules";
import { clock, dayNo, type Library, type World, type Change } from "./types";

export type Difference = { label: string; before: string; after: string };
export type GoalDifference = Difference & {
  requirement: string;
  beforeMet: boolean;
  afterMet: boolean;
  gap?: string;
};

export type GoalReport = { from: number; until: number; goals: GoalDifference[] };
export type Trial = { world: World; goal?: IslandGoal };
export type CurrentGoal = () => IslandGoal | undefined;
export const windowMinutes = 30;
export function futureClock(now: number, at: number) {
  return (dayNo(at) === dayNo(now) ? "" : "次日 ") + clock(at);
}

// A local projection only needs the current observation. Never carry a
// snapshot key, an earlier attempt or recorded evidence into a worker.
export function previewGoal(goal?: IslandGoal): IslandGoal | undefined {
  if (!goal || !tracking(goal)) return;
  const { start, due, criteria, lost, homeSince } = goal;
  return { version: 1, origin: "preview", start, due, criteria, lost, homeSince };
}

export function compareGoals(a: Trial, b: Trial): GoalDifference[] | undefined {
  if (!a.goal?.result || !b.goal?.result || b.world.minute !== b.goal.due) return;
  const original = goalRows(a.world, a.goal);
  const start = b.goal.start;
  return goalRows(b.world, b.goal).map(({ item, value, met }, i) => ({
    label: item.label,
    requirement: expectation(item),
    before: readValue(item, original[i].value, start),
    after: readValue(item, value, start),
    beforeMet: original[i].met,
    afterMet: met,
    gap: shortfall(item, value),
  }));
}

// Only data needed to simulate the next minutes. A clock or a rule ID alone
// does not identify a binding, battery balance or paused world snapshot.
function observed(w: World) {
  const { archive, operations, ...state } = w;
  return JSON.stringify(state);
}

export function watchPreview(w: World, currentGoal?: CurrentGoal, retry = "重新预览") {
  const initial = observed(w);
  const minute = w.minute;
  const goal = previewGoal(currentGoal?.());
  const initialGoal = JSON.stringify(goal);
  const due = w.laws.some((l) => l.on) ? undefined : goal?.due;
  const within =
    due !== undefined && due > w.minute && due <= w.minute + windowMinutes ? goal : undefined;
  const copy = (): Trial => ({ world: structuredClone(w), goal: structuredClone(within) });
  return {
    due,
    verify(current: World) {
      if (w !== current || current.minute !== minute || observed(current) !== initial)
        throw Error("世界或设备已改变，请" + retry + "。");
      if (initialGoal !== JSON.stringify(previewGoal(currentGoal?.())))
        throw Error("本岛目标已改变，请" + retry + "。");
    },
    // Both sides start at the same minute. Only the proposed side gets
    // the edit, including the normal attachment and goal updates.
    pair(lib: Library, label: string, operation: Change) {
      const a = copy(),
        b = copy();
      const ops = [structuredClone(operation)];
      editSnapshot(
        b.world,
        lib,
        { ops, origin: "control", cn: label, en: "", species: [], laws: [] },
        label,
      );
      afterGoalEdit(b.goal, b.world, w.minute, ops);
      return { a, b };
    },
  };
}

export function stepTrial(
  t: Trial,
  lib: Library,
  receipts: { bills?: PowerBill[]; actions?: ActionReceipt[] } = {},
) {
  const { actions, bills } = receipts;
  advance(t.world, lib, [], undefined, undefined, actions ? { actions } : undefined, bills);
  afterGoalMinute(t.goal, t.world);
}
