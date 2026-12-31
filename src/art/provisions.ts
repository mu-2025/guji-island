import type { Group } from "three";
import type { Entity } from "../engine/types";
import { bake, cyl, hoop, oval, part, thread } from "./forms";

// Only the owning entity's settled inventory drives these props. They have
// no body, simulated position, action or stock of their own.
function pail(parent: Group) {
  const shell = part(parent);
  cyl(shell, "#c27742", [0, 0.115, 0], 0.155, 0.125, 0.23);
  cyl(shell, "#784127", [0, 0.23, 0], 0.141, 0.14, 0.012);
  for (const [r, y] of [
    [0.13, 0.035],
    [0.154, 0.219],
  ])
    hoop(shell, "#ffcf79", [0, y, 0], r, 0.017, [Math.PI / 2, 0, 0], 16);
  thread(
    shell,
    "#754331",
    [
      [-0.158, 0.17, 0],
      [-0.13, 0.33, 0],
      [0, 0.385, 0],
      [0.13, 0.33, 0],
      [0.158, 0.17, 0],
    ],
    0.018,
  );
  bake(shell);
  const water = part(parent);
  oval(water, "#5bd9eb", [0, 0.24, 0], [0.133, 0.021, 0.133]);
  oval(water, "#dafcff", [0.056, 0.26, 0.032], [0.04, 0.006, 0.013]);
  return water;
}
function basket(parent: Group) {
  cyl(parent, "#c7924e", [0, 0, 0], 0.24, 0.17, 0.16);
  hoop(parent, "#ffe0a1", [0, 0.077, 0], 0.235, 0.024, [Math.PI / 2, 0, 0], 18);
  for (const [x, y, z] of [
    [0.09, 0.1, 0.056],
    [-0.093, 0.11, 0.05],
    [0, 0.13, -0.095],
  ]) {
    oval(parent, "#f3573e", [x, y, z], [0.109, 0.115, 0.11]);
    oval(parent, "#97be3d", [x + 0.042, y + 0.117, z], [0.073, 0.024, 0.05], [0, 0, 0.41]);
  }
  bake(parent);
}
export function provisions(group: Group, radius: number, height: number) {
  let root: Group | undefined, water: Group | undefined, tray: Group | undefined;
  const offset = radius + 0.145;
  return (subject: Entity, walk: number, travel: number) => {
    const p = subject.port?.profile;
    const stock = (k: string) => p?.stock.find((s) => s.key === k)?.amount ?? 0;
    const carried = !!p?.mission?.nutrition && stock("bucket") > 0;
    const show = carried || (!!p?.provides.includes("lend") && stock("tool") > 0);
    if (!show && root) root.visible = false;
    if (show) {
      root ??= part(group);
      root.visible = true;
      water ??= pail(root);
      water.visible = carried && stock("water") > 0;
      if (carried) {
        root.position.set(-offset * 0.86, 0.064 + 0.065 * walk * Math.abs(Math.sin(travel * 5)), 0.135);
        root.rotation.x = walk * 0.095 * Math.sin(travel * 6);
      } else {
        root.position.set(0, height * 0.86, 0);
        root.rotation.x = 0;
      }
    }
    const showTray = !!p?.provides.includes("serve") && stock("snack") > 0;
    if (showTray && !tray) {
      tray = part(group);
      basket(tray);
      tray.position.set(offset, 0.1, 0.13);
    }
    if (tray) tray.visible = showTray;
  };
}
