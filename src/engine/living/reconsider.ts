import type { ActionView, Demand, Experience } from "../../contracts/ports";
import { nominate } from "./ports";
// A short-lived, individual preference among equivalent observed offers.
// Do not abandon a job in progress or turn a prior miss into a permanent ban.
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
