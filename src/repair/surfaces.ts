import * as T from "three";
import type { QuickJSWASMModule } from "quickjs-emscripten-core";
import { openScene } from "../bridge/art-vm";
import { program } from "../bridge/factory";
import { rigChecks } from "../engine/living/blueprint";
import { misplacedBody } from "../engine/living/body-plan";
import { Shape } from "../bridge/shape";
import { terrain, elevation, islet } from "../art/terrain";
import {
  type World,
  type Entity,
  one,
  visual,
  visible,
  num,
  size,
  heading,
  isNight,
} from "../engine/types";
import { type Trial, type Evidence, message } from "./types";

// The repair worker uses the same QuickJS packets, geometry limits and matrices as the live stage.
// Source strings never run in the browser's own JS context.
function modelAt(mod: QuickJSWASMModule, trial: Trial, id: string, facts?: Evidence) {
  const e = one(trial.world, id)!;
  const shape = new Shape();
  const guest = openScene(mod, program(trial.library[visual(e)], e));
  const load = (t: number, dt: unknown) => {
    const packet = guest.render({ t, dt }, shape.first);
    shape.unpack(packet);
    shape.first = false;
    if (facts) facts.frames++;
  };
  try {
    load(0, 0);
  } catch (err) {
    guest.close();
    shape.dispose();
    throw err;
  }
  return {
    shape,
    load,
    close() {
      guest.close();
      shape.dispose();
    },
  };
}

function frame(e: Entity, night: boolean, travel: number, moving: boolean) {
  return {
    night,
    d: {
      ...e.data,
      ...e.fx,
      travel,
      moving: +moving,
      walking: moving,
      motion: moving ? "moving" : e.action,
    },
  };
}
// Require actual visible geometry. Compare each joint to a stable reference
// on the same body so spinning a rigid model cannot pass as turning a wheel.
function partProbe(checks: NonNullable<ReturnType<typeof rigChecks>>) {
  const missing = new Set([...checks.parts, ...checks.moving]);
  const still = new Set(checks.moving);
  const matches = (node: T.Object3D, name: string) =>
    node.name === name || node.userData.parents?.includes(name);
  const rest = new Map<string, Map<T.Object3D, { base: T.Object3D; pose: T.Matrix4 }>>();
  return {
    sample(nodes: Shape["nodes"]) {
      if (!missing.size && !still.size) return;
      const shown = nodes.filter(
        (node) =>
          node.visible &&
          (node.material as T.Material).opacity > 0.01 &&
          Math.abs(node.matrix.determinant()) > 1e-12 &&
          node.geometry.attributes.position.count,
      );
      for (const part of missing) if (shown.some((node) => matches(node, part))) missing.delete(part);
      for (const part of still) {
        const base =
          shown.find(
            (node) => checks.parts.some((name) => matches(node, name)) && !matches(node, part),
          ) ?? shown.find((node) => !matches(node, part));
        if (!base) continue;
        const initial = rest.get(part) ?? new Map();
        rest.set(part, initial);
        const inverse = base.matrix.clone().invert();
        for (const node of shown) {
          if (!matches(node, part)) continue;
          const pose = inverse.clone().multiply(node.matrix);
          const prior = initial.get(node);
          if (!prior || prior.base !== base) initial.set(node, { base, pose });
          else if (pose.elements.some((v, k) => Math.abs(v - prior.pose.elements[k]) > 1e-4)) {
            still.delete(part);
            break;
          }
        }
      }
    },
    problem() {
      if (missing.size) return "未显示约定的部件 · " + [...missing].join(", ");
      if (still.size) return "约定的部件没有独立动作 · " + [...still].join(", ");
    },
  };
}

