// Exercise the actual creation, revision, QuickJS and simulation paths without a model or user save.
import { checkBodies } from "./check-bodies.mjs";
import { checkAutomatic } from "./check-automatic.mjs";
import { checkPool } from "./check-model-pool.mjs";
import { checkSleep } from "./check-model-sleep.mjs";
import { checkBatches } from "./check-batches.mjs";
import { checkGarden } from "./check-garden.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "vite";
import variant from "@jitl/quickjs-wasmfile-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";

const server = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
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
  const { start, native, capacity, make } = await use("engine/library");
  const { FrameRate } = await use("art/frame-rate");
  const { AdaptiveQuality, Quality, QUALITY_MODES, QUALITY_PRESETS, isQuality, pixelRatioFor } =
    await use("art/quality");
  const { QUALITY_LABELS } = await use("ui/qualityLabels");
  // Persisted values must stay compatible with existing browser profiles.
  assert.deepEqual(QUALITY_MODES, ["auto", "high", "low"]);
  assert.deepEqual(QUALITY_MODES.map((mode) => QUALITY_LABELS[mode]), ["自动", "高", "低"]);
  assert.ok(QUALITY_MODES.every(isQuality));
  for (const invalid of [undefined, null, 0, "Auto", "toString"]) assert.equal(isQuality(invalid), false);
  assert.deepEqual(Object.keys(QUALITY_PRESETS), [Quality.High, Quality.Low]);
  checkBatches((await use("art/batches")).IslandBatches);
  checkGarden(await use("art/garden"));
  assert.equal(isQuality("auto") && isQuality("low") && !isQuality("ultra"), true);
  assert.equal(pixelRatioFor("high", 3), QUALITY_PRESETS.high.pixelRatio);
  assert.equal(pixelRatioFor("low", 3), 1);
  assert.equal(pixelRatioFor("low", 0.75), 0.75);
  const adaptive = new AdaptiveQuality();
  assert.equal(adaptive.sample(20), undefined);
  assert.equal(adaptive.sample(20), "low");
  assert.equal(adaptive.sample(40), undefined);
  for (let i = 0; i < 4; i++) assert.equal(adaptive.sample(60), i === 3 ? "high" : undefined);
  assert.equal(adaptive.sample(20), undefined);
  assert.equal(adaptive.sample(20), "low");
  for (let i = 0; i < 8; i++) assert.equal(adaptive.sample(60), undefined);
  adaptive.reset("high");
  assert.equal(adaptive.sample(20), undefined);
  adaptive.clear();
  assert.equal(adaptive.sample(20), undefined);
  assert.equal(adaptive.sample(20), "low");
  const monitor = new FrameRate();
  let warnings = 0;
  let time = 0;
  function render(count, fps) {
    for (let i = 0; i < count; i++) {
      monitor.sample(time, () => ++warnings > 0);
      time += 1000 / fps;
    }
  }
  render(101, 20);
  monitor.reset();
  render(100, 20);
  render(100, 40);
  assert.equal(warnings, 0);
  render(150, 20);
  assert.equal(warnings, 1);
  render(200, 20);
  assert.equal(warnings, 1);
  // Exercise the real mode switch without constructing a WebGL renderer.
  const { Stage } = await use("art/stage");
  const rate = new FrameRate();
  const policy = new AdaptiveQuality();
  const stage = { rate, adaptive: policy, applyQuality() {} };
  let attempts = 0;
  const changes = [];
  function sample(now) {
    rate.sample(now, () => ++attempts > 1, (fps) => {
      if (stage.quality === Quality.Auto) changes.push(policy.sample(fps));
    });
  }
  for (const mode of QUALITY_MODES) {
    Stage.prototype.setQuality.call(stage, mode);
    assert.equal(stage.level, mode === Quality.Low ? "low" : "high");
  }
  // The first toast is blocked. Retry once, then keep sampling without more toasts.
  Stage.prototype.setQuality.call(stage, Quality.High);
  for (let ms = 0; ms < 10000; ms += 50) sample(ms);
  assert.equal(attempts, 2);
  Stage.prototype.setQuality.call(stage, Quality.Auto);
  for (let ms = 10000; ms <= 12000; ms += 50) sample(ms);
  assert.deepEqual(changes, [undefined]); // Discard the partial manual window.
  for (let ms = 12050; ms <= 14000; ms += 50) sample(ms);
  assert.deepEqual(changes, [undefined, "low"]);

  let clock = 14000;
  function windowAt(fps) {
    const reports = changes.length;
    const start = clock;
    for (let i = 1; i <= fps * 2; i++) sample(start + (i * 1000) / fps);
    clock += 2000;
    assert.equal(changes.length, reports + 1);
    return changes.at(-1);
  }
  for (const fps of [50, 50, 49, 50, 50, 50]) assert.equal(windowAt(fps), undefined);
  assert.equal(windowAt(50), "high");
  assert.equal(windowAt(20), undefined);
  // Simulate the resets shared by pause, world changes and hidden tabs.
  sample(clock + 50);
  rate.reset();
  policy.clear();
  clock += 30000;
  sample(clock);
  for (const fps of [20, 30, 20, 24, 23, 25, 23]) assert.equal(windowAt(fps), undefined);
  assert.equal(windowAt(23), "low");
  for (let i = 0; i < 4; i++) assert.equal(windowAt(50), undefined);
  assert.equal(attempts, 2);
  const { prepare } = await use("engine/revisions");
  const { edit, inspectWork } = await use("engine/changes");
  const { advance, jobs } = await use("engine/rules");
  const { Shape } = await use("bridge/shape");
  const mod = await newQuickJSWASMModuleFromVariant(variant);
  await checkSleep(use, mod);
  await checkPool(use, mod);
  await checkAutomatic(use, mod);
  await checkBodies(use, mod);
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
  // The initial pose is sampled before the first movement report from the stage.
  assert.deepEqual(
    renderFactory(`const fin = ${mesh}; root.add(fin);
      return {update(t, night, d) { fin.rotation.y = Math.sin(t + d.travel) * (1 + d.moving) }};`),
    [true],
  );
  for (const value of ["NaN", "Infinity", "10001"]) {
    assert.throws(() => renderFactory(`root.add(${mesh}); root.position.x = ${value};`), /超出范围/);
  }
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
  {
    const world = start("Reef", "island", 17);
    const before = world.entities.length;
    const school = quick(world, native, "Please add more fish!");
    assert.equal(school.ops[0].count, 3);
    const lib = await apply(world, school);
    const again = quick(world, lib, "I want two more blue fish.");
    assert.equal(again.ops[0].kind, school.ops[0].kind);
    await apply(world, again, lib);
    assert.equal(again.species.length, 0);
    const fish = world.entities.slice(before);
    assert.equal(fish.length, 5);
    assert.equal(new Set(fish.map((e) => e.id)).size, 5);
    assert(fish.every((e) => Math.hypot(e.x, e.z) >= 6.5));
    assert.equal(fish.at(-1).data.color, "#508bef");
    assert.notEqual(fish[0].data.color, fish.at(-1).data.color);
    assert.equal(quick(world, lib, "Add more fish and a boat"), undefined);
    assert.equal(quick(world, lib, "Add more fish with wings"), undefined);
    assert.equal(quick(world, lib, "I want more trees.").ops[0].kind, "grove");

    const other = start("Lagoon", "island", 20);
    const koi = { ...lib[fish[0].kind], kind: "koi", en: "Koi", defaults: {} };
    make(other, koi, 7, 0);
    const local = { ...lib, koi };
    const reuse = quick(other, local, "Give me more fish.");
    assert.equal(reuse.ops[0].kind, "koi");
    assert.equal(reuse.ops[0].data.habitat, "water");
    make(other, lib[fish[0].kind], -7, 0);
    assert.equal(quick(other, local, "Give me more fish."), undefined);
  }
  {
    const world = start("Capacity", "blank", 42);
    const add = () => quick(world, native, "Add a " + collection[0].en + ".");
    const lib = await apply(world, add());
    world.entities.at(-1).data.hidden = true;
    const spec = lib[collection[0].kind];
    while (world.entities.length < 120) make(world, spec, 0, 0);
    assert.equal(quick(world, lib, "Add more fish").ops[0].count, 1);
    await apply(world, add(), lib);
    const slots = capacity(world);
    assert.equal(slots.custom, 120);
    assert.equal(slots.maxCustom, 120);
    assert.equal(slots.maxTotal, 144);
    await assert.rejects(apply(structuredClone(world), add(), lib), /最多 120 件/);
    while (world.entities.length < 144) make(world, native.grove, 0, 0);
    assert.equal(capacity(world).total, 144);
    assert.throws(() => make(world, native.grove, 0, 0), /144 个物体/);
  }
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
