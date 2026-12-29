import * as T from "three";
type Spec = {
  parents?: string[];
  gi: number;
  name: string;
  type: string;
  size: number;
  clearcoat: number;
  flat: boolean;
  blend: boolean;
  alpha: boolean;
  depth: boolean;
};
export type Packet = {
  entries: [number, string, number][];
  specs?: Spec[];
  arrays: ArrayBuffer[];
  error?: string;
  fixed?: boolean;
};
type Drawable = T.Mesh | T.Line | T.Points;
const check = (x: boolean) => {
  if (!x) throw Error("无效的三维数据，已停止。");
};
const valid = (v: Float32Array, limit: number) => {
  for (let i = 0; i < v.length; i++)
    if (!Number.isFinite(v[i]) || Math.abs(v[i]) > limit) throw Error("计算出的顶点或姿态超出范围。");
};
const clamp = (x: number) => Math.min(1, Math.max(0, x));
export class Shape {
  root = new T.Group();
  nodes: Drawable[] = [];
  geometries: T.BufferGeometry[] = [];
  first = true;
  unpack({ specs, entries, arrays }: Packet) {
    const states = new Float32Array(arrays[0]);
    check(states.length === (specs?.length ?? this.nodes.length) * 28 && states.length <= 850 * 28);
    valid(states, 10000);
    for (const [gi, tag, j] of entries) {
      check(
        Number.isInteger(gi) &&
          gi >= 0 &&
          gi < 850 &&
          ["index", "position", "normal", "color"].includes(tag),
      );
      const g = (this.geometries[gi] ??= new T.BufferGeometry());
      check(Number.isInteger(j) && j > 0 && j < arrays.length);
      if (tag === "index") {
        check(this.first);
        g.setIndex(new T.BufferAttribute(new Uint32Array(arrays[j]), 1));
        continue;
      }
      const v = new Float32Array(arrays[j]);
      valid(v, 10000);
      check(v.length % 3 === 0 && v.length <= 900000);
      const a = g.getAttribute(tag);
      if (a) {
        check(a.array.length === v.length);
        g.userData.deforming = true;
        a.array.set(v);
        a.needsUpdate = true;
      } else {
        check(this.first);
        g.setAttribute(tag, new T.BufferAttribute(v, 3));
      }
      if (tag === "position") {
        g.boundingBox = null;
        g.boundingSphere = null;
        if (!this.first && g.attributes.normal) g.computeVertexNormals();
      }
    }
    if (this.first) {
      check(!!specs?.length);
      let budget = 0;
      for (const g of this.geometries) {
        const n = g.attributes.position.count;
        if (g.index) for (const i of g.index.array) check(i < n);
        if (g.attributes.color) check(g.attributes.color.count === n);
        if (g.attributes.normal) check(g.attributes.normal.count === n);
      }
      for (const s of specs!) {
        check(Number.isInteger(s.gi) && s.gi >= 0 && s.gi < 850);
        const g = this.geometries[s.gi];
        budget += g.index?.count || g.attributes.position.count;
        check(budget < 3100000);
        const config = {
          vertexColors: !!g.attributes.color,
          transparent: !!s.alpha,
          depthWrite: !!s.depth,
          blending: s.blend ? T.AdditiveBlending : T.NormalBlending,
        };
        let node: Drawable;
        if (s.type === "points")
          node = new T.Points(
            g,
            new T.PointsMaterial({
              ...config,
              size: Math.min(2, +s.size || 0.04),
            }),
          );
        else if (s.type === "line" || s.type === "segments")
          node = new (s.type === "line" ? T.Line : T.LineSegments)(g, new T.LineBasicMaterial(config));
        else {
          if (!g.attributes.normal) g.computeVertexNormals();
          const props = { ...config, side: T.DoubleSide };
          const m =
            s.type === "flat"
              ? new T.MeshBasicMaterial(props)
              : s.clearcoat
                ? new T.MeshPhysicalMaterial({
                    ...props,
                    flatShading: !!s.flat,
                    clearcoat: clamp(s.clearcoat),
                    clearcoatRoughness: 0.26,
                  })
                : new T.MeshStandardMaterial({
                    ...props,
                    flatShading: !!s.flat,
                  });
          node = new T.Mesh(g, m);
          node.castShadow = !s.alpha;
          node.receiveShadow = true;
        }
        // Distant islands should keep their original contrast in large scenes.
        (node.material as T.MeshStandardMaterial).fog = false;
        node.name = String(s.name).slice(0, 64);
        node.userData.parents = Array.isArray(s.parents)
          ? s.parents.slice(0, 4).filter((x) => typeof x === "string")
          : [];
        node.frustumCulled = false;
        node.matrixAutoUpdate = false;
        this.root.add(node);
        this.nodes.push(node);
      }
    }
    this.nodes.forEach((o, k) => {
      const i = k * 28;
      o.matrix.fromArray(states, i);
      o.matrixWorldNeedsUpdate = true;
      o.visible = !!states[i + 16];
      const mat = o.material as T.MeshStandardMaterial;
      mat.opacity = clamp(states[i + 17]);
      if (mat.opacity < 1 || states[i + 27]) mat.transparent = true;
      mat.color.fromArray(states, i + 20);
      if (mat.emissive) {
        mat.roughness = clamp(states[i + 18]);
        mat.metalness = clamp(states[i + 19]);
        mat.emissive.fromArray(states, i + 23);
        mat.emissiveIntensity = Math.min(12, states[i + 26]);
      }
    });
  }
  dispose() {
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    this.nodes.forEach((n) => (n.material as T.Material).dispose());
  }
}
