import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type Entity } from "../engine/types";
export type V = [number, number, number];
export type ModelStatus = {
  state: "loading" | "sleeping" | "fixed" | "animated" | "failed";
  loadMs?: number;
  lastReply?: number;
  waitingMs: number;
  error?: string;
};
export type Figure = {
  status?: () => ModelStatus;
  repaint?: (mark: string) => boolean;
  root: T.Group;
  step?: (
    time: number,
    e: Entity,
    dark: number,
    walk: number,
    wind: number,
    travel: number,
    slope: number,
  ) => void;
  drop?: () => void;
  loaded?: Promise<void>;
  modelRoot?: () => T.Group | undefined;
  painted?: () => Promise<void> | undefined;
};
export const TAU = Math.PI * 2;
export const at = (x: number, y: number, z: number): V => [x, y, z];
export const part = (g: T.Object3D, p: V = [0, 0, 0]) => {
  const a = new T.Group();
  a.position.set(...p);
  g.add(a);
  return a;
};
export const mat = (color: string, focus = false, light = 0) => {
  const m = new T.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.015,
  });
  m.userData.primary = focus;
  if (light) {
    m.emissive.set(color);
    m.emissiveIntensity = light;
  }
  return m;
};
export type Paint = string | T.Material;
const geo = new Map<string, T.BufferGeometry>();
function saved(k: string, fn: () => T.BufferGeometry) {
  if (!geo.has(k)) {
    const g = fn();
    g.userData.shared = true;
    geo.set(k, g);
  }
  return geo.get(k)!;
}
export function mesh(
  g: T.Object3D,
  shape: T.BufferGeometry,
  c: Paint,
  p: V,
  s: V = [1, 1, 1],
  r: V = [0, 0, 0],
) {
  const o = new T.Mesh(shape, typeof c === "string" ? mat(c) : c);
  o.position.set(...p);
  o.scale.set(...s);
  o.rotation.set(...r);
  o.castShadow = o.receiveShadow = true;
  g.add(o);
  return o;
}
export const oval = (g: T.Object3D, c: Paint, p: V, s: V, r: V = [0, 0, 0], segments = 16) =>
  mesh(
    g,
    saved(
      "o" + segments,
      () => new T.SphereGeometry(1, segments, Math.max(6, Math.ceil(segments * 0.65))),
    ),
    c,
    p,
    s,
    r,
  );
export const stone = (g: T.Object3D, c: Paint, p: V, s: V, r: V = [0, 0, 0]) =>
  mesh(
    g,
    saved("i", () => new T.DodecahedronGeometry(1, 0)),
    c,
    p,
    s,
    r,
  );
export const block = (g: T.Object3D, c: Paint, p: V, s: V, r: V = [0, 0, 0], round = 0.078) =>
  mesh(
    g,
    saved("box" + round, () => new RoundedBoxGeometry(1, 1, 1, 1, round)),
    c,
    p,
    s,
    r,
  );
export const cyl = (
  g: T.Object3D,
  c: Paint,
  p: V,
  a: number,
  b: number,
  h: number,
  r: V = [0, 0, 0],
  n = 20,
) =>
  mesh(
    g,
    saved("tube" + n + ":" + a + ":" + b, () => new T.CylinderGeometry(a, b, 1, n)),
    c,
    p,
    [1, h, 1],
    r,
  );
