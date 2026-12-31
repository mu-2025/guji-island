import assert from "node:assert/strict";

export function checkGarden({ flowers, tree }) {
  const e = { id: "test", name: "Oak", data: { color: "#ab2244", fruit: 0 }, fx: {} };
  function check(figure, budget, original, triangles) {
    for (const opacity of [1, 0.5, 1]) {
      e.fx.opacity = opacity;
      figure.step(1, e, 0, 0, 1, 0, 0);
      let calls = 0;
      let faces = 0;
      let painted = false;
      figure.root.traverseVisible((o) => {
        if (!o.isMesh) return;
        assert.ok(o.castShadow && o.receiveShadow);
        painted ||= !!o.material.userData.primary;
        calls++;
        faces +=
          ((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) * (o.count ?? 1);
      });
      assert.ok(painted);
      assert.equal(faces, triangles);
      assert.equal(calls, opacity === 1 ? budget : original);
    }
  }
  check(flowers(e), 10, 22, 2640);
  const oak = tree(e);
  check(oak, 7, 20, 4976);
  oak.root.userData.snow.update(0.08, 0);
  check(oak, 12, 20, 4976);
  oak.root.userData.snow.update(0, 0);
  check(oak, 7, 20, 4976);
  check(flowers(e, true), 13, 25, 3786);
}
