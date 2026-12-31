import * as T from "three";
import type { Actor } from "./figures";

// Shape produces flat, independent meshes with a small, known set of material properties.
// Leave lines, transparent layers and changing geometry on the original rendering path.
type Paint = T.MeshBasicMaterial | T.MeshStandardMaterial | T.MeshPhysicalMaterial;
type Part = T.Mesh<T.BufferGeometry, Paint>;
type Batch = {
  mesh: T.InstancedMesh | T.BatchedMesh;
  paint: Paint;
  parts: Part[];
  matrices: T.Matrix4[];
  colors: T.Color[];
};

function compatible(m: Paint, ref: Paint) {
  return (
    !m.transparent &&
    m.opacity === 1 &&
    (!("emissive" in m) ||
      ("emissive" in ref &&
        m.emissive.equals(ref.emissive) &&
        m.emissiveIntensity === ref.emissiveIntensity &&
        m.roughness === ref.roughness &&
        m.metalness === ref.metalness))
  );
}

// Both Three.js batching shaders assume orthogonal basis vectors and positive winding.
const x = new T.Vector3(),
  y = new T.Vector3(),
  z = new T.Vector3();
function supported(matrix: T.Matrix4) {
  matrix.extractBasis(x, y, z);
  x.normalize();
  y.normalize();
  z.normalize();
  return (
    matrix.elements[3] === 0 &&
    matrix.elements[7] === 0 &&
    matrix.elements[11] === 0 &&
    matrix.elements[15] === 1 &&
    Math.abs(x.dot(y)) < 1e-5 &&
    Math.abs(x.dot(z)) < 1e-5 &&
    Math.abs(y.dot(z)) < 1e-5 &&
    matrix.determinant() > 0
  );
}

function buffers(g: T.BufferGeometry) {
  return [g.index, g.attributes.position, g.attributes.normal, g.attributes.color];
}

// Only a lookup accelerator. Verify every attribute before sharing geometry.
function signature(g: T.BufferGeometry) {
  let h = 0;
  for (const a of buffers(g)) {
    if (!a) continue;
    const v = a.array;
    h = Math.imul(h ^ v.length, 31);
    const step = Math.max(1, Math.floor(v.length / 32));
    for (let i = 0; i < v.length; i += step) h = Math.imul(h ^ (v[i] * 65536), 31);
  }
  return h;
}

function equal(a: T.BufferGeometry, b: T.BufferGeometry) {
  if (a === b) return true;
  const other = buffers(b);
  return buffers(a).every((attr, i) => {
    const u = attr?.array,
      v = other[i]?.array;
    if (!u || !v) return u === v;
    if (u.length !== v.length) return false;
    for (let j = 0; j < u.length; j++) if (u[j] !== v[j]) return false;
    return true;
  });
}

function partition(parts: Part[], add: (parts: Part[], shared: boolean) => void) {
  const matches = new Map<number, Part[]>();
  const distinct: Part[] = [];
  for (const part of parts) {
    const key = signature(part.geometry);
    const list = matches.get(key);
    if (!list) matches.set(key, [part]);
    else if (equal(list[0].geometry, part.geometry)) list.push(part);
    else distinct.push(part);
  }
  for (const list of matches.values()) {
    if (list.length >= 3) add(list, true);
    else distinct.push(...list);
  }
  if (distinct.length >= 3) add(distinct, false);
}

