import { reconsider } from "../../src/engine/living/reconsider";
import { nominate } from "../../src/engine/living/ports";
import { experiences } from "../../src/engine/living/experience";
import type { World } from "../../src/engine/types";
import type { Selection } from "./journey";

export { reconsider };

export function withExperience(w: World): Selection {
  return (view, demand, first) =>
    reconsider(view, demand, first, experiences(w, view.actor))?.proposal ?? nominate(view, first);
}
