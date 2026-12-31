import type { ActionView, Demand, Experience } from "../../src/contracts/ports";
import { nominate } from "../../src/engine/living/ports";
import { experiences } from "../../src/engine/living/experience";
import type { World } from "../../src/engine/types";
import type { Selection } from "./journey";

// A small demonstration, not a learned policy. Only consider a direct,
// equivalent exchange already visible to this actor. No new planning pass.
export function reconsider(view: ActionView, demand: Demand, first: string, recent: Experience[]) {
  const current = view.actions.find((a) => a.id === first);
  const destination = view.actor.id + "." + demand.key;
  if (!current || current.remaining !== current.duration || !current.give[destination]) return;
  const last = (id: string) =>
    recent.find(
      (m) =>
        m.action === id &&
        m.actor.id === view.actor.id &&
        m.actor.binding === view.actor.binding &&
        m.minute < view.minute &&
        m.expires > view.minute,
    );
  const missed = last(first);
  if (missed?.outcome !== "shortage") return;
  const sameRecipe = first.split("/")[0];
  const alternatives = view.actions
    .filter(
      (a) =>
        a.id !== first &&
        !a.unavailable &&
        a.id.split("/")[0] === sameRecipe &&
        a.give[destination] === current.give[destination] &&
        last(a.id)?.outcome !== "shortage",
    )
    .sort((a, b) => a.steps - b.steps || (a.id < b.id ? -1 : 1));
  const alternative = alternatives[0];
  if (!alternative) return;
  return { event: missed.event, avoided: current.id, proposal: nominate(view, alternative.id) };
}

export function withExperience(w: World): Selection {
  return (view, demand, first) =>
    reconsider(view, demand, first, experiences(w, view.actor))?.proposal ?? nominate(view, first);
}
