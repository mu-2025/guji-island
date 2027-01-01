import {
  previewConsequences,
  previewGoal,
  windowMinutes,
  type Consequences,
  type Outlook,
} from "../engine/relation-forecast";
import type { IslandGoal } from "../engine/island-goals";
import type { Ready } from "../engine/relations";
import type { Library, World } from "../engine/types";

export type Comparison = Consequences & {
  background?: (signal: AbortSignal) => Promise<Outlook>;
};

export function projectRelation(
  world: World,
  library: Library,
  plan: Ready,
  currentGoal?: () => IslandGoal | undefined,
): Comparison {
  const review = previewConsequences(world, library, plan, currentGoal);
  // For small worlds the incremental path avoids starting another worker.
  // Never include a player law, archive or custom mesh source in the job.
  if (!review.first || world.entities.length < 32 || world.laws.length) return review;
  function background(signal: AbortSignal) {
    return new Promise<Outlook>((resolve, reject) => {
      signal.throwIfAborted();
      review.verify(world);
      const worker = new Worker(new URL("./relation.worker.ts", import.meta.url), { type: "module" });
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
      worker.onmessage = ({ data }) => {
        cleanup();
        try {
          review.verify(world);
          if (!data?.later || JSON.stringify(review.first) !== JSON.stringify(data.first))
            throw Error("预演条件已改变。");
          const due = review.due;
          if (due !== undefined && due > world.minute + 1 && due <= world.minute + windowMinutes) {
            const checkpoint = due === world.minute + windowMinutes ? data.later : data.later.atGoal;
            if (checkpoint?.until !== due || !checkpoint.goals?.length)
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
          plan,
          goal: previewGoal(currentGoal?.()),
        });
      } catch {
        stop();
      }
    });
  }
  return { ...review, background };
}
