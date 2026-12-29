// Executed inside QuickJS only. No browser objects, host callbacks or external modules.
globalThis.console = { warn() {}, error() {}, log() {}, info() {}, debug() {} };
Math.random = (() => {
  let n = 67531;
  return () => ((n = Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
})();
function build(source) {
  // Each scene has its own VM. Track groups only while constructing its first frame.
  let groups = [];
  class Group extends THREE.Group {
    constructor() {
      super();
      groups?.push(this);
    }
  }
  const root = new Group();
  const api = Function(
    "THREE",
    "root",
    '"use strict";\nconst {RoundedBoxGeometry, ParametricGeometry, mergeVertices} = THREE;\n' + source,
  )({ ...THREE, Group }, root) || {};
  const nodes = [],
    geos = [],
    specs = [],
    versions = [];
  let vertices = 0,
    indices = 0,
    total = 0;
  const add = (o) => {
    if (!o.isMesh && !o.isLine && !o.isPoints) return;
    const g = o.geometry,
      m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!g?.attributes?.position || !m) throw Error("Invalid material or missing positions");
    let gi = geos.indexOf(g);
    if (gi < 0) {
      gi = geos.length;
      geos.push(g);
      vertices += g.attributes.position.count;
      indices += g.index?.count || g.attributes.position.count;
    }
    total += g.index?.count || g.attributes.position.count;
    if (vertices > 300000 || indices > 1350000 || nodes.length >= 850 || total > 3000000)
      throw Error("Geometry budget exceeded. Reduce segments or repetitions.");
    let parent = o;
    while (parent && !parent.name) parent = parent.parent;
    const parents = [];
    for (let group = parent?.parent; group && parents.length < 4; group = group.parent)
      if (group.name) parents.push(String(group.name).slice(0, 64));
    nodes.push({ o, m, gi });
    specs.push({
      gi,
      parents,
      name: String(parent?.name || "").slice(0, 64),
      type: o.isPoints
        ? "points"
        : o.isLineSegments
          ? "segments"
          : o.isLine
            ? "line"
            : m.isMeshBasicMaterial
              ? "flat"
              : "mesh",
      size: m.size || 0.04,
      clearcoat: m.clearcoat || 0,
      flat: !!m.flatShading,
      blend: m.blending === THREE.AdditiveBlending,
      alpha: m.transparent || m.opacity < 1,
      depth: m.depthWrite !== false,
    });
  };
  function update(t, dt) {
    if (typeof api === "function") api(t, dt);
    else api.update?.(t, dt);
    root.updateMatrixWorld(true);
  }
  update(0, 0);
  // Some factories build a complete model in a local group (even named "root")
  // and never attach it. Only adopt an unambiguous top-level tree.
  if (!root.parent && !root.children.length) {
    const trees = groups.filter((g) => g !== root && !g.parent && g.children.length);
    if (trees.length === 1) {
      root.add(trees[0]);
      root.updateMatrixWorld(true);
    }
  }
  groups = undefined;
  root.traverse(add);
  // Offload repeated normal calculations to native Three.js in the render loop.
  for (const g of geos)
    g.computeVertexNormals = function () {
      this.attributes.position.needsUpdate = true;
    };

  if (!nodes.length) throw Error("No visible meshes in root.");
  const states = new Float32Array(nodes.length * 28);
  let buffer = [];
  function pack(t, dt, first) {
    if (!first) update(t, dt);
    const entries = [];
    for (let k = 0; k < nodes.length; k++) {
      const { o, m } = nodes[k],
        i = k * 28;
      states.set(o.matrixWorld.elements, i);
      let vis = 1;
      for (let p = o; p; p = p.parent) if (!p.visible) vis = 0;
      states[i + 16] = vis;
      states[i + 17] = m.opacity ?? 1;
      states[i + 18] = m.roughness ?? 0.54;
      states[i + 19] = m.metalness ?? 0;
      states.set(m.color?.toArray() || [1, 1, 1], i + 20);
      states.set(m.emissive?.toArray() || [0, 0, 0], i + 23);
      states[i + 26] = m.emissiveIntensity ?? 1;
      states[i + 27] = m.transparent ? 1 : 0;
    }
    buffer = [states.buffer];
    for (let i = 0; i < geos.length; i++) {
      const g = geos[i],
        attr = g.attributes;
      const put = (name, v) => {
        if (!v) return;
        const a = name === "index" ? new Uint32Array(v.array) : new Float32Array(v.array);
        entries.push([i, name, buffer.push(a.buffer) - 1]);
      };
      if (first) put("index", g.index);
      const v = (versions[i] ??= {});
      for (const name of ["position", "normal", "color"]) {
        const a = attr[name];
        if (a && v[name] !== a.version) {
          put(name, a);
          v[name] = a.version;
        }
      }
    }
    return JSON.stringify({
      entries,
      specs: first ? specs : undefined,
      // Only a model without an animation entry point is safe to freeze indefinitely.
      fixed: first && typeof api !== "function" && !("update" in Object(api)),
    });
  }
  return { pack, data: (i) => buffer[i] };
}
