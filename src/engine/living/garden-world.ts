import { make, native, start } from "../library";
import { applyAbility } from "./abilities";
import { forage, facility } from "./missions";
import type { Entity } from "../types";
import type { Ability } from "../../contracts/ports";

// A normal editable island. Only the starting objects differ; all outcomes
// after unpausing depend on the current world, abilities and player choices.
export function gardenWorld(name: string) {
  const w = start(name, "blank", 91);
  w.mode = "island";
  w.traits.garden = false;
  Object.assign(w.entities[0], { x: 0, z: 2.5 });
  const join = (e: Entity, profile: Ability) => applyAbility(w, e, { kind: "install", profile });
  join(
    make(w, native.puff, -2.1, 0.6, {
      id: "pilot",
      name: "团团",
      data: {
        autonomy: true,
        speed: 0.15,
        sight: 7,
        hunger: 75,
        metabolism: 0.12,
        appetite: 52,
        energy: 80,
        diet: "fruit",
      },
    }),
    forage(),
  );
  join(
    make(w, native.rock, -1.05, 1.35, { id: "rack", name: "水桶架", data: { size: 0.78 } }),
    facility("rack"),
  );
  join(make(w, native.pool, 0, -1.2, { id: "well", name: "月泉井" }), facility("well", 3));
  join(
    make(w, native.grove, 2.1, 0.3, { id: "tree", name: "口渴的果树", data: { fruit: 0 } }),
    facility("tree"),
  );
  join(
    make(w, native.mushroom, -2.4, -0.9, { id: "stall", name: "现成果摊", data: { fruit: 0 } }),
    facility("snack", 0),
  );
  make(w, native.petals, -3.1, 1.9, { name: "星瓣花" });
  make(w, native.petals, 2.7, -2.15, { name: "晚霞花" });
  make(w, native.petals, 2.18, 2.35, { name: "紫藤花", data: { color: "#bca8ff" } });
  return w;
}