export function inspectModels(mod: QuickJSWASMModule, trial: Trial, facts: Evidence) {
  for (const id of trial.models) {
    const e = one(trial.world, id);
    if (!e || !trial.library[visual(e)]?.source) continue;
    let model: ReturnType<typeof modelAt> | undefined;
    let phase = "载入";
    const fault = (error: string) => {
      (facts.modelFaults ??= []).push({ id, error });
      facts.faults.push(e.name + " · " + error);
    };
    try {
      const habitat = misplacedBody(trial.library[visual(e)], e.data);
      if (habitat && e.data.locomotion) {
        fault(
          "Land animal rig cannot represent this " +
            habitat +
            " creature. Rebuild its actual anatomy from its type, facing +Z. The engine supplies movement.",
        );
        continue;
      }
      model = modelAt(mod, trial, id, facts);
      if (trial.frame) {
        phase = "出错时的姿态";
        model.load(trial.frame.t, trial.frame.dt);
      }
      // Include the first frame, idle, motion, transitions and late time-dependent changes.
      let changed = false,
        seen = false;
      let prev = "";
      const checks = rigChecks(trial.library[visual(e)].source);
      const parts = checks && partProbe(checks);
      for (const [i, t] of [0.016, 0.05, 0.11, 0.2, 0.31, 0.5, 0.8, 1, 1.5, 3, 8, 22, 68].entries()) {
        const dark = i >= 5 && i <= 10,
          moving = i > 1 && i < 9;
        phase = (dark ? "夜间" : "白天") + (moving ? "运动" : "静止") + " · " + t + " 秒";
        model.load(t, frame(e, dark, Math.min(1.6, t), moving));
        const nodes = model.shape.nodes;
        parts?.sample(nodes);
        seen ||= nodes.some((node) => node.visible && (node.material as T.Material).opacity > 0.01);
        const matrices = nodes.map((node) => node.matrix.elements.join(",")).join("|");
        if (prev && prev !== matrices) changed = true;
        prev = matrices;
      }
      const problem = parts?.problem();
      if (!seen && visible(e)) fault("在抽查的动画帧中没有可见部件。");
      else if (problem) fault(problem);
      if (!changed) facts.notes.push(e.name + " 在抽查时没有部件位姿变化。");
    } catch (err) {
      fault(phase + " · " + message(err));
    } finally {
      model?.close();
    }
  }
}

// Downward probes are limited to plausible supports. A surface match is a sample,
// never proof of full limb contact or of the player's intended visual design.
export class Supports {
  private land?: T.Object3D[];
  private staticLand = new Map<string, T.Group>();
  private models = new Map<string, ReturnType<typeof modelAt>>();
  private ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0), 0, 32);
  constructor(
    private mod: QuickJSWASMModule,
    private trial: Trial,
    private facts: Evidence,
  ) {}
  private prepare(world: World) {
    this.land = terrain(world).children.slice(0, world.mode === "blank" ? 1 : 2);
    for (const mesh of this.land) mesh.updateMatrixWorld(true);
    for (const e of world.entities) {
      if (e.kind === "isle") this.staticLand.set(e.id, islet());
      const spec = this.trial.library[visual(e)];
      if (
        !spec?.source ||
        e.role === "walker" ||
        e.role === "wing" ||
        !one(this.trial.world, e.id) ||
        this.models.size >= 6
      )
        continue;
      try {
        this.models.set(e.id, modelAt(this.mod, this.trial, e.id));
      } catch {
        this.facts.notes.push(e.name + " 的表面无法测量。");
      }
    }
  }
  gap(world: World, actor: Entity, y: number) {
    if (!this.land) this.prepare(world);
    const parts = this.land!.slice();
    const t = (world.minute - this.trial.world.minute) * 0.25;
    for (const [id, m] of [...this.staticLand, ...this.models] as const) {
      const e = one(world, id);
      if (!e || e === actor || !visible(e)) continue;
      let root: T.Group,
        base = 0;
      if ("shape" in m) {
        try {
          m.load(Math.max(0.01, t), frame(e, isNight(world.minute), 0, false));
        } catch {
          this.facts.notes.push(e.name + " 的动态表面无法测量。");
          m.close();
          this.models.delete(id);
          continue;
        }
        root = m.shape.root;
        base = elevation(world, e.x, e.z);
      } else root = m;
      root.position.set(e.x, num(e, "altitude", base + num(e, "y")), e.z);
      root.rotation.y = heading(e) + num(e, "spin") * t;
      root.scale.setScalar(size(e));
      root.updateMatrixWorld(true);
      parts.push(root);
    }
    this.ray.ray.origin.set(actor.x, y + 0.32, actor.z);
    let nearest = Infinity;
    for (const a of this.ray.intersectObjects(parts, true)) {
      if (!(a.object instanceof T.Mesh) || !a.object.visible || a.object.material?.opacity < 0.05)
        continue;
      if (a.face && Math.abs(a.face.normal.clone().transformDirection(a.object.matrixWorld).y) < 0.35)
        continue;
      nearest = Math.min(nearest, Math.abs(y - a.point.y));
    }
    return nearest;
  }
  close() {
    for (const item of this.models.values()) item.close();
  }
}
