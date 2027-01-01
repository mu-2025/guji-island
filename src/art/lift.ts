import * as T from "three";
import { bake, block, cyl, dispose, hoop, mat, oval, part } from "./forms";
import {
  cap,
  distance,
  heading,
  size,
  visual,
  type Entity,
  type Library,
  type World,
} from "../engine/types";
import { floorAt, worldY } from "../engine/position";
import { bodyHeight, bodyRadius } from "../engine/living/physics";
import { socketSize } from "../engine/living/fittings";
import { currentMotor, reach } from "../engine/living/hoist";

const wood = "#b6763a",
  trim = "#ffcf74",
  metal = "#365762",
  leaf = "#27968a",
  steel = "#86aaa7";
const axis = new T.Vector3(0, 1, 0);
function shaft(parent: T.Group) {
  const group = part(parent);
  cyl(group, metal, [0, 0.5, 0], 0.047, 0.047, 1, [0, 0, 0], 12);
  for (const y of [0, 1]) cyl(group, trim, [0, y, 0], 0.074, 0.074, 0.06, [0, 0, 0], 12);
  bake(group);
  const v = new T.Vector3();
  return (a: T.Vector3, b: T.Vector3) => {
    const d = v.subVectors(b, a).length();
    group.visible = d > 0.05;
    if (!group.visible) return;
    group.position.copy(a);
    group.quaternion.setFromUnitVectors(axis, v.normalize());
    group.scale.y = d;
  };
}
function build(root: T.Group, r: number, h: number) {
  const rail = part(root),
    plate = part(root),
    z = -r * 0.74;
  const gear = part(root, [0, h, z + 0.15]);
  for (const sign of [-1, 1]) {
    const x = sign * (r + 0.055);
    block(rail, metal, [x, h * 0.5, z], [0.12, h, 0.12]);
    block(rail, wood, [x, 0.09, z], [0.33, 0.18, 0.4]);
    block(rail, trim, [x, h, z], [0.21, 0.22, 0.24]);
    for (let i = 1; i < h * 2; i++) block(rail, steel, [x, i * 0.5, z], [0.16, 0.04, 0.16]);
    block(plate, leaf, [x, 0.09, z], [0.215, 0.29, 0.22]);
    block(plate, metal, [x, 0.22, z], [0.22, 0.03, 0.23]);
  }
  block(rail, wood, [0, h, z], [2 * r + 0.19, 0.16, 0.18]);
  block(rail, trim, [0, h + 0.07, z], [2 * r + 0.2, 0.07, 0.18]);
  block(rail, wood, [0, 0.033, 0], [2 * r + 0.26, 0.09, 2 * r + 0.24]);
  for (let i = -2; i <= 2; i++)
    block(plate, trim, [i * r * 0.398, 0.024, 0], [r * 0.38, 0.09, r * 2.04]);
  block(plate, leaf, [0, 0.046, r], [r * 2 + 0.04, 0.15, 0.09]);
  for (let i = -1; i <= 1; i++)
    block(plate, trim, [i * r * 0.73, 0.052, r + 0.055], [0.095, 0.086, 0.025], [0, 0, 0.35]);
  hoop(gear, metal, [0, 0, 0.025], 0.18, 0.05);
  cyl(gear, wood, [0, 0, 0], 0.18, 0.18, 0.1, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    block(
      gear,
      metal,
      [Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0.015],
      [0.081, 0.077, 0.081],
      [0, 0, a],
    );
  }
  block(gear, trim, [0.058, 0, 0.065], [0.196, 0.048, 0.05]);
  bake(rail);
  bake(plate);
  bake(gear);
  const bulb = mat("#fff29a", false, 0.36);
  oval(root, bulb, [0, h, z + 0.256], [0.087, 0.087, 0.057]);
  const line = part(root),
    first = shaft(line),
    second = shaft(line);
  const start = new T.Vector3(0, h, z),
    end = new T.Vector3(),
    mid = new T.Vector3();
  return (w: World, e: Entity, lib: Library, level: number) => {
    const hoist = e.hoist!,
      control = hoist.control,
      ref = control.source;
    plate.position.y = level;
    gear.rotation.z = -level / 0.18;
    const bad =
      hoist.last &&
      ["heavy", "contact", "empty", "missing", "invalid", "far", "locked", "busy"].includes(
        hoist.last.result,
      );
    bulb.color.set(
      !control.engaged || bad ? "#ff613c" : control.direction === "hold" ? "#c8eafa" : "#fff063",
    );
    bulb.emissive.copy(bulb.color);
    const source = currentMotor(w, ref);
    line.visible = !!source && distance(source, e) <= reach;
    if (!source || !line.visible) return;
    const spec = lib[visual(source)],
      f = socketSize(spec, "hub");
    const wheel = ref.kind === "wheel";
    const offset = wheel ? f.offset * size(source) : 0;
    const height = (wheel ? f.height : spec.height * 0.62) * size(source);
    end.set(
      source.x - e.x + Math.sin(heading(source)) * offset,
      worldY(w, source) + height - floorAt(w, e),
      source.z - e.z + Math.cos(heading(source)) * offset,
    );
    first(start, mid.lerpVectors(start, end, control.engaged ? 0.5 : 0.37));
    second(mid.lerpVectors(start, end, control.engaged ? 0.5 : 0.63), end);
  };
}

// Translate a single existing body. The platform follows the rendered
// position while the stationary frame stays on its original ground plane.
export class LiftView {
  readonly root = new T.Group();
  private tag = "";
  private paint?: ReturnType<typeof build>;
  constructor(private parent: T.Group) {
    parent.add(this.root);
  }
  update(w: World, e: Entity, lib: Library) {
    const r = cap(bodyRadius(e, lib), 0.24, 1.4);
    const h = e.hoist!.control.limit + cap(bodyHeight(e, lib), 0.25, 2.4) + 0.32;
    const tag = r + "/" + h;
    if (tag !== this.tag) {
      for (const child of [...this.root.children]) dispose(child);
      this.paint = build(this.root, r, h);
      this.tag = tag;
    }
    const scale = this.parent.scale.x;
    const level = this.parent.position.y - floorAt(w, e);
    this.root.rotation.y = -this.parent.rotation.y;
    this.root.scale.setScalar(1 / scale);
    this.root.position.y = -level / scale;
    this.paint!(w, e, lib, level);
  }
}
