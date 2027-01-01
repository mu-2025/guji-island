import { make, native } from "./library";
import { advance } from "./rules";
import { one } from "./types";
import { applyAbility } from "./living/abilities";
import { cropRecipe } from "./living/cultivation";
import { applyHoist, motors, rigSetup } from "./living/hoist";
import { liftWorld } from "./living/lift-world";
import { collect } from "./living/missions";
import { identity } from "./living/ports";

// The first harvest, the resident's request and the lift all use the
// ordinary battery ledger. Only the starting arrangement is specific here.
export function sharedBatteryWorld(name: string) {
  const w = liftWorld(name);
  w.traits.garden = true;
  const ore = one(w, "ore")!,
    cell = one(w, "cell")!;
  ore.x = 0.95;
  cell.port!.profile.stock.find((s) => s.key === "battery" && s.unit === "piece")!.amount = 2;
  const tree = make(w, native.grove, -3.1, -1.4, {
    id: "tree",
    name: "金桃树",
    data: { growth: 1, fruit: 0, size: 0.8 },
  });
  const recipe = cropRecipe({ ...identity(cell), key: "battery", unit: "piece" });
  applyAbility(w, tree, { kind: "cultivate", recipe });
  // Bring the tree to the minute just before harvest, without granting
  // any fruit or inventing a transaction for the resident.
  for (let i = 1; i < recipe.minutes; i++) advance(w, native, []);
  const guest = make(w, native.puff, cell.x + 0.05, cell.z + 1.2, {
    id: "guest",
    name: "芋圆",
    data: { autonomy: true, speed: 0.22, nocturnal: true },
  });
  applyAbility(w, guest, { kind: "install", profile: collect("battery", "piece", 1, 1.3, 1) });
  w.traits.life = true;
  const source = motors(w).find((m) => m.kind === "battery" && m.id === cell.id)!;
  applyHoist(w, ore, {
    kind: "adjust",
    binding: ore.hoist!.binding,
    revision: ore.hoist!.revision,
    setup: { ...rigSetup(ore), source },
  });
  return w;
}
