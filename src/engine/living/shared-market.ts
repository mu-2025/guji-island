import { make, native, start } from "../library";
import type { Entity } from "../types";
import { applyAbility } from "./abilities";
import { forage, facility } from "./missions";
import type { Ability } from "../../contracts/ports";

// One scarce portion for two hungry neighbours. Refill it after the first
// minute to compare the decisions with and without the last experience.
export function sharedMarket(name: string) {
  const w = start(name, "blank", 63);
  w.mode = "island";
  w.traits.garden = false;
  Object.assign(w.entities[0], { x: 0, z: 2.55 });
  const join = (e: Entity, profile: Ability) => applyAbility(w, e, { kind: "install", profile });
  for (const [id, title, z, color] of [
    ["a", "团团", -0.6, "#ffc48c"],
    ["b", "圆圆", 0.6, "#d7b7f2"],
  ] as const) {
    const p = forage();
    p.mission!.nutrition = 30;
    join(
      make(w, native.puff, -1.5, z, {
        id,
        name: title,
        data: {
          autonomy: true,
          speed: 0.3,
          sight: 6,
          color,
          hunger: 95,
          diet: "fruit",
          metabolism: 0.07,
        },
      }),
      p,
    );
  }
  join(
    make(w, native.mushroom, -0.6, 0, { id: "near", name: "小果摊", data: { size: 0.8, fruit: 0 } }),
    facility("snack", 1),
  );
  join(
    make(w, native.mushroom, 1.8, 0, {
      id: "far",
      name: "储藏屋",
      data: { size: 1.35, color: "#79549f", fruit: 0 },
    }),
    facility("snack", 6),
  );
  make(w, native.grove, 1.2, -2.4, { name: "青柠", data: { fruit: 0 } });
  make(w, native.petals, -2.4, 1.8, { name: "星星花" });
  make(w, native.petals, -2.1, -2.4, { name: "小雏菊" });
  return w;
}
