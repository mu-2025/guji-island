// Drive the actual Stage batching code with synthetic Shape-compatible meshes.
// Inspect the scene inside render, then verify picking still sees the originals.
import assert from "node:assert/strict";
import * as T from "three";

export function checkBatches(IslandBatches) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera();
  const actors = new Map();
  function model(id, x) {
    const root = new T.Group();
    root.position.x = x;
    scene.add(root);
    actors.set(id, { custom: true, figure: { modelRoot: () => root } });
    return root;
  }
  function add(root, radius) {
    const node = new T.Mesh(new T.SphereGeometry(radius, 8, 6), new T.MeshStandardMaterial());
    node.castShadow = node.receiveShadow = true;
    root.add(node);
    return node;
  }
  const one = model("one", 1),
    two = model("two", -1);
  const repeated = [add(one, 1), add(two, 1), add(two, 1)];
  const distinct = [2, 3, 4].map((r) => add(one, r));
  const glass = add(one, 1);
  glass.material.transparent = true;
  const batch = new IslandBatches();
  const draws = () => scene.children.filter((o) => o.isMesh && o.visible);
  const frame = (render = () => {}, multi = true) =>
    batch.render({ render, extensions: { has: () => multi } }, scene, camera, actors);
  frame();
  frame();
  frame(() => {
    assert.equal(draws().length, 2);
    assert.ok([...repeated, ...distinct].every((o) => !o.visible));
    assert.ok(glass.visible);
    const packed = draws().find((o) => o.isBatchedMesh);
    assert.equal(packed.instanceCount, 3);
    const instanced = draws().find((o) => o.isInstancedMesh);
    assert.equal(instanced.count, 3);
    assert.ok(packed.customDepthMaterial?.isMeshDepthMaterial);
    assert.ok(instanced.customDepthMaterial?.isMeshDepthMaterial);
    assert.notEqual(packed.customDepthMaterial, instanced.customDepthMaterial);
    assert.ok(instanced.castShadow && instanced.receiveShadow);
  });
  assert.ok([...repeated, ...distinct].every((o) => o.visible));
  assert.equal(draws().length, 0);
  const writes = { matrix: 0, color: 0 };
  let matrixVersion, colorVersion;
  frame(() => {
    for (const draw of draws()) {
      for (const [setter, field] of [
        ["setMatrixAt", "matrix"],
        ["setColorAt", "color"],
      ]) {
        const original = draw[setter];
        draw[setter] = function (...args) {
          writes[field]++;
          return original.apply(this, args);
        };
      }
      if (draw.isInstancedMesh) {
        matrixVersion = draw.instanceMatrix.version;
        colorVersion = draw.instanceColor.version;
      }
    }
  });
  frame(() => {
    const draw = draws().find((o) => o.isInstancedMesh);
    assert.equal(draw.instanceMatrix.version, matrixVersion);
    assert.equal(draw.instanceColor.version, colorVersion);
  });
  assert.deepEqual(writes, { matrix: 0, color: 0 });
  one.position.z = 0.1;
  frame(() => {
    for (const draw of draws()) {
      const m = new T.Matrix4();
      draw.getMatrixAt(0, m);
      assert.equal(m.elements[14], Math.fround(0.1));
    }
  });
  assert.deepEqual(writes, { matrix: 4, color: 0 });
  distinct[0].material.color.setRGB(0.1, 0.2, 0.3);
  repeated[1].material.color.set("blue");
  frame();
  frame();
  assert.deepEqual(writes, { matrix: 4, color: 2 });
  repeated[0].visible = false;
  frame(() => {
    const draw = draws().find((o) => o.isInstancedMesh);
    const m = new T.Matrix4(),
      c = new T.Color();
    draw.getMatrixAt(0, m);
    draw.getColorAt(0, c);
    assert.equal(m.elements[12], -1);
    assert.ok(c.equals(repeated[1].material.color));
  });
  repeated[0].visible = true;
  frame(() => {
    const draw = draws().find((o) => o.isInstancedMesh);
    const m = new T.Matrix4();
    draw.getMatrixAt(0, m);
    assert.equal(m.elements[12], 1);
  });
  two.visible = false;
  one.position.x = 4;
  repeated[0].material.color.set("red");
  distinct[0].geometry.userData.deforming = true;
  distinct[1].material.emissive.set("blue");
  distinct[2].scale.x = -1;
  frame(() => {
    const [draw] = draws();
    assert.equal(draw.count, 1);
    const matrix = new T.Matrix4(),
      color = new T.Color();
    draw.getMatrixAt(0, matrix);
    draw.getColorAt(0, color);
    assert.equal(matrix.elements[12], 4);
    assert.ok(color.equals(repeated[0].material.color));
    assert.ok(distinct.every((o) => o.visible));
    assert.equal(draws().length, 1);
  });
  two.visible = true;
  assert.throws(
    () =>
      frame(() => {
        throw Error("context lost");
      }),
    /context lost/,
  );
  assert.ok(scene.matrixWorldAutoUpdate && repeated.every((o) => o.visible));
  assert.equal(draws().length, 0);
  repeated[0].geometry.userData.deforming = true;
  frame(() => assert.ok(repeated.every((o) => o.visible)));
  actors.delete("two");
  scene.remove(two);
  frame(() => assert.ok(scene.children.every((o) => !o.isMesh)));
  batch.dispose();
  repeated[0].geometry.userData.deforming = false;
  actors.set("two", { custom: true, figure: { modelRoot: () => two } });
  scene.add(two);
  distinct[0].geometry.userData.deforming = false;
  distinct[1].material.emissive.set("black");
  distinct[2].scale.x = 1;
  frame();
  frame();
  frame(() => {
    assert.ok(draws().some((o) => o.isInstancedMesh));
    assert.ok(distinct.every((o) => o.visible));
  }, false);
  batch.dispose();
  assert.ok(scene.children.every((o) => !o.isMesh));
}
