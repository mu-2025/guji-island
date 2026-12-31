// Synthetic fixtures for the headless port experiment. No automatic enrollment.
import type { Catalog, Demand, Resource } from "../../src/contracts/ports";
import { enroll } from "../../src/engine/living/ports";
import { cell, empty, put } from "./scenes";

export type Station = {
  capability: string;
  source: Resource;
  reserve: Resource;
  phase: "always" | "day" | "night";
};
export const charging: Station = {
  capability: "charge",
  source: { key: "cells", unit: "cell", capacity: 10 },
  reserve: { key: "battery", unit: "joule", capacity: 100 },
  phase: "always",
};
export const lunar: Station = {
  capability: "moonlight",
  source: { key: "rays", unit: "ray", capacity: 10 },
  reserve: { key: "magic", unit: "spark", capacity: 100 },
  phase: "night",
};

export function station(definition: Station) {
  const { capability, source, reserve, phase } = definition;
  const world = empty(62);
  world.traits.life = false;
  world.minute = 19 * 60;
  const catalog: Catalog = {
    version: 1,
    resources: [source, reserve],
    recipes: [
      {
        id: "collect",
        capability,
        target: { group: "stations" },
        when: phase,
        range: 0.5,
        duration: 2,
        spend: [{ owner: "provider", key: source.key, unit: source.unit, amount: 1 }],
        give: [{ owner: "actor", key: reserve.key, unit: reserve.unit, amount: 30 }],
      },
    ],
  };
  const demand: Demand = { key: reserve.key, unit: reserve.unit, minimum: 31 };
  const actor = put(world, "bear", cell(1, 4), "pilot", { sight: 10, metabolism: 0 });
  enroll(world, actor, "residents", catalog.resources, { [reserve.key]: 1 });
  for (const [i, id] of ["near", "far"].entries()) {
    const q = put(world, "lamp", cell(2 + 5 * i, 4), id, { provides: capability });
    enroll(world, q, "stations", catalog.resources, { [source.key]: 1 });
  }
  return { world, catalog, demand, actor };
}
