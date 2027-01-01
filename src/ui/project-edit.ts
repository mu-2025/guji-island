import type { DriveSetup } from "../contracts/mechanics";
import { previewGoal, windowMinutes, type CurrentGoal, type GoalReport } from "../engine/edit-forecast";
import type { IslandGoal } from "../engine/island-goals";
import { previewLift } from "../engine/lift-edit";
import { previewConsequences, type Consequences, type Outlook } from "../engine/relation-forecast";
import type { Ready } from "../engine/relations";
import type { Entity, Library, World } from "../engine/types";

export type ProjectionTask<T> = {
  later?: Generator<void, T>;
  background?: (signal: AbortSignal) => Promise<T>;
};
export type Comparison = Consequences & ProjectionTask<Outlook>;
export type LiftView = ReturnType<typeof previewLift> & ProjectionTask<GoalReport>;
type Input = { plan: Ready } | { lift: { id: string; setup: DriveSetup } };
export type Job = Input & { world: World; library: Library; goal?: IslandGoal };

export function projectRelation(
  world: World,
  library: Library,
  plan: Ready,
  currentGoal?: CurrentGoal,
): Comparison {
  const review = previewConsequences(world, library, plan, currentGoal);
  if (!review.first) return review;
  const background = workerTask<Outlook>(
    world,
    library,
    currentGoal,
    { plan },
    review.first,
    () => review.verify(world),
    (result) => (review.due === result.until ? result : result.atGoal),
  );
  return { ...review, background };
}

export function projectLift(
  world: World,
  library: Library,
  e: Entity,
  setup: DriveSetup,
  currentGoal: CurrentGoal,
): LiftView {
  const draft = structuredClone(setup);
  const review = previewLift(world, library, e, draft, currentGoal);
  if (!review.later) return review;
  const background = workerTask<GoalReport>(
    world,
    library,
    currentGoal,
    { lift: { id: e.id, setup: draft } },
    [review.notes, review.impacts],
    () => review.verify(world),
    (result) => result,
  );
  return { ...review, background };
}

// For a small island, the incremental path avoids creating another worker.
// Only send a validated local edit and the data needed to simulate it.
function workerTask<T>(
  world: World,
  library: Library,
  currentGoal: CurrentGoal | undefined,
  input: Input,
  first: unknown,
  verify: () => void,
  checkpoint: (result: T) => { from: number; until: number; goals?: GoalReport["goals"] } | undefined,
) {
  if (world.entities.length < 32 || world.laws.length) return;
  return function background(signal: AbortSignal) {
    return new Promise<T>((resolve, reject) => {
      signal.throwIfAborted();
      verify();
      const goal = previewGoal(currentGoal?.());
      const worker = new Worker(new URL("./preview.worker.ts", import.meta.url), { type: "module" });
      const timer = window.setTimeout(stop, 5000);
      function cleanup() {
        clearTimeout(timer);
        signal.removeEventListener("abort", stop);
        worker.terminate();
      }
      function stop() {
        cleanup();
        reject(Error("推演已停止。"));
      }
      signal.addEventListener("abort", stop, { once: true });
      worker.onmessageerror = stop;
      worker.onerror = (event) => {
        event.preventDefault();
        stop();
      };
      worker.onmessage = ({ data }: MessageEvent<{ first: unknown; later?: T }>) => {
        cleanup();
        try {
          verify();
          if (!data?.later || JSON.stringify(first) !== JSON.stringify(data.first))
            throw Error("预演条件已改变。");
          if (goal && goal.due > world.minute + 1 && goal.due <= world.minute + windowMinutes) {
            const at = checkpoint(data.later);
            if (
              at?.from !== world.minute ||
              at.until !== goal.due ||
              at.goals?.length !== goal.criteria.length
            )
              throw Error("无法核对目标时刻。");
          }
          resolve(data.later);
        } catch (e) {
          reject(e);
        }
      };
      try {
        const stripped = Object.fromEntries(
          Object.entries(library).map(([k, s]) => [
            k,
            { ...s, source: s.source ? "custom" : undefined },
          ]),
        );
        worker.postMessage({
          world: { ...world, archive: [], operations: [] },
          library: stripped,
          ...input,
          goal,
        } satisfies Job);
      } catch {
        stop();
      }
    });
  };
}
