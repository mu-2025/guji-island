import { previewLift } from "../engine/lift-edit";
import { previewConsequences } from "../engine/relation-forecast";
import { one } from "../engine/types";
import type { Job } from "./project-edit";

// One fixed request per worker. No script runtime, persistent storage or network.
self.onmessage = ({ data }: MessageEvent<Job>) => {
  try {
    const { world, library, goal } = data;
    if (world.laws.length) throw Error();
    const review =
      "plan" in data
        ? previewConsequences(world, library, data.plan, () => goal)
        : previewLift(world, library, one(world, data.lift.id)!, data.lift.setup, () => goal);
    if (!review.later) throw Error();
    let step = review.later.next();
    while (!step.done) step = review.later.next();
    self.postMessage({
      first: "notes" in review ? [review.notes, review.impacts] : review.first,
      later: step.value,
    });
  } catch {
    self.postMessage({ error: true });
  }
};
