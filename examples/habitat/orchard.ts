// Synthetic supply chain. All recipes share the same units and settlement.
import { enroll } from "../../src/engine/living/ports";
import type { Amount, Catalog, Demand, Recipe } from "../../src/contracts/ports";
import { cell, empty, put } from "./scenes";
import type { World } from "../../src/engine/types";

const stock = (key: string): Amount => ({ owner: "provider", key, amount: 1, unit: "piece" });
const carried = (key: string): Amount => ({ ...stock(key), owner: "actor" });
function action(id: string, capability: string, spend: Amount, give: Amount, duration = 1): Recipe {
  return {
    id,
    capability,
    target: { group: "orchard" },
    duration,
    range: 0,
    when: "always",
    spend: [spend],
    give: [give],
  };
}
export function orchard() {
  const world = empty(91);
  world.traits.life = false;
  const catalog: Catalog = {
    version: 1,
    resources: ["tool", "bucket", "water", "wet", "fruit", "satiety", "snack"].map((key) => ({
      key,
      unit: "piece",
      capacity: 1,
    })),
    recipes: [
      action("fetch", "lend", stock("tool"), carried("bucket")),
      { ...action("fill", "pump", stock("water"), carried("water")), require: [carried("bucket")] },
      action("water", "irrigate", carried("water"), stock("wet")),
      action("wait", "ripen", stock("wet"), stock("fruit"), 3),
      action("eat", "feed", stock("fruit"), carried("satiety")),
      action("shortcut", "serve", stock("snack"), carried("satiety")),
    ],
  };
  const actor = put(world, "bear", cell(1, 4), "pilot", {
    sight: 10,
    speed: 0.5,
    hunger: 75,
    metabolism: 0,
  });
  enroll(world, actor, "resident", catalog.resources, { bucket: 0, water: 0, satiety: 0 });
  const rack = put(world, "ball", cell(2, 4), "rack", { provides: "lend" });
  const well = put(world, "water", cell(4, 4), "well", { provides: "pump" });
  const tree = put(world, "tree", cell(7, 4), "tree", { provides: "irrigate,ripen,feed", solid: false });
  enroll(world, rack, "orchard", catalog.resources, { tool: 1 });
  enroll(world, well, "orchard", catalog.resources, { water: 1 });
  enroll(world, tree, "orchard", catalog.resources, { wet: 0, fruit: 0 });
  const demand: Demand = { key: "satiety", unit: "piece", minimum: 1 };
  return { world, catalog, actor, demand };
}
export function addShortcut(w: World, catalog: Catalog) {
  const snack = put(w, "ball", cell(3, 4), "snack", { provides: "serve" });
  enroll(w, snack, "orchard", catalog.resources, { snack: 1 });
}
