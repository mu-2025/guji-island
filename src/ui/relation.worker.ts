import { previewConsequences } from "../engine/relation-forecast";
import type { Ready } from "../engine/relations";
import type { Library, World } from "../engine/types";

// One fixed request per worker. No script runtime, persistent storage or network.
self.onmessage = ({ data }: { data: { world: World; library: Library; plan: Ready } }) => {
  try {
    const { world, library, plan } = data;
    const result = previewConsequences(world, library, plan);
    if (!result.first) throw Error();
    let step = result.later.next();
    while (!step.done) step = result.later.next();
    self.postMessage({ first: result.first, later: step.value });
  } catch {
    self.postMessage({ error: true });
  }
};
