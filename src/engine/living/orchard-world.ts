import { make, native, start } from "../library";
import { applyAbility } from "./abilities";
import { cropRecipe } from "./cultivation";
import { facility, forage } from "./missions";
import { identity } from "./ports";
import { supply } from "./equipment";

// Only the initial conditions are special. All three sites are ordinary
// plants that can be moved, rebound, edited and detached independently.
export function orchardWorld(name: string) {
  const w = start(name, "blank", 64);
  w.mode = "island";
  w.traits.sky = false;
  Object.assign(w.entities[0], { x: -0.6, z: 2.2 });
  const grazer = make(w, native.puff, -1.5, 0.6, {
    id: "picker",
    name: "团团",
    data: { autonomy: true, hunger: 72, metabolism: 0.095, sight: 5.1, speed: 0.18, diet: "fruit" },
  });
  applyAbility(w, grazer, { kind: "install", profile: forage() });
  const well = make(w, native.pool, 2.5, 0.8, { id: "well", name: "月泉井", data: { size: 0.85 } });
  applyAbility(w, well, { kind: "install", profile: facility("well", 3, 300) });
  const moon = make(w, native.gem, 0.25, -2.9, { id: "fall", name: "月光石", data: { size: 0.8 } });
  applyAbility(w, moon, { kind: "install", profile: supply("moonlight", "piece", 6, 120, "night") });
  for (const [id, title, x, z, color, adult] of [
    ["peach", "桃桃树", -1.35, -0.75, "#ffa36d", true],
    ["lemon", "青柠苗", 0.2, -1.3, "#8acc50", false],
    ["berry", "蓝莓苗", 0.8, 1.3, "#9b8be4", false],
  ] as const) {
    const tree = make(w, native.grove, x, z, {
      id,
      name: title,
      data: {
        growth: adult ? 1 : 0.16,
        fruit: adult ? 1 : 0,
        color,
      },
    });
    applyAbility(w, tree, {
      kind: "cultivate",
      recipe: cropRecipe({ ...identity(well), key: "wellWater", unit: "bucket" }),
    });
  }
  return w;
}
