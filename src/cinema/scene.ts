import * as T from "three";
import { Actor } from "../art/figures";
import { applySnow, terrain, sea } from "../art/terrain";
import { dispose, blur, releaseRenderer } from "../art/forms";
import {
  type Entity,
  type World,
  type Library,
  one,
  visible,
  visual,
  size,
  attr,
  sky,
  heading,
  dice,
  distance,
  cap,
  isNight,
} from "../engine/types";
import { worldY } from "../engine/position";
import { ease, range, mix, frameWorld, type View, type Path, type Options, type Plan } from "./path";
import type { Take } from "./memory";

const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const angle = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const handle = (e: Entity) => e.id + "/" + visual(e);
function interpolate(a: Entity, b: Entity | undefined, u: number) {
  if (!b || u === 0) return a;
  const e = { ...a, x: mix(a.x, b.x, u), z: mix(a.z, b.z, u), fx: { ...a.fx } };
  for (const name of ["y", "altitude", "size", "growth", "glow", "opacity", "dy", "dx", "dz"]) {
    const x = attr(a, name),
      y = attr(b, name);
    if (typeof x === "number" && typeof y === "number") e.fx[name] = mix(x, y, u);
  }
  e.fx.yaw = angle(heading(a), heading(b), u);
  return e;
}