function visible(part: Part) {
  for (let node: T.Object3D | null = part; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
}

function makeBatch(parts: Part[], shared: boolean): Batch {
  const first = parts[0];
  const paint = first.material.clone();
  paint.color.set(0xffffff);
  let mesh: Batch["mesh"];
  if (shared) {
    mesh = new T.InstancedMesh(first.geometry, paint, parts.length);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  } else {
    // Pack different parts (including within a single creation) into common vertex/index
    // buffers. Per-part transforms still move independently, including animated joints.
    let vertices = 0,
      indices = 0;
    for (const { geometry } of parts) {
      vertices += geometry.attributes.position.count;
      indices += geometry.index?.count ?? 0;
    }
    const packed = new T.BatchedMesh(parts.length, vertices, indices, paint);
    packed.sortObjects = packed.perObjectFrustumCulled = false;
    for (const p of parts) packed.addInstance(packed.addGeometry(p.geometry));
    mesh = packed;
  }
  mesh.customDepthMaterial = new T.MeshDepthMaterial();
  mesh.castShadow = first.castShadow;
  mesh.receiveShadow = first.receiveShadow;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { parts, mesh, paint, matrices: [], colors: [] };
}

export class IslandBatches {
  private roots = new Set<T.Object3D>();
  private groups: Batch[] = [];
  private pending = 0;

  private rebuild(scene: T.Scene, multiDraw: boolean) {
    const buckets = new Map<string, Part[]>();
    for (const root of this.roots) {
      for (const node of root.children) {
        if (!(node instanceof T.Mesh)) continue;
        const part = node as Part;
        const { material: m, geometry: g } = part;
        if (
          !m.depthWrite ||
          m.blending !== T.NormalBlending ||
          m.transparent ||
          m.opacity !== 1 ||
          g.userData.deforming
        )
          continue;
        const key = [
          m.type,
          m.vertexColors,
          part.castShadow,
          !!g.index,
          ...("emissive" in m
            ? [
                m.flatShading,
                m.roughness,
                m.metalness,
                m.emissive.r,
                m.emissive.g,
                m.emissive.b,
                m.emissiveIntensity,
              ]
            : []),
          "clearcoat" in m && m.clearcoat,
        ].join("/");
        const list = buckets.get(key);
        if (list) list.push(part);
        else buckets.set(key, [part]);
      }
    }
    // Bound extra geometry storage for worlds containing many high-poly creations.
    let budget = 80 * 1024 * 1024;
    for (const parts of buckets.values()) {
      partition(parts, (list, shared) => {
        if (!shared) {
          // Three.js otherwise emulates multi-draw with a loop of individual draws.
          if (!multiDraw) return;
          let bytes = 0;
          for (const p of list)
            for (const attr of buffers(p.geometry)) bytes += attr?.array.byteLength ?? 0;
          if (bytes > budget) return;
          budget -= bytes;
        }
        const batch = makeBatch(list, shared);
        this.groups.push(batch);
        scene.add(batch.mesh);
      });
    }
  }

  render(gl: T.WebGLRenderer, scene: T.Scene, camera: T.Camera, actors: Map<string, Actor>) {
    // Multiple workers can finish on adjacent frames. Collect their models before packing.
    const roots = new Set<T.Object3D>();
    for (const a of actors.values()) {
      if (!a.custom) continue;
      const root = a.figure.modelRoot?.();
      if (root) roots.add(root);
    }
    if (roots.size !== this.roots.size || [...roots].some((r) => !this.roots.has(r))) {
      this.dispose();
      this.roots = roots;
      this.pending = 3;
    }
    if (this.pending && --this.pending === 0) this.rebuild(scene, gl.extensions.has("WEBGL_multi_draw"));
    if (!this.groups.length) return gl.render(scene, camera);

    // Keep the original scene graph for picking, scenery raycasts and editing. Only
    // suppress the source meshes for the duration of this synchronous render.
    const hidden: Part[] = [];
    const autoUpdate = scene.matrixWorldAutoUpdate;
    try {
      scene.updateMatrixWorld();
      for (const { parts, mesh, paint, matrices, colors } of this.groups) {
        if (mesh instanceof T.InstancedMesh && mesh.geometry.userData.deforming) continue;
        let count = 0;
        let moved = false;
        let recolored = false;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          const slot = mesh instanceof T.InstancedMesh ? count : i;
          const changed = !matrices[slot]?.equals(p.matrixWorld);
          const active =
            visible(p) &&
            !p.geometry.userData.deforming &&
            compatible(p.material, paint) &&
            (!changed || supported(p.matrixWorld));
          if (mesh instanceof T.BatchedMesh) mesh.setVisibleAt(i, active);
          if (!active) continue;
          if (changed) {
            mesh.setMatrixAt(slot, p.matrixWorld);
            (matrices[slot] ??= new T.Matrix4()).copy(p.matrixWorld);
            moved = true;
          }
          if (!colors[slot]?.equals(p.material.color)) {
            mesh.setColorAt(slot, p.material.color);
            (colors[slot] ??= new T.Color()).copy(p.material.color);
            recolored = true;
          }
          count++;
          p.visible = false;
          hidden.push(p);
        }
        if (mesh instanceof T.InstancedMesh) {
          mesh.count = count;
          if (moved) mesh.instanceMatrix.needsUpdate = true;
          if (recolored && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
        mesh.visible = count > 0;
      }
      // The matrices used for batching already include the current actor poses.
      scene.matrixWorldAutoUpdate = false;
      gl.render(scene, camera);
    } finally {
      scene.matrixWorldAutoUpdate = autoUpdate;
      for (const p of hidden) p.visible = true;
      for (const { mesh } of this.groups) mesh.visible = false;
    }
  }

  dispose() {
    for (const { mesh, paint } of this.groups) {
      mesh.removeFromParent();
      mesh.customDepthMaterial?.dispose();
      mesh.dispose();
      paint.dispose();
    }
    this.groups = [];
    this.roots.clear();
    this.pending = 0;
  }
}
