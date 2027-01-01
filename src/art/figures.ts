import * as T from "three";
import { Creation, ModelError } from "../bridge/model";
import {
  type Entity,
  type Library,
  type Species,
  type World,
  attr,
  cap,
  hash,
  heading,
  visual,
  num,
  size,
  visible,
  movable,
} from "../engine/types";
import { type ModelStatus, type Figure, dispose, glow, groundShade, mat, stone } from "./forms";
import { companion, pet, wing } from "./friends";
import { cloud, cottage, flowers, gem, pond, tree } from "./garden";
import {
  type SnowController,
  attachSnowSurface,
  createSnowUniforms,
  islet,
} from "./terrain";
import { floorAt, worldY } from "../engine/position";
import { provisions } from "./provisions";
import { MountedParts } from "./wings";
import { LiftView } from "./lift";
const factories: Record<string, (e: Entity) => Figure> = {
  guji: companion,
  cottage,
  grove: tree,
  petals: (e) => flowers(e),
  mushroom: (e) => flowers(e, true),
  sprite: wing,
  puff: pet,
  gem,
  cloud,
  pool: pond,
  isle: () => ({ root: islet() }),
  rock: () => {
    const g = new T.Group();
    const snowShared = createSnowUniforms();
    const m = mat("#9aacae", true);
    attachSnowSurface(m, snowShared, {
      minY: -10,
      slope: 0.4,
      max: 0.88,
      sparkle: 0.45,
      localY: true,
    });
    stone(g, m, [0, 0.16, 0], [0.51, 0.424, 0.49]);
    g.userData.snow = {
      update(amount: number, night: number) {
        snowShared.uSnow.value = amount;
        snowShared.uSnowNight.value = night;
      },
    } satisfies SnowController;
    return { root: g };
  },
};
import { program } from "../bridge/factory";
export { program };
let draftGeneration = 0;
const ready = new Map<string, { id: string; model: Creation }>();
export function dropDrafts() {
  draftGeneration++;
  for (const { model } of ready.values()) model.dispose();
  ready.clear();
}
export class ArtLoadError extends Error {
  constructor(
    readonly id: string,
    error: ModelError,
  ) {
    super(error.message);
  }
}
export async function preloadArt(
  lib: Library,
  w: World,
  ids: string[],
  signal: AbortSignal,
  mode: "preload" | "validate" = "preload",
) {
  const generation = draftGeneration;
  const created = w.entities.filter((e) => !!lib[visual(e)].source && ids.includes(e.id));
  const todo = created.slice();
  const batch = new AbortController();
  const loading = AbortSignal.any([signal, batch.signal]);
  try {
    await Promise.all(
      [0, 1].map(async () => {
        while (todo.length && !loading.aborted) {
          const e = todo.shift()!,
            s = lib[visual(e)],
            code = program(s, e);
          const model = await new Creation().load(code, loading).catch((error) => {
            if (error instanceof ModelError) throw new ArtLoadError(e.id, error);
            throw error;
          });
          if (loading.aborted || generation !== draftGeneration) {
            model.dispose();
            continue;
          }
          // Backups can contain a second full island while the current one is still running.
          if (mode === "validate") {
            model.dispose();
            continue;
          }
          ready.get(e.id)?.model.dispose();
          ready.set(e.id, { id: code, model });
        }
      }),
    );
  } catch (err) {
    batch.abort();
    dropDrafts();
    throw err;
  }
}
function dynamic(
  e: Entity,
  s: Species,
  onError: (s: string, frame?: import("../repair/types").FailedFrame) => void,
  isolated = false,
): Figure {
  const root = new T.Group(),
    ctrl = new AbortController();
  let alive = true,
    instance: Creation | undefined,
    last = -1,
    darkness = -1,
    lastSubject: Entity | undefined;
  const pending = isolated ? undefined : ready.get(e.id);
  if (!isolated) ready.delete(e.id);
  let loaded: Promise<void> | undefined;
  let walkingUntil = 0;
  let sleeping = !isolated && !visible(e);
  let failure: string | undefined;
  let started = 0;
  function accept(model: Creation) {
    if (!alive) {
      model.dispose();
      return;
    }
    model.onFailure = (msg, modelError) => {
      failure = msg;
      onError("「" + e.name + "」动画暂停了 · " + msg, { t: model.time, dt: model.frame, modelError });
    };
    instance = model;
    root.add(model.root);
  }
  async function load(subject: Entity) {
    started = performance.now();
    try {
      const model = await new Creation().load(program(s, subject), ctrl.signal);
      accept(model);
    } catch (error) {
      if (!alive) return;
      failure = String(error).slice(0, 94);
      onError("「" + e.name + "」未能显示 · " + failure);
    }
  }
  if (pending && pending.id === program(s, e)) accept(pending.model);
  else {
    pending?.model.dispose();
    if (!sleeping) loaded = load(e);
  }
  return {
    root,
    get loaded() {
      return loaded;
    },
    status() {
      let state: ModelStatus["state"] = "loading";
      if (failure) state = "failed";
      else if (sleeping) state = "sleeping";
      else if (instance) state = instance.fixed ? "fixed" : "animated";
      const since = instance?.pending ? instance.sentAt : !instance && loaded ? started : undefined;
      return {
        state,
        error: failure,
        loadMs: instance?.loadMs,
        lastReply: instance?.lastReply,
        waitingMs: !failure && since !== undefined ? performance.now() - since : 0,
      };
    },
    repaint: (mark) => !!instance?.repaint(mark),
    modelRoot: () => instance?.root,
    painted: () => instance?.painted(),
    step(t, subject, night, walk, _wind, traveled) {
      // Replay owns its own timeline. In the live world keep the VM's private state
      // but send no hidden ticks. On wake sample present inputs even while paused.
      if (!isolated && !visible(subject)) {
        sleeping = true;
        return;
      }
      if (sleeping) {
        sleeping = false;
        last = -1;
        if (!instance && !loaded) loaded = load(subject);
      }
      if (walk > 0.25) walkingUntil = t + 0.17;
      if (
        !instance ||
        instance.fixed ||
        instance.pending ||
        instance.closed ||
        (Math.abs(last - t) < 0.033 && night === darkness && subject === lastSubject)
      )
        return;
      lastSubject = subject;
      instance.frame = {
        d: {
          ...subject.data,
          ...subject.fx,
          moving: walk,
          travel: traveled,
          motion: subject.action,
          walking:
            subject.fx.walking ??
            (subject.role === "walker" && !subject.data.still
              ? t < walkingUntil || walk > 0.15
              : (subject.data.walking ?? t < walkingUntil)),
        },
        night: night > 0.55,
      };
      instance.time = t;
      instance.tick(0);
      last = t;
      darkness = night;
    },
    drop() {
      alive = false;
      ctrl.abort();
      instance?.dispose();
    },
  };
}
function paintables(o: T.Group) {
  const result = new Set<T.MeshStandardMaterial>();
  o.traverse((n: any) => {
    if (n.material?.isMeshStandardMaterial) result.add(n.material);
  });
  for (const m of result) {
    m.userData.origin = m.color.clone();
    m.userData.strength = m.emissiveIntensity;
    m.userData.lamp = m.emissive.clone();
  }
  return [...result];
}
export class Actor {
  mounts?: MountedParts;
  lift?: LiftView;
  private props?: ReturnType<typeof provisions>;
  private dimensions: Pick<Species,"radius"|"height">;
  group = new T.Group();
  figure: Figure;
  shadow: T.Mesh;
  halo: T.Sprite;
  key: string;
  kind: string;
  x = 0;
  z = 0;
  y = 0;
  s = 0;
  angle = 0;
  born = 0;
  phase: number;
  lastColor = "";
  drift = 0;
  private slope = 0;
  traveled = 0;
  palette: T.MeshStandardMaterial[];
  custom: boolean;
  spawned: boolean;
  constructor(
    world: World,
    e: Entity,
    s: Species,
    scene: T.Scene,
    t: number,
    initial: boolean,
    onFail: (s: string, frame?: import("../repair/types").FailedFrame) => void,
    isolated = false,
  ) {
    this.kind = visual(e);
    this.dimensions=s;
    this.key = e.id;
    this.phase = hash(e.id) % 92;
    this.spawned = !initial;
    this.born = t;
    this.custom = !!s.source;
    this.figure = this.custom ? dynamic(e, s, onFail, isolated) : factories[e.kind](e);
    this.palette = this.custom ? [] : paintables(this.figure.root);
    this.group.add(this.figure.root);
    this.group.userData.actor = e.id;
    this.x = e.x;
    this.z = e.z;
    this.s = size(e);
    this.angle = heading(e);
    this.y = worldY(world, e);
    this.halo = glow(this.group, [0, s.height * 0.56, 0], "#ffe392", s.radius * 5.2, 0);
    const r = s.radius * (s.role === "plant" ? 1.22 : 1.18);
    this.shadow = groundShade(this.group, 0, 0, 0, r * 1.15, r, 0.47);
    scene.add(this.group);
  }
  floor(w: World, e: Entity) {
    return floorAt(w, e, this.x, this.z);
  }
  step(
    w: World,
    e: Entity,
    t: number,
    dt: number,
    shadowTime: number,
    night: number,
    wind: number,
    real: number,
    pose?: { walk: number; travel: number },
    lib?: Library,
  ) {
    const u = pose ? 1 : 1 - Math.exp(-dt * 12);
    const prev = Math.hypot(e.x - this.x, e.z - this.z);
    const resolved = prev * u;
    if (prev < 2.5) this.traveled += resolved / Math.max(0.08, this.s);
    this.drift += (Math.min((resolved / (dt || 0.016)) * 19, 1) - this.drift) * Math.min(1, dt * 6);
    if (pose) {
      this.drift = pose.walk;
      this.traveled = pose.travel;
      this.slope = 0;
    }
    this.x += (e.x - this.x) * u;
    this.z += (e.z - this.z) * u;
    const floor = this.floor(w, e);
    const act = String(attr(e, "action") || e.action);
    const jump = act === "jump" || act === "dance" ? 0.245 : 0;
    const lift =
      num(e, "y") +
      Math.abs(Math.sin(t * 6 + this.phase)) * jump +
      num(e, "bounce") * Math.sin(t * 3 + this.phase);
    const rise = ((movable(e) ? num(e, "altitude", floor + lift) : worldY(w, e)) - this.y) * u;
    if (!pose && resolved > 0.0001 && prev < 2.5 && jump === 0) {
      this.slope = cap(rise / resolved, -0.35, 0.35);
    } else if (this.drift < 0.18 || prev >= 2.5) {
      this.slope *= 1 - u;
    }
    this.y += rise;
    const growth = e.role === "plant" ? 0.19 + 0.81 * num(e, "growth", 1) : 1;
    const enter = this.spawned ? cap((real - this.born) * 2.3, 0, 1) : 1;
    this.s += (growth * size(e) - this.s) * u;
    this.group.position.set(this.x, this.y, this.z);
    const yaw = heading(e);
    this.angle += Math.atan2(Math.sin(yaw - this.angle), Math.cos(yaw - this.angle)) * u;
    this.group.rotation.y =
      this.angle + num(e, "spin") * t + (act === "dance" ? Math.sin(t * 6) * 0.56 : 0);
    this.group.scale.setScalar(
      this.s * Math.max(0.01, 1 - Math.pow(1 - enter, 3) + Math.sin(enter * Math.PI) * 0.087),
    );
    this.group.visible = visible(e);
    if (e.mounts?.parts.length && !this.mounts) this.mounts = new MountedParts(this.group);
    this.mounts?.update(w, e, this.dimensions, dt, !!pose);
    if (e.hoist && lib) {
      this.lift ??= new LiftView(this.group);
      this.lift.update(w, e, lib);
    } else if (this.lift) {
      dispose(this.lift.root);
      this.lift = undefined;
    }
    if(e.port && !this.props){
      this.props=provisions(this.group,this.dimensions.radius,this.dimensions.height);
    }
    this.props?.(e,this.drift,this.traveled);
    this.shadow.position.y = (floor + 0.013 - this.y) / this.group.scale.x;
    this.shadow.visible = e.kind !== "isle" && e.kind !== "pool" && !attr(e, "anchor");
    (this.shadow.material as T.Material).opacity = 0.45 / (1 + Math.max(0, this.y - floor) * 0.89);
    // Reuse each object's halo. A wired light follows the settled outlet,
    // even if an overlay asked it to run during an outage.
    const lampOnWing = e.mounts?.parts.some((f) => f.lamp !== undefined && f.lamp === e.port?.binding);
    const g =
      e.port?.profile.wire === "lit"
        ? e.fx.lit === true
          ? Math.max(lampOnWing ? 0.27 : 0.78, num(e, "glow"))
          : 0
        : num(e, "glow");
    this.halo.material.opacity = cap(g * 0.43, 0, 0.96);
    this.halo.visible = this.halo.material.opacity > 0;
    const c = String(attr(e, "color") || ""),
      tint = String(
        attr(e, "tint") || (!this.custom && !this.palette.some((m) => m.userData.primary) ? c : ""),
      );
    if (g) this.halo.material.color.set(c || tint || "#ffea94");
    this.figure.step?.(t, e, night, this.drift, wind, this.traveled, this.slope);
    const op = num(e, "opacity", 1);
    const mark = [c, tint, g, op].join("_");
    if (this.lastColor !== mark) {
      this.lastColor = mark;
      for (const m of this.palette) {
        const prop = m.userData;
        m.color.copy(prop.origin);
        if (prop.primary && c) m.color.set(c).offsetHSL(0, 0, prop.delta || 0);
        if (tint) m.color.lerp(new T.Color(tint), 0.79);
        m.emissive.copy(prop.lamp);
        m.emissiveIntensity = prop.strength;
        if (g) {
          m.emissive.copy(m.color);
          m.emissiveIntensity = g * 0.77;
        }
        m.opacity = op;
        if (op < 1 !== m.transparent) {
          m.transparent = op < 1;
          m.needsUpdate = true;
        }
      }
    }
    if (this.custom && this.group.visible && this.figure.repaint?.(mark) && (g || tint || op !== 1)) {
      this.figure.root.traverse((o: any) => {
        const m = o.material;
        if (!m?.isMeshStandardMaterial || m.userData.tuned === shadowTime) return;
        if (m.userData.previous && m.color.equals(m.userData.previous))
          m.color.copy(m.userData.prevBase);
        m.userData.prevBase = m.color.clone();
        if (tint) m.color.lerp(new T.Color(tint), 0.79);
        m.userData.previous = m.color.clone();
        m.userData.tuned = shadowTime;
        if (g) {
          m.emissive.copy(m.color);
          m.emissiveIntensity = g * 0.72;
        }
        if (op !== 1) {
          m.transparent = true;
          m.opacity = op;
        }
      });
    }
  }
  dispose() {
    this.figure.drop?.();
    dispose(this.group);
  }
}