export function join(g: T.Object3D, c: Paint, a: V, b: V, r: number, end = r, n = 10) {
  const bot = new T.Vector3(...a),
    top = new T.Vector3(...b),
    v = top.clone().sub(bot);
  const o = cyl(g, c, bot.lerp(top, 0.5).toArray(), end, r, v.length(), [0, 0, 0], n);
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
  return o;
}
export function thread(g: T.Object3D, c: Paint, points: V[], r: number, n = 14) {
  return mesh(
    g,
    new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), n, r, 8),
    c,
    [0, 0, 0],
  );
}
export function hoop(
  g: T.Object3D,
  c: Paint,
  p: V,
  radius: number,
  tube: number,
  r: V = [0, 0, 0],
  n = 28,
) {
  return mesh(
    g,
    saved("hoop" + radius + ":" + tube + ":" + n, () => new T.TorusGeometry(radius, tube, 8, n)),
    c,
    p,
    [1, 1, 1],
    r,
  );
}
export function lathe(g: T.Object3D, c: Paint, p: V, profile: number[][], n = 32) {
  const m = mesh(
    g,
    new T.LatheGeometry(
      profile.map((p) => new T.Vector2(p[0], p[1])),
      n,
    ),
    c,
    p,
  );
  m.material.side = T.DoubleSide;
  return m;
}
export function blade(g: T.Object3D, c: Paint, p: V, h: number, dir: number, bend = 0.78) {
  const leaf = part(g, p);
  leaf.rotation.y = dir;
  leaf.rotation.z = -bend;
  const o = oval(leaf, c, [0, h * 0.39, 0], [h * 0.2, h * 0.48, h * 0.075], [0, 0, 0.1], 9);
  return o;
}
export function petal(
  g: T.Object3D,
  c: Paint,
  p: V,
  r: number,
  normal: V = [-0.5, 0, 0],
  heart: Paint = "#ffbf45",
  n = 5,
) {
  const group = part(g, p);
  group.rotation.set(...normal);
  for (let i = 0; i < n; i++) {
    const a = (i * TAU) / n;
    oval(
      group,
      c,
      [Math.cos(a) * 0.56 * r, Math.sin(a) * 0.56 * r, 0],
      [r * 0.54, r * 0.37, r * 0.26],
      [0, -0.12, a],
      9,
    );
  }
  oval(group, heart, [0, 0, r * 0.17], [r * 0.43, r * 0.43, r * 0.35], [0, 0, 0], 10);
  return group;
}
// Merge only rigid parts, baking their paint into vertex color. Moving joints remain distinct.
export function bake(group: T.Group, shadow = true) {
  const mats = new Set<T.Material>(),
    old = new Set<T.BufferGeometry>();
  const pieces: T.BufferGeometry[] = [];
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  group.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const b: T.BufferGeometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    b.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const pos = b.getAttribute("position"),
      colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) o.material.color.toArray(colors, i * 3);
    b.deleteAttribute("uv");
    b.setAttribute("color", new T.BufferAttribute(colors, 3));
    pieces.push(b);
    mats.add(o.material);
    old.add(o.geometry);
  });
  if (!pieces.length) return;
  const merged = mergeGeometries(pieces);
  group.clear();
  if (!merged) throw Error("geometry merge failed");
  const o = mesh(
    group,
    merged,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.81 }),
    [0, 0, 0],
  );
  o.castShadow = shadow;
  for (const b of pieces) b.dispose();
  for (const b of old) if (!b.userData.shared) b.dispose();
  for (const m of mats) m.dispose();
  return o;
}
let sprite: T.Texture;
export function blur() {
  if (!sprite) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d")!,
      gr = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "#fff");
    gr.addColorStop(0.28, "#ffffffc9");
    gr.addColorStop(0.65, "#ffffff55");
    gr.addColorStop(1, "#ffffff00");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 128, 128);
    sprite = new T.CanvasTexture(canvas);
  }
  return sprite;
}
export function groundShade(
  g: T.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  d = w,
  strength = 0.36,
) {
  const o = mesh(
    g,
    saved("shade", () => new T.PlaneGeometry(1, 1)),
    new T.MeshBasicMaterial({
      map: blur(),
      color: "#314f42",
      transparent: true,
      opacity: strength,
      depthWrite: false,
    }),
    [x, y, z],
    [2 * w, 2 * d, 1],
    [-Math.PI / 2, 0, 0],
  );
  o.castShadow = o.receiveShadow = false;
  return o;
}
export function glow(g: T.Object3D, p: V, color: string, w: number, opacity = 0.5) {
  const a = new T.Sprite(
    new T.SpriteMaterial({
      map: blur(),
      color,
      transparent: true,
      opacity,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  a.position.set(...p);
  a.scale.set(w, w, 1);
  g.add(a);
  return a;
}
// Three registers per-renderer dispose listeners on shared resources. Leaving
// these alive keeps old WebGL contexts (and their detached canvases) reachable.
// A concurrent renderer can upload the retained CPU data again on its next draw.
export const gardenDepth = new T.MeshDepthMaterial();
let spriteGeometry: T.BufferGeometry | undefined;
export function releaseRenderer(gl: T.WebGLRenderer) {
  for (const geometry of geo.values()) geometry.dispose();
  geo.clear();
  gardenDepth.dispose();
  spriteGeometry?.dispose();
  spriteGeometry = undefined;
  sprite?.dispose();
  gl.dispose();
  gl.forceContextLoss();
}

export function dispose(root: T.Object3D) {
  const materials = new Set<T.Material>();
  root.traverse((o: any) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.isSprite) spriteGeometry = o.geometry;
    else if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.material)
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
  });
  for (const m of materials) m.dispose();
  root.removeFromParent();
}
