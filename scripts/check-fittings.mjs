import assert from "node:assert/strict";
import { example } from "./protocol-examples.mjs";
import { createServer } from "vite";
import { Group, Box3, Vector3, Raycaster, Scene } from "three";
const s = await createServer({
  appType: "custom",
  mode: "lite",
  server: { watch: null, hmr: false, ws: false, middlewareMode: true },
  optimizeDeps: { noDiscovery: true },
});
const fetcher = globalThis.fetch;
try {
  const get = (name) => s.ssrLoadModule("/src/engine/" + name + ".ts");
  const { native, start, make } = await get("library");
  const { advance } = await get("rules");
  const { one } = await get("types");
  const { edit } = await get("changes");
  const { wingWorld } = await get("living/wing-world");
  const { sharedMarket } = await get("living/shared-market");
  const { applyFitting, wing, partAt, validateFittings, wingState, maxFittings } =
    await get("living/fittings");
  const { applyAbility } = await get("living/abilities");
  const { generator, appliance } = await get("living/equipment");
  const { previewFitting } = await get("mount-edit");
  const { restoreCopy } = await get("backup");
  const { capture, forkSnapshot } = await get("snapshots");
  const { wingSurface, MountedParts } = await s.ssrLoadModule("/src/art/wings.ts");
  const { Actor } = await s.ssrLoadModule("/src/art/figures.ts");
  const { wingAsset } = await s.ssrLoadModule("/src/contracts/fittings.ts");
  assert.equal(wingAsset.license, "GPL-3.0-only");
  globalThis.fetch = () => assert.fail("No service required for fitting wings");
  const cp = structuredClone;
  const plain = (w) => JSON.parse(JSON.stringify({ ...w, name: "" }));
  const restore = async (world) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, book: { world }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const act = (w, ops, origin = "control") =>
    edit(w, native, { origin, ops, laws: [], species: [], cn: "安装", en: "" }, "安装");
  const fit = (w, e, socket, style) =>
    act(w, previewFitting(w, native, e.id, socket, style).confirm(w, native));
  const step = (w) => {
    const bills = [];
    advance(w, native, [], undefined, undefined, undefined, bills);
    return bills[0];
  };
  {
    const blank = start("Spec", "blank", 1);
    const host = make(blank, native.puff, 0, 1, { id: "pilot" });
    act(blank, [example("可编辑翼片")]);
    assert.equal(partAt(host, "left").style.tip, "#ffb523");
    assert.equal(host.port, undefined);
  }
  for (const hub of [true, false]) {
    for (const bend of [0, 20, 40]) {
      const shape = wingSurface({ ...wing(hub ? "hub" : "right"), bend }, hub);
      const { position, normal, color } = shape.attributes;
      assert(position.count < 2000);
      assert.equal(color.count, position.count);
      assert.equal(normal.count, position.count);
      const v = new Vector3();
      for (let i = 0; i < position.count; i++) {
        assert(v.fromBufferAttribute(position, i).length() < 1.3);
        assert(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
      }
      const index = shape.index.array;
      const edges = new Map();
      for (let i = 0; i < index.length; i += 3) {
        const tri = index.slice(i, i + 3);
        assert.equal(new Set(tri).size, 3);
        for (let j = 0; j < 3; j++) {
          const a = tri[j],
            b = tri[(j + 1) % 3];
          assert(a < position.count);
          edges.set(a + "/" + b, (edges.get(a + "/" + b) ?? 0) + 1);
        }
      }
      for (const [key, count] of edges) {
        assert.equal(count, 1);
        assert(edges.has(key.split("/").reverse().join("/")));
      }
      shape.dispose();
    }
  }
  const w = wingWorld("Hub"),
    mill = one(w, "mill"),
    pilot = one(w, "pilot");
  const left = partAt(pilot, "left");
  const old = cp(w),
    pin = capture({ world: w, id: "test" }, "Before");
  const yellow = { ...left.style, tip: "#ffb523", span: 115, bend: 30 };
  const preview = previewFitting(w, native, pilot.id, "left", yellow);
  assert.deepEqual(old, w);
  const ops = preview.confirm(w, native);
  assert.throws(() => act(w, ops, "typed"));
  assert.deepEqual(old, w);
  act(w, ops);
  assert.equal(partAt(pilot, "left").id, left.id);
  assert.deepEqual(
    pilot.mounts.parts.map((p) => p.id),
    one(old, "pilot").mounts.parts.map((p) => p.id),
  );
  assert.equal(partAt(pilot, "left").style.tip, "#ffb523");
  assert.deepEqual(partAt(pilot, "right"), partAt(one(old, pilot.id), "right"));
  assert.deepEqual(one(w, "guji").mounts, one(old, "guji").mounts);
  assert.deepEqual(w.circuit, old.circuit);
  assert.equal(w.seq, old.seq);
  assert.deepEqual(forkSnapshot(pin).world, old);
  assert.throws(() => act(w, ops));
  assert.throws(() => preview.confirm(w, native));
  const restored = await restore(w);
  for (let i = 0; i < 13; i++) {
    const bill = step(w);
    assert.deepEqual(step(restored), bill);
    assert.deepEqual(step(old), bill);
    assert.equal(bill.sources[0].used ?? 0, i < 12 ? 1 : 0);
    assert.equal(one(w, "bloom").port.profile.stock[0].amount, Math.max(0, 11 - i));
    assert.equal(wingState(w, mill, partAt(mill, "hub")), i < 12 ? "moving" : "unpowered");
    assert.deepEqual(pilot.data, one(old, "pilot").data);
    assert.equal(pilot.y, undefined);
  }
  const a = partAt(mill, "hub").phase;
  step(w);
  step(restored);
  assert.equal(partAt(mill, "hub").phase, a);
  assert.deepEqual(plain(w), plain(restored));
  fit(w, mill, "hub", { ...wing("hub"), drive: "still", joint: "fixed" });
  assert.equal(wingState(w, mill, partAt(mill, "hub")), "stopped");
  step(w);
  assert.equal(partAt(mill, "hub").phase, a);
  fit(w, mill, "hub", wing("hub"));
  step(w);
  assert.notEqual(partAt(mill, "hub").phase, a);
  w.env.wind = 0;
  assert.equal(wingState(w, mill, partAt(mill, "hub")), "stopped");
  console.log("Three hosts, independent paint, preview, restore, outage, fixed stop and wind passed.");
  {
    const kitchen = sharedMarket("Memory");
    step(kitchen);
    const e = one(kitchen, "b"),
      records = cp(e.port);
    const rest = cp(kitchen);
    fit(kitchen, e, "left", wing("left"));
    fit(kitchen, e, "left", yellow);
    assert.deepEqual(e.port, records);
    assert.throws(() => previewFitting(kitchen, native, e.id, "left", { ...yellow, drive: "light" }));
    assert.deepEqual(e.port, records);
    for (let i = 0; i < 10; i++) {
      const l = [],
        r = [];
      advance(kitchen, native, [], undefined, undefined, { receipts: l });
      advance(rest, native, [], undefined, undefined, { receipts: r });
      assert.deepEqual(l, r);
    }
    assert.deepEqual(e.mind, one(rest, "b").mind);
    assert.deepEqual(
      [e.x, e.z, e.data.hunger],
      [one(rest, "b").x, one(rest, "b").z, one(rest, "b").data.hunger],
    );
  }
  {
    const desk = start("Workshop", "blank", 67);
    const flower = make(desk, native.petals, 1, 0);
    const e = make(desk, native.rock, 0, 1);
    const mount = (e, profile) => applyAbility(desk, e, { kind: "install", profile });
    mount(flower, generator("always", 8, 0));
    const old = cp(desk);
    const light = { ...wing("left"), drive: "light" };
    const plan = previewFitting(desk, native, e.id, "left", light);
    assert(plan.newLamp && plan.notes.some((s) => s.includes("分到 1")));
    assert.deepEqual(desk, old);
    act(desk, plan.confirm(desk, native));
    fit(desk, e, "right", light);
    assert.equal(desk.circuit.loads.length, 1);
    assert.equal(step(desk).charges.length, 1);
    assert.equal(flower.port.profile.stock[0].amount, 7);
    for (const p of e.mounts.parts) assert.equal(wingState(desk, e, p), "moving");
    const bound = partAt(e, "left");
    applyAbility(desk, e, { kind: "detach", binding: e.port.binding });
    mount(e, appliance("lit", 5));
    step(desk);
    assert.equal(wingState(desk, e, bound), "unpowered");
    fit(desk, e, "left", light);
    assert.equal(wingState(desk, e, partAt(e, "left")), "moving");
    assert.equal(wingState(desk, e, partAt(e, "right")), "unpowered");
    fit(desk, e, "left");
    assert.equal(partAt(e, "left"), undefined);
    assert.equal(desk.circuit.loads.length, 1);
    fit(desk, e, "left", light);
    assert.notEqual(partAt(e, "left").id, bound.id);
    validateFittings(desk);
  }
  for (const change of [
    (f) => f.parts.push(f.parts[0]),
    (f) => (f.version = 3),
    (f) => (f.parts[0].phase = 240),
    (f) => (f.parts[0].style.tip = "blue"),
    (f) => (f.parts[0].style.joint = "axle"),
    (f) => (f.parts[0].style.span = 700),
    (f) => (f.parts[0].style.drive = "flight"),
    (f) => (f.parts[0].style.script = "arbitrary"),
    (f) => (f.parts[0].lamp = "b1"),
  ]) {
    const bad = cp(w);
    change(one(bad, "pilot").mounts);
    await assert.rejects(restore(bad));
  }
  {
    const test = start("Budgets", "blank", 68);
    for (let i = 0; i < maxFittings; i++)
      applyFitting(test, make(test, native.rock, 1, 1), {
        socket: "hub",
        revision: 0,
        style: wing("hub"),
      });
    const last = make(test, native.rock, 0, 1);
    const before = cp(test);
    assert.throws(() => applyFitting(test, last, { socket: "hub", revision: 0, style: wing("hub") }));
    assert.deepEqual(test, before);
  }
  {
    const group = new Group(),
      model = new MountedParts(group);
    const update = () => model.update(w, pilot, native.puff, 0.05, false);
    update();
    assert.equal(group.children.length, 1);
    assert.equal(model.root.children.length, 2);
    const first = model.root.children[0];
    for (let i = 0; i < 24; i++) {
      step(w);
      update();
    }
    assert.equal(model.root.children[0], first);
    const bounds = new Box3().setFromObject(group);
    assert(bounds.min.y >= 0);
    assert(bounds.min.x < -0.65 && bounds.max.x > 0.65);
    const ray = new Raycaster(new Vector3(0.64, 0.51, 2), new Vector3(0, 0, -1));
    assert(ray.intersectObjects(model.root.children, true).length);
    fit(w, pilot, "left");
    fit(w, pilot, "right");
    update();
    assert.equal(model.root.children.length, 0);
  }
  {
    const doc = globalThis.document;
    try {
      globalThis.document = {
        createElement: () => ({
          getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
        }),
      };
      const scene = new Scene(),
        e = one(w, "guji");
      const a = new Actor(w, e, native.guji, scene, 0, true, assert.fail);
      const before = cp(w);
      for (let i = 0; i < 30; i++) a.step(w, e, i / 30, 1 / 30, i, 0, 0.35, 1);
      assert.deepEqual(w, before);
      assert.equal(a.mounts.root.parent, a.group);
      a.dispose();
      assert.equal(scene.children.length, 0);
    } finally {
      if (doc === undefined) delete globalThis.document;
      else globalThis.document = doc;
    }
  }
  const legacy = start("Old", "island", 91);
  assert.deepEqual(plain(await restore(legacy)), plain(legacy));
  console.log("Mesh closure, transforms, picking, identity, capacity and rejection cases passed.");
} finally {
  globalThis.fetch = fetcher;
  await s.close();
}
