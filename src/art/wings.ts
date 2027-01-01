import * as T from "three";
import type { Fitting, WingStyle } from "../contracts/fittings";
import type { World, Entity, Species } from "../engine/types";
import { socketSize, wingState } from "../engine/living/fittings";
import { mesh, oval, hoop, part, dispose, mat, TAU, cyl, bake } from "./forms";

// Each plume is a sweep through elliptical cross-sections. Both poles
// close to a single vertex, so the underside also has volume when tilted.
export function wingSurface(style: WingStyle, fan: boolean) {
  const pos: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const steps = 16,
    sides = 10;
  const base = new T.Color(style.color),
    tip = new T.Color(style.tip),
    cream = new T.Color("#fffbde");
  for (let blade = 0; blade < (fan ? 3 : 1); blade++)
    for (let f = 0; f < 3; f++) {
      const angle = (blade * TAU) / 3;
      const start = pos.length / 3;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps,
          s = Math.sin(t * Math.PI);
        const taper = Math.pow(Math.max(0, s), 0.64) * (0.76 + 0.34 * t);
        const length = 1 - f * 0.145;
        const x = t * length;
        const arc = (style.bend / 100) * t * t + (0.16 - f * 0.21) * t;
        for (let j = 0; j < (i === 0 || i === steps ? 1 : sides); j++) {
          const a = (j * TAU) / sides;
          const y = arc + Math.cos(a) * 0.129 * taper;
          const z = (f * 0.039 + 0.069 * Math.sin(a)) * taper;
          pos.push(
            x * Math.cos(angle) - y * Math.sin(angle),
            x * Math.sin(angle) + y * Math.cos(angle),
            z,
          );
          const paint = (i >= 13 ? tip : base).clone().lerp(cream, i === 12 ? 0.71 : f * 0.125);
          paint.multiplyScalar(0.88 + Math.sin(a) * 0.07).toArray(colors, colors.length);
        }
      }
      for (let i = 0; i < steps; i++)
        for (let j = 0; j < sides; j++) {
          const ring = start + 1 + (i - 1) * sides;
          const a = ring + j,
            b = ring + ((j + 1) % sides);
          if (i === 0) indices.push(start, b + sides, a + sides);
          else if (i === steps - 1) indices.push(a, b, ring + sides);
          else indices.push(a, b, a + sides, b, b + sides, a + sides);
        }
    }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  shape.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  shape.computeBoundingSphere();
  return shape;
}

function renderPart(root: T.Group, spec: Pick<Species, "radius" | "height">, f: Fitting) {
  const hub = f.socket === "hub",
    size = socketSize(spec, f.socket),
    s = f.style;
  const mount = part(root, [
    hub ? 0 : size.offset * size.side,
    size.height,
    hub ? size.offset : -spec.radius * 0.38,
  ]);
  mount.name = f.id;
  const scale = (size.length * s.span) / 100;
  mount.scale.setScalar(scale);
  const collar = part(mount);
  if (hub) {
    const length = spec.radius / scale;
    cyl(collar, "#95532c", [0, 0, -length / 2], 0.07, 0.08, length, [Math.PI / 2, 0, 0], 14);
  }
  const pivot = part(mount);
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.59 });
  const shell = mesh(pivot, wingSurface(s, hub), paint, [0, 0, 0]);
  if (!hub && size.side < 0) shell.rotation.y = Math.PI;
  hoop(collar, "#aa652e", [0, 0, 0.02], 0.116, 0.031, [0, 0, 0], 16);
  oval(collar, "#76432e", [0, 0, 0], [0.129, 0.13, 0.123], [0, 0, 0], 12);
  bake(collar);
  const center = mat("#ffe395", false, 0.28);
  oval(mount, center, [0, 0, 0.097], [0.094, 0.094, 0.05], [0, 0, 0], 12);
  const mark = part(mount, [0, 0, 0.149]);
  for (const turn of [-1, 1])
    oval(mark, "#782d12", [0, 0, 0], [0.014, 0.078, 0.014], [0, 0, (turn * Math.PI) / 4], 8);
  const blink = part(mount, [0, 0, 0.149]);
  for (const x of [-0.026, 0.026])
    oval(blink, "#2b535f", [x, 0, 0], [0.013, 0.054, 0.014], [0, 0, 0], 8);
  bake(mark, false);
  bake(blink, false);
  let angle = (f.phase * TAU) / 240;
  return (w: World, e: Entity, current: Fitting, dt: number, immediate: boolean) => {
    const state = wingState(w, e, current);
    const next = (current.phase * TAU) / 240;
    const delta = Math.atan2(Math.sin(next - angle), Math.cos(next - angle));
    angle = immediate || state !== "moving" ? next : angle + delta * (1 - Math.exp(-dt * 13));
    mark.visible = state === "unpowered";
    blink.visible = state === "stopped";
    center.color.set(mark.visible ? "#ff7d38" : blink.visible ? "#d7eff5" : "#fff7a0");
    center.emissive.copy(center.color);
    paint.color.set(mark.visible ? "#d39c7c" : blink.visible ? "#c1ced2" : "#ffffff");
    pivot.rotation.z = hub
      ? angle
      : size.side *
        (state === "unpowered" ? -0.06 : state === "stopped" ? 0.1 : 0.31 + 0.36 * Math.sin(angle));
    pivot.rotation.x = hub ? 0 : 0.19;
  };
}

export class MountedParts {
  readonly root = new T.Group();
  private tag = "";
  private source?: Entity["mounts"];
  private steps = new Map<string, ReturnType<typeof renderPart>>();
  constructor(parent: T.Group) {
    parent.add(this.root);
  }
  update(w: World, e: Entity, spec: Pick<Species, "height" | "radius">, dt: number, immediate: boolean) {
    const fittings = e.mounts?.parts ?? [];
    // A branch or undo can have the same revision with a different design.
    if (this.source !== e.mounts) {
      this.source = e.mounts;
      const tag = JSON.stringify(fittings.map((f) => [f.id, f.socket, f.style]));
      if (this.tag !== tag) {
        for (const node of [...this.root.children]) dispose(node);
        this.steps.clear();
        for (const f of fittings) this.steps.set(f.id, renderPart(this.root, spec, f));
        this.tag = tag;
      }
    }
    for (const f of fittings) this.steps.get(f.id)!(w, e, f, dt, immediate);
  }
}