// Everything in this scene, including the guest workers, belongs to one replay.
// No stage inputs, live-world timers, model requests or shared pending creations.
export class FilmScene {
  private gl = new T.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  private scene = new T.Scene();
  private camera = new T.PerspectiveCamera(32, 16 / 9, 0.045, 155);
  private sun = new T.DirectionalLight(0xffefdc, 2.28);
  private ambient = new T.HemisphereLight(0xfffaff, 0xffdda9, 1.85);
  private rim = new T.DirectionalLight(0xffdfb9, 0.82);
  private ground: T.Group;
  private water?: ReturnType<typeof sea>;
  private actors = new Map<string, Actor>();
  private sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ color: 0xffffff }),
    112,
  );
  private dust = new T.Points(
    new T.BufferGeometry(),
    new T.PointsMaterial({
      color: 0xfff8cd,
      transparent: true,
      size: 0.073,
      map: blur(),
      depthWrite: false,
      opacity: 0.66,
    }),
  );
  private cloud = new T.Group();
  private tint = new T.Color();
  private light = new T.PointLight(0xffe79e, 0, 5);
  private pool = new T.Object3D();
  private failed = "";
  private closed = false;
  private priorTime = -1;
  private priorFrame = -2;
  private readonly seed = dice(2141);
  private readonly motes = Array.from({ length: 850 }, () => [
    this.seed(),
    this.seed(),
    this.seed(),
    this.seed(),
  ]);
  constructor(
    private take: Take,
    private path: Path,
    private lib: Library,
  ) {
    const w = take.after;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = T.PCFShadowMap;
    this.ground = terrain(w);
    this.scene.add(
      this.sun,
      this.sun.target,
      this.ambient,
      this.rim,
      this.light,
      this.sparks,
      this.dust,
      this.cloud,
      this.ground,
    );
    this.scene.background = new T.Color(0xfffeef);
    this.scene.fog = new T.FogExp2(0xfff2ce, 0.013);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1536, 1536);
    Object.assign(this.sun.shadow.camera, {
      left: -8,
      right: 8,
      top: 8,
      bottom: -8,
      near: 0.2,
      far: 38,
    });
    this.sun.shadow.bias = -0.00027;
    this.sun.shadow.normalBias = 0.019;
    this.rim.position.set(5, 6, -9);
    this.sparks.frustumCulled = false;
    this.dust.frustumCulled = false;
    this.dust.geometry.setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array(this.motes.length * 3), 3),
    );
    if (w.mode === "island") {
      this.water = sea(w.seed);
      this.scene.add(this.water.plane);
      const geo = new T.SphereGeometry(1, 16, 10);
      for (let n = 0; n < 14; n++) {
        const angle = (n * Math.PI) / 7;
        const cloud = new T.Group();
        cloud.position.set(Math.sin(angle) * 23, 2 + this.seed() * 5, Math.cos(angle) * 23);
        const m = new T.MeshBasicMaterial({
          color: 0xfff9ee,
          opacity: 0.5,
          transparent: true,
          depthWrite: false,
        });
        for (let i = -2; i <= 2; i++) {
          const puff = new T.Mesh(geo, m);
          puff.position.set(i * 1.13, Math.cos(i) * 0.57, 0);
          puff.scale.set(1.6, (1.05 + 0.4 * Math.cos(i)) * (1 + this.seed() * 0.3), 1.3);
          cloud.add(puff);
        }
        cloud.rotation.y = angle;
        this.cloud.add(cloud);
      }
    }
  }
  get canvas() {
    return this.gl.domElement;
  }
  resize(width: number, height: number) {
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.gl.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
  private actor(world: World, e: Entity) {
    const id = handle(e);
    let actor = this.actors.get(id);
    if (!actor) {
      actor = new Actor(
        world,
        e,
        this.lib[visual(e)],
        this.scene,
        0,
        true,
        (reason) => {
          this.failed = reason;
        },
        true,
      );
      actor.group.visible = false;
      this.actors.set(id, actor);
    }
    return actor;
  }
  async prepare(signal: AbortSignal) {
    const seen = new Set<string>();
    const entries: [World, Entity][] = [];
    for (const w of [
      this.take.before,
      this.take.after,
      ...this.path.frames.map((f) => frameWorld(this.take.after, f)),
    ]) {
      for (const e of w.entities)
        if (!seen.has(handle(e))) {
          seen.add(handle(e));
          entries.push([w, e]);
        }
    }
    for (let i = 0; i < entries.length; i += 4) {
      signal.throwIfAborted();
      await Promise.all(entries.slice(i, i + 4).map(([w, e]) => this.actor(w, e).figure.loaded));
      if (this.failed) throw Error(this.failed);
    }
    signal.throwIfAborted();
  }
  private weather(w: World, t: number, n: number, focus: T.Vector3) {
    const env = sky(w),
      fog = env.weather === "fog",
      snow = env.weather === "snow",
      rain = env.weather === "rain" || env.weather === "storm";
    const color = (out: T.Color, light: number, dark: number) =>
      out.set(light).lerp(this.tint.set(dark), n);
    const air = 1 - n * 0.43;
    const horizon = color(
      this.scene.background as T.Color,
      w.mode === "island" ? 0xabe8ff : 0xfff6e2,
      0x272c61,
    );
    if (fog || snow) horizon.lerp(this.tint.set(0xdceaf1), 0.7);
    const mist = this.scene.fog as T.FogExp2;
    mist.color.copy(horizon);
    mist.density = fog ? 0.067 : snow ? 0.03 : 0.012;
    this.sun.intensity = 2.24 * air * (rain ? 0.7 : 1);
    this.ambient.intensity = 1.88 * air;
    color(this.ambient.color, 0xf3fdff, 0x94aafa);
    color(this.sun.color, 0xffeee2, 0xa7b2ff);
    color(this.rim.color, 0xffdeb0, 0xf4b678);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).add(v(-7, 11, 5));
    if (this.water) {
      const u = this.water.uniforms;
      color(u.nearColor.value, 0x89ece0, 0x468495);
      color(u.farColor.value, 0x54b9ce, 0x283264);
      u.time.value = t;
      u.light.value = air;
      u.mist.value.copy(horizon);
      u.eye.value.set(this.camera.position.x - focus.x, this.camera.position.z - focus.z).normalize();
      this.camera.updateMatrixWorld();
      u.invProj.value.copy(this.camera.projectionMatrixInverse);
      u.camWorld.value.copy(this.camera.matrixWorld);
    }
    this.cloud.rotation.y = t * 0.006;
    this.cloud.children.forEach(
      (c) => (((c.children[0] as T.Mesh).material as T.Material).opacity = 0.46 * air),
    );
    const dust = this.dust,
      points = dust.geometry.getAttribute("position");
    const snowCover = snow ? 1 : 0;
    applySnow(this.ground, snowCover, n);
    for (const actor of this.actors.values()) {
      applySnow(actor.figure.root, snowCover, n);
    }
    const count = snow || rain ? 850 : 135;
    for (let i = 0; i < count; i++) {
      const [a, b, c, q] = this.motes[i];
      const y = (((b + 10 - t * (rain ? 0.51 : snow ? 0.06 : 0.013)) % 1) + 1) % 1;
      points.setXYZ(
        i,
        (a - 0.5) * 16 + Math.sin(q * 40 + t * 0.8) * 0.25,
        y * (rain || snow ? 12 : 5),
        (c - 0.5) * 16,
      );
    }
    points.needsUpdate = true;
    dust.geometry.setDrawRange(0, count);
    dust.material.size = rain ? 0.06 : snow ? 0.125 : 0.066;
    dust.material.opacity = snow ? 0.93 : rain ? 0.68 : 0.45 + n * 0.39;
    dust.material.color.set(rain ? 0xbbe4ff : snow ? 0xffffff : 0xfff3bb);
  }
  private sparkle(vw: View, point: T.Vector3, extent: number) {
    // One physical constellation in world space. At the apex only the camera moves.
    const t = vw.sceneTime;
    const unit = cap(extent, 0.6, 2.8);
    const enter = vw.show;
    const fade = vw.phase === "end" ? range((vw.zoom - 0.66) / 0.34) : 1;
    this.sparks.visible = vw.index >= 0 && fade > 0.001;
    this.light.position.copy(point).add(v(0, 0.4, 1));
    this.light.intensity = vw.index >= 0 ? 4 * (1 - enter) : 0;
    if (!this.sparks.visible) return;
    for (let i = 0; i < 112; i++) {
      const [a, b, c, q] = this.motes[i];
      const r = (0.45 + q * 0.86) * unit * (0.33 + 0.67 * enter),
        theta = a * Math.PI * 2 + t * 0.45;
      const h = (b - 0.43) * unit * 1.85 * enter;
      this.pool.position.set(
        point.x + Math.cos(theta) * r,
        point.y + h + 0.13 * Math.sin(c * 40 + t * 2),
        point.z + Math.sin(theta) * r,
      );
      const s = unit * (0.005 + 0.022 * c) * (0.86 + 0.3 * Math.sin(t * 3 + q * 39)) * fade;
      this.pool.scale.set(s, s * (1.45 + q), s);
      this.pool.rotation.set(c, t * 0.26 + q * 6, q - 0.3);
      this.pool.updateMatrix();
      this.sparks.setMatrixAt(i, this.pool.matrix);
      this.sparks.setColorAt(i, this.tint.set(i % 4 ? 0xfffee3 : 0xffdc68));
    }
    this.sparks.instanceMatrix.needsUpdate = true;
    if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true;
  }
  private frame(view: View) {
    if (view.index < 0) return this.take.before;
    const n = Math.floor(view.index),
      f = this.path.frames[n],
      b = this.path.frames[n + 1];
    const world = frameWorld(this.take.after, f);
    if (b)
      world.entities = f.entities.map((a) =>
        interpolate(
          a,
          b.entities.find((e) => e.id === a.id),
          view.index - n,
        ),
      );
    return world;
  }
  async draw(view: View, plan: Plan, options: Options) {
    if (this.closed) return;
    const w = this.frame(view),
      t = view.sceneTime;
    const n = isNight(w.minute) ? 1 : 0;
    const hero =
      one(w, plan.focus) ??
      one(this.take.after, plan.focus) ??
      one(this.take.before, plan.focus) ??
      one(w, "guji")!;
    const spec = this.lib[visual(hero)],
      s = size(hero),
      height = s * spec.height;
    const base = worldY(w, hero);
    const point = v(hero.x, base + height * 0.48, hero.z);
    const group = point.clone();
    let groupHeight = height,
      groupWidth = spec.radius * 2 * s;
    // Frame a rider and its moving support as one silhouette. This uses heights,
    // horizontal proximity and animated motion, never a name or a scene label.
    for (const e of w.entities) {
      if (e.id === hero.id || !visible(e) || e.kind === "isle" || attr(e, "anchor") === hero.id)
        continue;
      const model = this.lib[visual(e)],
        dep = distance(hero, e),
        bottom = worldY(w, e),
        h = model.height * size(e);
      if (dep > model.radius * size(e) + 0.15 || h < 0.33 || bottom > base - 0.22 || bottom < 1.0)
        continue;
      const contact = 1 - ease(range(Math.abs(base - bottom - h), 0.18, 1.1));
      const near = 1 - ease(range(dep, model.radius * size(e) * 0.55, model.radius * size(e) + 0.15));
      const k = contact * near;
      if (!k) continue;
      group.lerp(v((hero.x + e.x) * 0.5, (base + height + bottom) * 0.5, (hero.z + e.z) * 0.5), k);
      groupHeight = mix(height, base + height - bottom, k);
      groupWidth = Math.max(groupWidth, model.radius * size(e) * 2 * k);
    }
    const focusBefore = one(this.take.before, "guji")!;
    const previous = one(this.take.before, plan.focus);
    const near = v(focusBefore.x, worldY(this.take.before, focusBefore) + 0.62, focusBefore.z);
    // Frame both the speaker and a nearby airborne partner in the opening shot.
    const lead = this.take.before.entities
      .filter((a) => visible(a) && distance(a, focusBefore) < 6 && worldY(this.take.before, a) > 1.1)
      .sort((a, b) => worldY(this.take.before, b) - worldY(this.take.before, a))[0];
    const partner = previous && previous !== focusBefore ? previous : lead;
    if (partner) {
      const mid =
        worldY(this.take.before, partner) + this.lib[visual(partner)].height * size(partner) * 0.55;
      near.lerp(v(partner.x, mid, partner.z), previous && previous !== focusBefore ? 0.61 : 0.43);
    }
    const focus = near.clone().lerp(group, view.index < 0 ? ease(view.execute) : 1);
    const wide = plan.wide || options.style === "wide";
    const same = t === this.priorTime && this.priorFrame === view.index;
    if (!same) {
      for (const a of this.actors.values()) a.group.visible = false;
      const pending = [];
      for (const e of w.entities) {
        if (!visible(e)) continue;
        const a = this.actor(w, e);
        const i = Math.max(0, Math.floor(view.index));
        const row = this.path.frames[i],
          next = this.path.frames[i + 1];
        const dist = row?.travel[e.id] ?? 0;
        const travel = view.index < 0 ? 0 : mix(dist, next?.travel[e.id] ?? dist, view.index - i);
        const velocity = (next?.travel[e.id] ?? dist) - (this.path.frames[i - 1]?.travel[e.id] ?? dist);
        a.step(
          w,
          e,
          t,
          1 / 30,
          t,
          n,
          sky(w).wind,
          t,
          {
            walk: view.index < 0 ? 0 : cap(velocity * 17, 0, 1),
            travel,
          },
          this.lib,
        );
        const old = one(this.take.before, e.id);
        if (view.index >= 0 && (!old || visual(old) !== visual(e))) {
          const emerge = 1 - (1 - view.show) ** 3 + 0.083 * Math.sin(view.show * Math.PI);
          a.group.scale.multiplyScalar(Math.max(0.003, emerge));
        }
        const done = a.figure.painted?.();
        if (done) pending.push(done);
      }
      this.priorTime = t;
      this.priorFrame = view.index;
      if (pending.length) await Promise.all(pending);
    }
    if (this.closed) return;
    if (this.failed) throw Error(this.failed);
    // Use world units, a real perspective lens and a level horizon throughout the move.
    const aspect = this.camera.aspect;
    const diameter = Math.max(0.7, groupHeight, groupWidth / Math.min(1.25, aspect));
    const zoom = wide ? view.zoom * 0.35 : view.zoom;
    const establish = (w.mode === "blank" ? 5.2 : 7.45) * Math.max(1, 0.9 / aspect);
    const closer = Math.max(1.65, diameter * (options.vertical ? 2.04 : 1.66));
    const field = mix(Math.max(establish, closer), closer, zoom);
    const distanceTo = field / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const anchor = one(this.take.after, plan.focus) ?? hero;
    const turn =
      options.style === "orbit"
        ? Math.PI * 2 * (view.orbit - Math.sin(2 * Math.PI * view.orbit) * 0.123)
        : 0;
    const front = heading(anchor);
    const openYaw = previous && previous !== focusBefore ? -0.39 : lead ? 0.61 : 0.38;
    const yaw =
      mix(openYaw, 0.38, ease(range(zoom, 0.06, 0.62))) +
      angle(0, front, 1) * ease(range(zoom, 0, 0.73)) -
      0.43 * zoom +
      turn +
      0.12 * Math.sin(t * 0.43);
    const orbitArc = Math.sin(Math.PI * view.orbit) ** 2;
    const pitch =
      mix(lead ? 0.46 : 0.62, 0.228, zoom) +
      0.09 * Math.sin(view.orbit * Math.PI * 2) +
      orbitArc * mix(0.22, 0.69, range(base, 1, 6));
    focus.y -= field * mix(lead ? 0.018 : 0.046, 0.027, ease(view.execute));
    this.camera.position
      .set(
        Math.sin(yaw) * Math.cos(pitch) * distanceTo,
        Math.sin(pitch) * distanceTo,
        Math.cos(yaw) * Math.cos(pitch) * distanceTo,
      )
      .add(focus);
    this.camera.lookAt(focus);
    // Remove foreground occluders in the portrait pass only; never edit game properties.
    const ray = this.camera.position.clone().sub(point).normalize();
    for (const e of w.entities) {
      const a = this.actors.get(handle(e));
      if (!a || !visible(e)) continue;
      a.group.visible = true;
      if (
        e.id === hero.id ||
        wide ||
        attr(e, "anchor") === hero.id ||
        attr(hero, "anchor") === e.id ||
        zoom < 0.35 ||
        e.kind === "isle" ||
        distance(e, hero) < this.lib[visual(e)].radius * size(e) * 0.66
      )
        continue;
      const sh = this.lib[visual(e)],
        r = sh.radius * size(e);
      const q = v(e.x, a.y, e.z).sub(point);
      const depth = (ray.x * q.x + ray.z * q.z) / Math.hypot(ray.x, ray.z);
      const offset = Math.abs(q.x * ray.z - q.z * ray.x) / Math.hypot(ray.x, ray.z);
      if (
        depth > Math.max(0.26, r * 0.5) &&
        depth < distanceTo + r &&
        offset < r + diameter * 0.24 &&
        q.y + sh.height * size(e) > Math.tan(pitch) * depth - diameter * 0.29 &&
        distance(e, hero) > r * 0.55
      )
        a.group.visible = false;
    }
    this.weather(w, t, n, focus);
    this.sparkle(view, point, Math.max(height * 0.8, s * spec.radius));
    this.gl.render(this.scene, this.camera);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    for (const a of this.actors.values()) a.dispose();
    this.actors.clear();
    this.sun.shadow.dispose();
    this.sparks.dispose();
    dispose(this.scene);
    releaseRenderer(this.gl);
  }
}
