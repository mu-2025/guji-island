import * as T from "three";
import { IslandBatches } from "./batches";
import { canSuspendScene, FrameRate } from "./frame-rate";
import { AdaptiveQuality, pixelRatioFor, Quality, QUALITY_PRESETS, type QualityLevel } from "./quality";
import { overview } from "./framing";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  type Entity,
  type World,
  cap,
  size,
  dice,
  one,
  sky,
  visible,
  heading,
  visual,
} from "../engine/types";
import { Drag, type DragBindings } from "./drag";
import { floorAt, lift, worldY } from "../engine/position";
import { travelMode } from "../engine/living/groups";
import { movable } from "../engine/types";
import { Actor, dropDrafts } from "./figures";
import { bake, blur, dispose, releaseRenderer, glow, hoop, oval, part, TAU } from "./forms";
import { applySnow, sea, terrain } from "./terrain";
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
function mix(out: T.Color, dark: number, warm: number, c1: string, c2: string, c3: string) {
  out.set(c1).lerp(new T.Color(c2), warm).lerp(new T.Color(c3), dark);
  return out;
}
export type Pin = {
  id: string;
  x: number;
  y: number;
  floor: number;
  lift: number;
  scale: number;
};
type Bindings = DragBindings & {
  onLightning?: () => void;
  waitingForEntry?: () => boolean;
  covered?: () => boolean;
  onFirstScene?: (complete: boolean) => void;
  onSlow: () => boolean;
  quality: () => Quality;
  onQuality?: (level: QualityLevel) => void;
  selected: () => string | undefined;
  speed: () => number;
  onError: (s: string, id?: string, frame?: import("../repair/types").FailedFrame) => void;
  highlight?: () => string | undefined;
  project: (pin?: Pin) => void;
};
export class Stage {
  scene = new T.Scene();
  camera = new T.OrthographicCamera(-9, 9, 5, -5, 0.08, 129);
  gl: T.WebGLRenderer;
  controls: OrbitControls;
  ro: ResizeObserver;
  actors = new Map<string, Actor>();
  key?: string;
  ground?: T.Group;
  water?: ReturnType<typeof sea>;
  sun = new T.DirectionalLight("#ffffee", 2.38);
  hemi = new T.HemisphereLight("#fffaff", "#ffdfba", 1.73);
  rim = new T.DirectionalLight("#ffe6b2", 0.69);
  light = new T.PointLight("#ffbc4d", 0, 4);
  drag: Drag;
  private guide = new T.Line(
    new T.BufferGeometry().setFromPoints([v(0, 0, 0), v(0, 1, 0)]),
    new T.LineBasicMaterial({ color: 0xfff7ad, depthTest: false, transparent: true, opacity: 0.94 }),
  );
  marker: T.Mesh;
  private width = 1;
  private height = 1;
  private frame = 0;
  private arrival: "initial" | "loading" | "draw" | "done" = "initial";
  private batches = new IslandBatches();
  private rate = new FrameRate();
  private quality: Quality = Quality.Auto;
  private level: QualityLevel = Quality.High;
  private adaptive = new AdaptiveQuality();
  private prev = 0;
  private resuming = false;
  private anim = 0;
  private boot = 0;
  private jump = 0;
  private target?: T.Vector3;
  private followId?: string;
  private fit = true;
  private center = new T.Vector3(0, 0.78, 0);
  private expanded = false;
  private azimuth?: number;
  private stopFollow = () => {
    this.target = undefined;
    this.nextZoom = undefined;
    this.azimuth = undefined;
    this.followId = undefined;
  };
  private nextZoom?: number;
  private phase = -1;
  private clouds = new T.Group();
  private particles: T.Points;
  private motes: T.Points;
  private flakes: Float32Array;
  private moths: Float32Array;
  private rain: T.LineSegments<T.BufferGeometry, T.LineBasicMaterial>;
  private flashLight = 0;
  private snow = 0;
  private wind = 0;
  private hidden = false;
  private revealFx: {
    o: T.Sprite;
    t: number;
    x: number;
    y: number;
    z: number;
    a: number;
  }[] = [];
  constructor(
    private canvas: HTMLCanvasElement,
    private ui: Bindings,
  ) {
    const gl = (this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    }));
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = T.PCFShadowMap;
    this.scene.background = new T.Color("#43bad1");
    this.scene.add(this.sun, this.hemi, this.rim, this.light, this.clouds);
    this.sun.position.set(-5, 10, 5);
    this.rim.position.set(4.3, 4.8, -7);
    this.sun.castShadow = true;
    const shadow = this.sun.shadow;
    Object.assign(shadow.camera, {
      left: -8,
      right: 8,
      top: 8,
      bottom: -8,
      near: 0.3,
      far: 26,
    });
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.00032;
    shadow.normalBias = 0.018;
    shadow.radius = 2.2;
    this.setQuality(this.ui.quality());
    this.camera.position.set(0.75, 12.26, 16.5);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 0.78, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.096;
    this.controls.minZoom = 0.19;
    this.controls.maxZoom = 3.9;
    this.controls.maxPolarAngle = 1.32;
    this.controls.minPolarAngle = 0.16;
    this.controls.screenSpacePanning = false;
    this.controls.update();
    this.controls.saveState();
    this.controls.addEventListener("start", this.stopFollow);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.marker = hoop(
      this.scene,
      new T.MeshBasicMaterial({
        color: "#fff7b6",
        transparent: true,
        opacity: 0.99,
        depthTest: true,
      }),
      [0, 0.7, 0],
      1,
      0.035,
      [Math.PI / 2, 0, 0],
      44,
    );
    this.marker.castShadow = false;
    this.guide.visible = false;
    this.guide.renderOrder = 20;
    this.scene.add(this.guide);
    this.drag = new Drag(canvas, this.camera, this.actors, this.ui, () => {
      this.manual();
      this.stopFollow();
    });
    const rng = dice(87531);
    this.flakes = new Float32Array(1250 * 3);
    this.moths = new Float32Array(116 * 3);
    for (let i = 0; i < this.flakes.length; i++) this.flakes[i] = (rng() - 0.5) * 19;
    for (let i = 0; i < this.moths.length; i++) this.moths[i] = (rng() - 0.5) * 14.5;
    const streaks = new T.BufferGeometry();
    streaks.setAttribute("position", new T.BufferAttribute(new Float32Array(660 * 6), 3));
    this.rain = new T.LineSegments(
      streaks,
      new T.LineBasicMaterial({
        color: "#f4fcff",
        opacity: 0.59,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
    this.particles = this.dust(this.flakes, 0.05, "#ffffff", 0.66);
    this.motes = this.dust(this.moths, 0.12, "#ffea96", 0.58);
    (this.motes.material as T.PointsMaterial).blending = T.AdditiveBlending;
    // Low banks of soft drifting clouds frame the play area. They never participate in simulation.
    for (let i = 0; i < 12; i++) {
      const cl = part(this.clouds),
        bank = part(cl);
      const a = ((i + 0.3) * TAU) / 12,
        r = 10 + rng() * 5;
      cl.position.set(Math.cos(a) * r, 1.2 + rng() * 2.8, Math.sin(a) * r);
      cl.rotation.y = rng() * TAU;
      for (let j = 0; j < 7; j++) {
        const h = 0.36 + rng() * 0.77;
        oval(
          bank,
          "#fffaff",
          [(j - 3) * 0.52, h * 0.48, 0.66 * rng()],
          [h * 1.32, h * 0.75, h],
          [0, 0, 0],
          11,
        );
      }
      const form = bake(bank, false)!;
      form.material.transparent = true;
      form.material.depthWrite = false;
      form.material.opacity = 0.64;
      form.receiveShadow = false;
    }
    canvas.addEventListener("webglcontextlost", this.lost);
    canvas.addEventListener("webglcontextrestored", this.restored);
    document.addEventListener("visibilitychange", this.visibility);
    this.visibility();
  }
  get qualityLevel() {
    return this.level;
  }
  snapshot() {
    if (this.hidden || !this.canvas.dataset.painted || !this.canvas.width || !this.canvas.height)
      return;
    const copy = document.createElement("canvas");
    copy.width = this.canvas.width;
    copy.height = this.canvas.height;
    const ctx = copy.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(this.canvas, 0, 0);
    return copy;
  }
  setQuality(quality: Quality) {
    this.quality = quality;
    this.level = quality === Quality.Auto ? Quality.High : quality;
    this.rate.reset();
    this.adaptive.reset(this.level);
    this.applyQuality();
  }
  private applyQuality() {
    const preset = QUALITY_PRESETS[this.level];
    const ratio = pixelRatioFor(this.level, window.devicePixelRatio);
    if (this.gl.getPixelRatio() !== ratio) {
      this.gl.setPixelRatio(ratio);
      this.gl.setSize(this.width, this.height, false);
    }
    const shadow = this.sun.shadow;
    if (shadow.mapSize.x !== preset.shadowMap) {
      shadow.mapSize.set(preset.shadowMap, preset.shadowMap);
      shadow.map?.dispose();
      shadow.map = null;
    }
  }
  private autoQuality = (fps: number) => {
    if (this.quality !== Quality.Auto) return;
    const next = this.adaptive.sample(fps);
    if (!next || next === this.level) return;
    this.level = next;
    this.applyQuality();
    this.ui.onQuality?.(next);
  };
  private dust(a: Float32Array, size: number, color: string, opacity: number) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(a, 3));
    const o = new T.Points(
      g,
      new T.PointsMaterial({
        map: blur(),
        color,
        size: size * 54,
        opacity,
        depthWrite: false,
        transparent: true,
        sizeAttenuation: false,
      }),
    );
    o.frustumCulled = false;
    this.scene.add(o);
    return o;
  }
  private resize() {
    const landscape = this.width / this.height >= 0.9;
    const w = (this.width = Math.max(1, this.canvas.clientWidth)),
      h = (this.height = Math.max(1, this.canvas.clientHeight)),
      wide = w / h;
    const vh = Math.max(h <= 520 ? 12.36 : 11.12, 12.55 / wide);
    this.camera.top = vh / 2;
    this.camera.bottom = -vh / 2;
    this.camera.left = (-vh / 2) * wide;
    this.camera.right = -this.camera.left;
    this.camera.updateProjectionMatrix();
    this.gl.setSize(w, h, false);
    if (this.fit && this.expanded && landscape !== wide >= 0.9) this.home();
  }
  private lost = (e: Event) => {
    e.preventDefault();
    this.drag.cancel();
    this.hidden = true;
    this.ui.onError("绘制暂时中断，存档已保留。请稍候或刷新。");
  };
  private restored = () => (this.hidden = false);
  private manual = () => {
    this.fit = false;
  };
  home = () => {
    this.stopFollow();
    this.fit = true;
    this.controls.reset();
    const frame = overview(this.ui.world(), this.ui.catalog(), this.width / this.height);
    this.expanded = !!frame;
    this.center.set(frame?.x ?? 0, 0.78, frame?.z ?? 0);
    if (frame) {
      const off = this.camera.position.clone().sub(this.controls.target);
      const reach = Math.hypot(off.x, off.z);
      this.controls.target.copy(this.center);
      this.camera.position
        .set(Math.sin(frame.yaw) * reach, off.y, Math.cos(frame.yaw) * reach)
        .add(this.center);
    }
    this.controls.update();
  };
  zoom = (k: number) => {
    this.manual();
    this.nextZoom = cap((this.nextZoom ?? this.camera.zoom) * k, 0.4, 3.65);
  };
  focus = (id: string, close = true) => {
    const e = one(this.ui.world(), id);
    if (!e) return;
    const a = this.actors.get(id);
    const level = (a?.y ?? 0.6) + this.ui.catalog()[visual(e)].height * (a?.s ?? 1) * 0.54;
    this.fit = false;
    this.target = v(e.x, level, e.z);
    if (close) {
      this.followId = id;
      if (travelMode(e.data) && e.data.groupId) {
        const count = this.ui
          .world()
          .entities.filter((q) => q.data.groupId === e.data.groupId && visible(q)).length;
        this.nextZoom = cap(
          Math.min(this.camera.right * 2, this.camera.top * 3) /
            Math.max(6.65, Math.sqrt(count) * size(e) * 4.1),
          0.8,
          3.2,
        );
        return;
      }
      // Prefer a readable face and a clear line of sight through the canopy.
      const creatures = ["companion", "walker", "wing"].includes(e.role);
      const front = heading(e);
      const current = this.controls.getAzimuthalAngle();
      let best = Infinity;
      for (let j = 0; j < 24; j++) {
        const angle = (j * TAU) / 24,
          s = Math.sin(angle),
          c = Math.cos(angle);
        let cost =
          1 - Math.cos(current - angle) + (creatures ? 1.85 : 1.2) * (1 - Math.cos(front - angle));
        for (const other of this.actors.values()) {
          if (
            !other.group.visible ||
            other.key === id ||
            one(this.ui.world(), other.key)?.fx.anchor === id
          )
            continue;
          const spec = this.ui.catalog()[other.kind];
          const dx = other.x - e.x,
            dz = other.z - e.z;
          const depth = dx * s + dz * c,
            across = Math.abs(dx * c - dz * s);
          const width = spec.radius * other.s + 0.23;
          if (
            depth > 0 &&
            across < width &&
            other.y + spec.height * other.s > level + depth * 0.59 - 0.38
          )
            cost += 5 + 3 * (1 - across / width);
        }
        if (cost < best) {
          best = cost;
          this.azimuth = angle;
        }
      }
    }
    if (close)
      this.nextZoom = Math.max(
        1.22,
        Math.min(2.22, 3.95 / (this.ui.catalog()[visual(e)].height * (a?.s ?? 1))),
      );
  };
  flash = (id: string) => {
    const a = this.actors.get(id);
    if (!a) return;
    for (let i = 0; i < 14; i++) {
      const o = glow(this.scene, [a.x, a.y + 0.3, a.z], i % 2 ? "#ffe048" : "#fffcca", 0.25, 0.95);
      this.revealFx.push({
        o,
        t: this.boot + i * 0.024,
        x: a.x,
        y: a.y + 0.4,
        z: a.z,
        a: i * 2.4,
      });
    }
  };
  private resetWorld(w: World, id: string) {
    this.key = id;
    this.phase = -1;
    if (this.ground) dispose(this.ground);
    if (this.water) {
      dispose(this.water.plane);
      this.water = undefined;
    }
    if (w.mode === "island") {
      this.water = sea(w.seed);
      this.scene.add(this.water.plane);
    }
    this.ground = terrain(w);
    this.scene.add(this.ground);
    this.snow = sky(w).weather === "snow" ? 1 : 0;
    this.flashLight = 0;
    applySnow(this.ground, this.snow, 0);
    for (const m of this.actors.values()) m.dispose();
    this.actors.clear();
    this.home();
    this.camera.zoom = w.mode === "blank" ? 1.5 : 1;
    this.camera.updateProjectionMatrix();
    this.anim = 0;
  }
  private lighting(w: World, dt: number) {
    const h = (w.minute % 1440) / 60;
    const day = Math.cos(((h - 12.52) / 24) * TAU);
    const dusk = 1 - T.MathUtils.smoothstep(Math.abs(day), 0.035, 0.49);
    const air = sky(w),
      over =
        air.weather === "storm"
          ? 0.52
          : air.weather === "rain"
            ? 0.29
            : air.weather === "fog" || air.weather === "snow"
              ? 0.14
              : 0;
    const target = 1 - T.MathUtils.smoothstep(day, -0.25, 0.18);
    if (this.phase < 0) this.phase = target;
    const n = (this.phase += (target - this.phase) * Math.min(dt * 4, 1));
    mix(this.hemi.color, n, dusk, "#fffdfb", "#ffcec2", "#9cb5ff");
    mix(this.hemi.groundColor, n, dusk, "#fff3da", "#ffb994", "#9ba1d7");
    this.hemi.intensity = (1.61 - 0.7 * n) * (1 - over * 0.21);
    this.sun.intensity = (2.33 - n * 1.59) * (1 - over * 1.38);
    const snowTarget = air.weather === "snow" ? 1 : 0;
    const snowRate = snowTarget > this.snow ? 0.28 : 0.2;
    this.snow += (snowTarget - this.snow) * Math.min(dt * snowRate, 1);
    if (Math.abs(snowTarget - this.snow) < 0.001) this.snow = snowTarget;
    applySnow(this.ground, this.snow, n);
    for (const actor of this.actors.values()) {
      applySnow(actor.figure.root, this.snow, n);
    }
    if (
      air.weather === "storm" &&
      this.ui.speed() &&
      Math.cos(this.anim * 1.13 + Math.sin(this.anim * 0.27)) > 0.997
    ) {
      if (this.flashLight < 0.1) this.ui.onLightning?.();
      this.flashLight = 0.53;
    }
    this.hemi.intensity += this.flashLight;
    this.flashLight *= Math.exp(-5 * dt);
    mix(this.sun.color, n, dusk, "#fff9e0", "#ffb96d", "#89adff");
    this.rim.intensity = 0.69 + dusk * 0.48 + n * 0.28;
    mix(this.rim.color, n, dusk, "#fff7ce", "#ff865c", "#94afff");
    const home = w.entities.find((e) => e.role === "shelter" && visible(e));
    this.light.intensity = home && attrLight(home) ? n * 3.4 : 0;
    this.light.position.set(home?.x || 0, 1.54, (home?.z ?? 0) + 1.26);
    if (this.water) {
      const u = this.water.uniforms;
      const storm = new T.Color("#587b97");
      mix(u.nearColor.value, n, dusk, "#86ecdb", "#ffc980", "#458baa").lerp(storm, over);
      mix(u.farColor.value, n, dusk, "#43bad1", "#bd8ac2", "#263f75").lerp(storm, over * 0.73);
      mix(u.mist.value, n, dusk, "#c9f7ec", "#ffdab4", "#435182").lerp(storm, over);
      u.eye.value
        .set(
          this.camera.position.x - this.controls.target.x,
          this.camera.position.z - this.controls.target.z,
        )
        .normalize();
      u.light.value = 1 - n * 0.72 - over * 0.1;
      u.time.value = this.anim;
      // 缩小时海面外的区域与远处海水同色，避免露出黑色清屏色。
      (this.scene.background as T.Color).copy(u.farColor.value).lerp(u.nearColor.value, 0.15);
    } else {
      mix(this.scene.background as T.Color, n, dusk, "#fff6e2", "#ffd9b0", "#272c61");
    }
    const fog = air.weather === "fog" ? 0.43 : over * 0.23;
    if (fog > 0.01) {
      const m = (this.scene.fog ??= new T.Fog(0xe1eff9, 12, 38));
      mix(m.color, n, dusk, "#efffff", "#ffe0bc", "#495487");
      if (m instanceof T.Fog) {
        m.near = 15 - 7 * fog;
        m.far = 72 - fog * 81;
      }
    } else this.scene.fog = null;
    this.wind += (air.wind - this.wind) * Math.min(1, dt * 2);
    return n;
  }
  private effects(w: World, _dt: number, n: number) {
    const t = this.anim,
      weather = sky(w).weather,
      rain = weather === "rain" || weather === "storm";
    this.rain.visible = rain;
    if (rain) {
      const drop = this.rain.geometry.getAttribute("position");
      const storm = weather === "storm";
      this.rain.material.opacity = storm ? 0.51 : 0.38;
      for (let i = 0; i < drop.count / 2; i++) {
        const j = i * 3;
        const y = 11 - ((100 + this.flakes[j + 1] + t * (storm ? 11 : 8.13)) % 11);
        const len = (storm ? 0.32 : 0.21) * (1 + this.flakes[j + 1] * 0.032);
        const x = this.flakes[j] + y * this.wind * 0.18,
          z = this.flakes[j + 2];
        drop.setXYZ(i * 2, x, y, z);
        drop.setXYZ(i * 2 + 1, x - len * this.wind * 0.18, y - len, z);
      }
      drop.needsUpdate = true;
    }
    this.particles.visible = weather === "snow";
    if (this.particles.visible) {
      const a = this.particles.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const j = 3 * i,
          h = 11 - ((100 + this.flakes[j + 1] + t * (rain ? 10 : 1.12)) % 11);
        a.setXYZ(
          i,
          this.flakes[j] + (rain ? 0.18 * h : Math.cos(t + i) * 0.6) * this.wind,
          h,
          this.flakes[j + 2],
        );
      }
      a.needsUpdate = true;
      (this.particles.material as T.PointsMaterial).size = rain ? 5.8 : 11.8;
    }
    this.motes.visible = w.mode === "island" && !this.particles.visible;
    if (this.motes.visible) {
      const a = this.motes.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const j = 3 * i;
        a.setXYZ(
          i,
          this.moths[j] + 0.71 * Math.sin(t * 0.34 + i),
          1.59 + Math.sin(t * 0.96 + i) * 0.53 + this.moths[j + 1] * 0.12,
          this.moths[j + 2] + Math.cos(t * 0.67 + i),
        );
      }
      a.needsUpdate = true;
      const m = this.motes.material as T.PointsMaterial;
      m.opacity = 0.2 + 0.78 * n;
      m.size = 5 + 12 * n;
    }
    this.clouds.visible = w.mode === "island";
    this.clouds.rotation.y = t * 0.005;
    const direction = this.camera.position.clone().sub(this.controls.target);
    for (const cl of this.clouds.children) {
      const world = cl.getWorldPosition(new T.Vector3());
      cl.visible =
        world.x * direction.x + world.z * direction.z < 3 &&
        (!this.expanded ||
          !w.entities.some(
            (e) =>
              Math.hypot(e.x - world.x, e.z - world.z) <
              3.5 + this.ui.catalog()[e.visual ?? e.kind].radius * size(e),
          ));
      const m = (cl.children[0].children[0] as T.Mesh).material as T.MeshStandardMaterial;
      m.opacity = 0.78 - 0.34 * n;
    }
    this.revealFx = this.revealFx.filter((f) => {
      const k = this.boot - f.t;
      if (k > 1.05) {
        dispose(f.o);
        return false;
      }
      f.o.visible = k >= 0;
      f.o.material.opacity = (1 - Math.max(0, k)) * 0.98;
      f.o.position.set(
        f.x + Math.cos(f.a) * (0.22 + k),
        f.y + 1.5 * k + Math.sin(k * 2.8) * 0.63,
        f.z + Math.sin(f.a) * (0.22 + k),
      );
      return true;
    });
  }
  // Adjust the default view to the live bounds, not to any specific kind of actor.
  // Never fight manual orbit, camera tracking or a user-chosen zoom level.
  private fitWorld(w: World, first: boolean) {
    const up = v(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const right = v(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const lib = this.ui.catalog();
    const garden = w.mode === "island";
    const origin = v(0, 0.78, 0).sub(this.center);
    let hi = origin.dot(up) + (garden ? 3.85 : 0),
      lo = origin.dot(up) - (garden ? 3.75 : 0),
      extent = Math.abs(origin.dot(right)) + (garden ? 5.48 : 0);
    for (const a of this.actors.values()) {
      if (!a.group.visible) continue;
      const shape = lib[a.kind],
        foot = v(a.x, a.y, a.z).sub(this.center);
      const r = shape.radius * a.s;
      const slide = foot.dot(up);
      const radius = r * Math.sqrt(1 - up.y * up.y);
      hi = Math.max(hi, slide + shape.height * a.s * up.y + radius * 0.67);
      lo = Math.min(lo, slide - radius * 0.73);
      extent = Math.max(extent, Math.abs(foot.dot(right)) + r);
    }
    const room = this.camera.top;
    const extra = this.height <= 530;
    const top = extra ? 0.67 : 0.75,
      base = extra ? 0.53 : 0.67;
    const scale = cap(
      Math.min(
        garden ? 1 : 1.52,
        (this.camera.right * (this.expanded && this.width > 650 ? 0.846 : 0.912)) / (extent + 0.12),
        (room * (top + base)) / (hi - lo + 0.32),
      ),
      0.19,
      2.3,
    );
    const target = cap(0, hi + 0.12 - (room * top) / scale, lo - 0.12 + (room * base) / scale);
    const y = 0.78 + target / Math.max(0.33, up.y);
    const k = first ? 1 : 1 - Math.exp(-0.18);
    const adj = (y - this.controls.target.y) * k;
    if (Math.abs(adj) > 0.0004) {
      this.controls.target.y += adj;
      this.camera.position.y += adj;
    }
    if (Math.abs(scale - this.camera.zoom) > 0.001) {
      this.camera.zoom += (scale - this.camera.zoom) * k;
      this.camera.updateProjectionMatrix();
    }
  }
  // Keep decorative vegetation out of constructed surfaces. This changes neither
  // the player's objects nor the simulation. Check geometry, not asset labels.
  private nextSceneryCheck = 0;
  private refreshScenery(w: World, now: number) {
    if (!this.ground || now < this.nextSceneryCheck) return;
    this.nextSceneryCheck = now + 500;
    // Use the same world-space spheres as Mesh.raycast to reject whole creations
    // before testing individual parts. Recompute after motion and deformation.
    const targets: { bounds: T.Box3; meshes: T.Mesh[] }[] = [];
    const sphere = new T.Sphere();
    const corner = new T.Vector3();
    for (const e of w.entities) {
      const a = this.actors.get(e.id);
      if (!a?.custom || !a.group.visible || (e.role !== "object" && e.role !== "shelter")) continue;
      a.group.updateMatrixWorld(true);
      const bounds = new T.Box3();
      const meshes: T.Mesh[] = [];
      a.figure.root.traverseVisible((o) => {
        if (!(o instanceof T.Mesh) || o.material.opacity <= 0.4) return;
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
        bounds.expandByPoint(corner.copy(sphere.center).addScalar(sphere.radius));
        bounds.expandByPoint(corner.copy(sphere.center).subScalar(sphere.radius));
        meshes.push(o);
      });
      if (meshes.length) targets.push({ bounds, meshes });
    }
    const ray = new T.Raycaster(v(0, 0, 0), v(0, -1, 0), 0, 0.78);
    const drifts = this.ground.userData.snowDrifts as T.Group | undefined;
    const decorative: T.Object3D[] = [];
    for (const clump of this.ground.children) if (clump.userData.scenery) decorative.push(clump);
    if (drifts) decorative.push(...drifts.children);
    for (const clump of decorative) {
      const pos = clump.position;
      clump.visible =
        !targets.length ||
        ![0, -0.33, 0.33].some((dx) => {
          ray.ray.origin.set(pos.x + dx, pos.y + 0.57, pos.z);
          return targets.some(
            ({ bounds, meshes }) =>
              ray.ray.intersectsBox(bounds) && ray.intersectObjects(meshes, false).length > 0,
          );
        });
    }
  }
  private visibility = () => {
    cancelAnimationFrame(this.frame);
    this.rate.reset();
    this.adaptive.clear();
    this.prev = performance.now();
    if (!document.hidden) this.frame = requestAnimationFrame(this.tick);
  };
  private tick = (now: number) => {
    if (document.hidden) return;
    this.frame = requestAnimationFrame(this.tick);
    if (canSuspendScene(!!this.ui.covered?.(), !!this.ui.onFirstScene, this.arrival === "done")) {
      this.resuming = true;
      this.prev = now;
      return;
    }
    if (this.arrival === "done" && this.ui.waitingForEntry?.()) {
      this.prev = now;
      return;
    }
    if (this.hidden || (!this.resuming && now - this.prev < 20)) return;
    const resume = this.resuming;
    this.resuming = false;
    const dt = Math.max(0, Math.min(0.1, (now - this.prev) * 0.001));
    this.prev = now;
    this.boot += dt;
    const live = this.ui.world();
    const w = this.drag.preview ?? live,
      lib = this.ui.catalog();
    const k = w.mode + ":" + w.seed + ":" + this.jump;
    const init = this.key !== k;
    if (init) this.resetWorld(w, k);
    const speed = this.ui.speed();
    if (speed) this.anim += dt * Math.min(Math.sqrt(speed), 3);
    const n = this.lighting(w, dt);
    const ids = new Set(w.entities.map((e) => e.id));
    for (const [id, a] of this.actors)
      if (!ids.has(id)) {
        a.dispose();
        this.actors.delete(id);
      }
    for (const e of w.entities) {
      let a = this.actors.get(e.id);
      if (!a || a.kind !== visual(e)) {
        a?.dispose();
        a = new Actor(w, e, lib[visual(e)], this.scene, this.boot, init, (msg, frame) =>
          this.ui.onError(msg, e.id, frame),
        );
        this.actors.set(e.id, a);
        applySnow(a.figure.root, this.snow, n);
        if (!init) this.flash(e.id);
      }
      if (this.drag.preview) {
        const orig = one(live, e.id);
        if (orig && (orig.x !== e.x || orig.z !== e.z || worldY(w, e) !== worldY(live, orig))) {
          a.x = e.x;
          a.z = e.z;
          a.y = worldY(w, e);
        }
      }
      // Missed frames are not a journey to interpolate across the island.
      a.step(
        w,
        e,
        this.anim,
        dt,
        now,
        n,
        this.wind,
        this.boot,
        resume ? { walk: 0, travel: a.traveled } : undefined,
        lib,
      );
    }
    this.refreshScenery(w, now);
    this.effects(w, dt, n);
    if (this.fit && !this.drag.active) this.fitWorld(w, init);
    const id = this.ui.selected(),
      e = one(w, id),
      a = e ? this.actors.get(e.id) : undefined;
    if (this.followId && id !== this.followId) this.stopFollow();
    if (this.followId && a && e) {
      this.target = v(a.x, a.y + lib[visual(e)].height * a.s * 0.51, a.z);
      if (travelMode(e.data) && e.data.groupId) {
        // Track a nearby group from broadside. Follow the interpolated actors,
        // not their next simulation positions or a member dragged far away.
        let count = 1;
        for (const q of w.entities) {
          if (q === e || q.data.groupId !== e.data.groupId || !visible(q)) continue;
          const peer = this.actors.get(q.id);
          if (!peer || Math.hypot(peer.x - a.x, peer.z - a.z) > 5.5) continue;
          this.target.add(v(peer.x, peer.y + lib[visual(q)].height * peer.s * 0.51, peer.z));
          count++;
        }
        this.target.divideScalar(count);
        this.azimuth = Math.atan2(this.target.x, this.target.z);
      }
    }
    if (this.azimuth !== undefined) {
      const off = this.camera.position.clone().sub(this.controls.target);
      const az = Math.atan2(off.x, off.z),
        delta = Math.atan2(Math.sin(this.azimuth - az), Math.cos(this.azimuth - az));
      const r = Math.hypot(off.x, off.z),
        angle = az + delta * (1 - Math.exp(-dt * 5.6));
      this.camera.position.set(
        this.controls.target.x + r * Math.sin(angle),
        this.camera.position.y,
        this.controls.target.z + r * Math.cos(angle),
      );
      if (Math.abs(delta) < 0.01) this.azimuth = undefined;
    }
    if (this.target) {
      const delta = this.target
        .clone()
        .sub(this.controls.target)
        .multiplyScalar(1 - Math.exp(-dt * 7));
      this.camera.position.add(delta);
      this.controls.target.add(delta);
      if (delta.length() < 0.0007) this.target = undefined;
    }
    if (this.nextZoom != null) {
      this.camera.zoom += (this.nextZoom - this.camera.zoom) * (1 - Math.exp(-dt * 8));
      if (Math.abs(this.camera.zoom - this.nextZoom) < 0.002) this.nextZoom = undefined;
      this.camera.updateProjectionMatrix();
    }
    if (!this.drag.active) this.controls.update();
    this.guide.visible = false;
    this.marker.visible = !!a && !!e && visible(e);
    if (e && a && this.marker.visible) {
      this.marker.scale.setScalar(
        Math.max(0.32, lib[visual(e)].radius * a.s + 0.09 + 0.03 * Math.cos(this.anim * 4)),
      );
      const floor = floorAt(w, e, a.x, a.z);
      const base = e.kind === "isle" ? a.y + 0.55 * a.s : floor;
      this.marker.position.set(a.x, base + 0.033, a.z);
      const markMat = this.marker.material as T.MeshBasicMaterial;
      markMat.color.set(!movable(e) ? "#dedfe0" : this.drag.active ? "#fff278" : "#fff7b6");
      markMat.depthTest = !this.drag.active;
      this.guide.visible = this.drag.active && a.y > floor + 0.05;
      if (this.guide.visible) {
        this.guide.position.set(a.x, floor, a.z);
        this.guide.scale.y = a.y - floor;
      }
    }
    if (this.water) {
      this.camera.updateMatrixWorld();
      const u = this.water.uniforms;
      u.invProj.value.copy(this.camera.projectionMatrixInverse);
      u.camWorld.value.copy(this.camera.matrixWorld);
    }
    this.batches.render(this.gl, this.scene, this.camera, this.actors);
    if (init || resume || !speed) {
      this.rate.reset();
      this.adaptive.clear();
    } else this.rate.sample(performance.now(), this.ui.onSlow, this.autoQuality);
    if (this.ui.onFirstScene && this.arrival === "initial") {
      this.arrival = "loading";
      const loads = Array.from(this.actors.values(), (actor) => actor.figure.loaded);
      void Promise.all(loads).then(() => {
        this.arrival = "draw";
      });
    } else if (this.arrival === "draw") {
      this.arrival = "done";
      this.ui.onFirstScene?.(
        Array.from(this.actors.values()).every(
          (a) => !a.custom || !a.group.visible || !!a.figure.modelRoot?.(),
        ),
      );
    }
    if (!this.canvas.dataset.painted) this.canvas.dataset.painted = "yes";
    const mark = this.ui.highlight?.();
    const pin = a || (mark && this.actors.get(mark)) || this.actors.get("guji");
    if (pin?.group.visible) {
      let top = pin.y + lib[pin.kind].height * pin.s;
      for (const accessory of w.entities) {
        if ((accessory.fx.anchor ?? accessory.data.anchor) !== pin.key || !visible(accessory)) continue;
        const piece = this.actors.get(accessory.id);
        if (piece) top = Math.max(top, piece.y + lib[piece.kind].height * piece.s);
      }
      const p = v(pin.x, top + 0.1, pin.z).project(this.camera);
      if (this.followId && e?.data.groupId && travelMode(e.data) && !this.drag.active) {
        for (const q of w.entities) {
          if (q.data.groupId !== e.data.groupId || !visible(q)) continue;
          const peer = this.actors.get(q.id);
          if (!peer || Math.hypot(peer.x - pin.x, peer.z - pin.z) > 5.5) continue;
          const above = v(peer.x, peer.y + peer.s * lib[peer.kind].height + 0.14, peer.z).project(
            this.camera,
          );
          if (Math.abs(above.x - p.x) * this.width < 360) p.y = Math.max(p.y, above.y);
        }
      }
      const floor = v(pin.x, pin.y, pin.z).project(this.camera);
      this.ui.project({
        id: pin.key,
        x: ((1 + p.x) * this.width) / 2,
        y: ((1 - p.y) * this.height) / 2,
        floor: ((1 - floor.y) * this.height) / 2,
        lift: e ? lift(w, e) : 0,
        scale: this.camera.zoom,
      });
    } else this.ui.project();
  };
  reset() {
    this.drag.cancel();
    this.jump++;
  }
  dispose() {
    document.removeEventListener("visibilitychange", this.visibility);
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.drag.dispose();
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    this.canvas.removeEventListener("webglcontextrestored", this.restored);
    this.controls.dispose();
    this.batches.dispose();
    for (const a of this.actors.values()) a.dispose();
    this.actors.clear();
    dispose(this.scene);
    this.sun.shadow.dispose();
    dropDrafts();
    releaseRenderer(this.gl);
  }
}
function attrLight(e: Entity) {
  return (e.fx.lit ?? e.data.lit) !== false;
}
