// Exercise the actual creation, revision, QuickJS and simulation paths without a model or user save.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "vite";
import variant from "@jitl/quickjs-wasmfile-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";

const server = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
try {
  const use = (path) => server.ssrLoadModule("/src/" + path + ".ts");
  const { collection, installDesigns } = await use("collection/index");
  const { scenes, assemble } = await use("collection/scenes");
  const { quick } = await use("bridge/fast");
  const { program } = await use("bridge/factory");
  const { lawVM } = await use("bridge/law-vm");
  const { openScene } = await use("bridge/art-vm");
  const { start, native } = await use("engine/library");
  const { prepare } = await use("engine/revisions");
  const { edit, inspectWork } = await use("engine/changes");
  const { advance, jobs } = await use("engine/rules");
  const { Shape } = await use("bridge/shape");
  const mod = await newQuickJSWASMModuleFromVariant(variant);
  // Synthetic factories exercise the same guest wrapper as model-generated assets.
  function renderFactory(source) {
    const scene = openScene(mod, program({ source, defaults: {} }, { data: {} }));
    const shape = new Shape();
    try {
      shape.unpack(scene.render({ t: 0, dt: 0 }, true));
      shape.first = false;
      const initial = shape.nodes.map((node) => node.matrix.clone());
      shape.unpack(scene.render({ t: 1, dt: 0 }));
      return initial.map((m, i) => !m.equals(shape.nodes[i].matrix));
    } finally {
      scene.close();
      shape.dispose();
    }
  }
  const mesh = "new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())";
  for (const name of ["model", "root"]) {
    assert.deepEqual(
      renderFactory(`
        const ${name} = new THREE.Group(), pivot = new THREE.Group();
        ${name}.add(${mesh}, pivot);
        pivot.add(${mesh});
        return { update(t) { pivot.rotation.x = t; } };
      `),
      [false, true],
    );
  }
  const spare = `new THREE.Group().add(${mesh});`;
  assert.deepEqual(renderFactory(`root.add(${mesh}); ${spare}`), [false]);
  assert.throws(() => renderFactory(spare + spare), /No visible meshes/);
  assert.throws(() => renderFactory("new THREE.Group();"), /No visible meshes/);
  async function apply(world, work, lib = native) {
    await installDesigns(work, lib, structuredClone(world));
    prepare(world, lib, work, undefined, "Add a design");
    const result = inspectWork(work, lib);
    edit(world, result, work, "Add a design");
    return result;
  }
  assert.equal(new Set(collection.map((s) => s.kind)).size, collection.length);
  for (const s of collection) {
    const preview = await readFile("src/collection/images/" + s.slug + ".webp");
    assert.equal(preview.toString("ascii", 8, 12), "WEBP");
    const world = start("Demo", "blank", 42);
    const work = quick(world, native, "Add a " + s.en + ".");
    assert.equal(work?.ops[0]?.kind, s.kind, s.en);
    const lib = await apply(world, work);
    assert.equal(Object.keys(lib).length, Object.keys(native).length + 1);
    const entity = world.entities.at(-1);
    const scene = openScene(mod, program(lib[s.kind], entity));
    const shape = new Shape();
    try {
      for (const t of [0, 1, 4, 7]) {
        shape.unpack(
          scene.render(
            { t, dt: { night: t > 3, d: { ...entity.data, moving: 1, walking: true, travel: t } } },
            t === 0,
          ),
        );
        shape.first = false;
        assert(shape.nodes.length > 0);
      }
    } finally {
      scene.close();
      shape.dispose();
    }
  }
  console.log(collection.length + " designs rendered");
  for (const group of scenes) {
    const world = start("Demo", "island", 42);
    const a = assemble(group),
      b = assemble(group);
    const lib = await apply(world, a);
    await apply(world, b, lib);
    assert.equal(world.laws.length, 2);
    assert.equal(b.species.length, 0);
    const vm = lawVM(mod);
    try {
      for (let i = 0; i < 1440; i++) {
        const results = vm.run(jobs(world));
        for (const [j, result] of results.entries()) {
          assert(!result.error, group.title + ": " + result.error);
          const own = (j ? b : a).ops.map((op) => op.id);
          assert(
            result.effects.every((x) => own.includes(x.id)),
            group.title,
          );
        }
        advance(world, lib, results);
        assert(
          world.laws.every((l) => l.on && !l.warning),
          group.title,
        );
      }
      assert(
        world.laws.every((l) => l.count > 0),
        group.title,
      );
    } finally {
      vm.close();
    }
  }
  console.log(scenes.length + " scenes simulated for one day each, two copies per world");
} finally {
  await server.close();
}
