import assert from "node:assert/strict";
import { Scene } from "three";
import { createServer } from "vite";
const s = await createServer({
  mode: "lite",
  appType: "custom",
  server: { watch: null, ws: false, hmr: false, middlewareMode: true },
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const get = (n) => s.ssrLoadModule("/src/engine/" + n + ".ts");
  const { start, native, make, edge, inland } = await get("library");
  const { advance } = await get("rules");
  const { restoreCopy } = await get("backup");
  const { one, trace, heading, visible } = await get("types");
  const { worldY, elevation } = await get("position");
  const { groundAt, readObject, readFrame, objectTrail, navigationOverlay } = await get("observation");
  const { capture, forkSnapshot } = await get("snapshots");
  const { relayWorld } = await get("living/relay-world");
  const { orchardWorld } = await get("living/orchard-world");
  const { sharedMarket } = await get("living/shared-market");
  const { terrain, index, island } = await get("living/perception");
  const { remember } = await s.ssrLoadModule("/src/cinema/memory.ts");
  const { canSuspendScene } = await s.ssrLoadModule("/src/art/frame-rate.ts");
  assert.equal(canSuspendScene(true, true, false), false);
  assert.equal(canSuspendScene(true, true, true), true);
  assert.equal(canSuspendScene(true, false, false), true);
  assert.equal(canSuspendScene(false, true, true), false);
  globalThis.fetch = () => assert.fail("No network for observation");
  const plain = (w) => JSON.parse(JSON.stringify({ ...w, name: "" }));
  const restore = async (world) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, book: { world }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const freeze = (x) => {
    if (!x || typeof x !== "object" || Object.isFrozen(x)) return x;
    for (const v of Object.values(x)) freeze(v);
    return Object.freeze(x);
  };
  const step = (w) => {
    const receipts = [],
      actions = [],
      bills = [];
    advance(w, native, [], undefined, undefined, { actions, receipts }, bills);
    return { receipts, actions, bills };
  };
  for (const initial of [
    relayWorld(false),
    orchardWorld("Garden"),
    sharedMarket("Pair"),
    start("Old", "island", 120),
  ]) {
    const a = structuredClone(initial),
      b = structuredClone(a);
    let c = await restore(initial);
    for (let i = 0; i < 110; i++) {
      const plainStep = step(a);
      const frame = readFrame(b, native);
      assert.equal(frame.minute, b.minute);
      assert.deepEqual(
        frame.events,
        b.history.map((t) => t.no),
      );
      // Reading more or fewer frames, including skipping nine frames, must
      // have no effect on the next decision, event or meter payment.
      if (i % 10 === 0) {
        const world = freeze(structuredClone(b));
        assert.deepEqual(readFrame(world, native), frame);
        for (const item of frame.items) {
          const e = one(world, item.id);
          assert.deepEqual(readObject(world, e, native), item);
          assert.deepEqual(
            [item.x, item.y, item.z, item.facing],
            [e.x, worldY(world, e), e.z, heading(e)],
          );
          objectTrail(world, item);
        }
        navigationOverlay(world, native, frame.items[0].id);
      }
      for (const e of c.entities.filter(visible)) readObject(c, e, native);
      assert.deepEqual(step(b), plainStep);
      assert.deepEqual(step(c), plainStep);
      if (i === 34) c = await restore(c);
    }
    assert.deepEqual(b, a);
    assert.deepEqual(plain(c), plain(a));
    assert.deepEqual(readFrame(c, native), readFrame(a, native));
  }
  const w = relayWorld(false);
  const actor = one(w, "runner");
  const priorHunger = actor.data.hunger;
  actor.data.hunger = 81.2;
  const score = readObject(w, actor, native);
  assert(score.facts.includes("饥饿 82") && !score.issue.includes("很饿"));
  actor.data.hunger = priorHunger;
  step(w);
  const light = readObject(w, one(w, "guide"), native);
  const cold = readObject(w, one(w, "basket"), native);
  assert.equal(light.status, true);
  assert.equal(cold.status, false);
  assert.deepEqual(cold.issue, ["冷藏停机"]);
  const trail = objectTrail(w, cold);
  assert(
    trail.some(
      (t) => t.kind === "entry" && t.rule === w.programs[0].id && t.ruleName === w.programs[0].name,
    ),
  );
  assert(trail.some((t) => t.kind === "entry" && t.title.includes("让位")));
  const snap = capture({ world: w, id: "test" }, "First minute");
  const saved = readFrame(w, native);
  for (let i = 0; i < 30; i++) step(w);
  assert.equal(readObject(w, one(w, "basket"), native).status, true);
  const branch = forkSnapshot(snap);
  assert.deepEqual(readFrame(branch.world, native), saved);
  const earlier = structuredClone(snap.world);
  for (let i = 0; i < 30; i++) step(branch.world);
  assert.deepEqual(branch.world, w);
  assert.deepEqual(snap.world, earlier);
  // Use the actual Three.js transforms on resume. Only the shared halo
  // texture needs a canvas, its pixels are not part of this comparison.
  {
    const { Actor } = await s.ssrLoadModule("/src/art/figures.ts");
    const scene = new Scene();
    const savedDocument = globalThis.document;
    try {
      globalThis.document = {
        createElement(name) {
          assert.equal(name, "canvas");
          return {
            getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
          };
        },
      };
      for (const id of ["runner", "guide", "basket"]) {
        const e = one(earlier, id);
        const projection = new Actor(earlier, e, native[e.kind], scene, 0, true, assert.fail);
        for (const live of [earlier, w]) {
          const current = one(live, id);
          const view = readObject(live, current, native);
          projection.step(live, current, 0, 0.016, 0, 1, 0, 1, { walk: 0, travel: 0 });
          const { position, rotation } = projection.group;
          assert(Math.hypot(position.x - view.x, position.y - view.y, position.z - view.z) < 1e-8);
          assert(Math.abs(Math.sin((rotation.y - view.facing) / 2)) < 1e-8);
          if (view.wire === "lit") assert.equal(projection.halo.visible, view.status);
        }
        projection.dispose();
      }
    } finally {
      if (savedDocument === undefined) delete globalThis.document;
      else globalThis.document = savedDocument;
    }
  }
  const copy = structuredClone(w);
  copy.archive.push({ time: w.minute, request: "test", answer: "OK", cn: "好" });
  const film = remember(
    earlier,
    copy,
    { origin: "typed", laws: [], ops: [{ op: "change", id: "guide" }] },
    ["guide"],
  );
  const prior = readFrame(film.before, native);
  assert.equal(prior.minute, saved.minute);
  assert.equal(prior.items.find((q) => q.id === "basket").status, false);
  assert.equal(readFrame(film.after, native).items.find((q) => q.id === "basket").status, true);
  assert.deepEqual(prior.events, []);
  for (let i = 0; i < 185; i++)
    trace(earlier, { source: "nature", title: "other", en: "", why: "", actors: [] });
  const stale = readObject(earlier, one(earlier, "basket"), native);
  assert.deepEqual(stale.issue, []);
  assert.equal(stale.evidence, undefined);
  {
    const arena = start("Ground", "blank", 103);
    assert.equal(groundAt(arena, { x: 5.41, z: 0 }).land, false);
    assert.equal(groundAt(arena, { x: 5.35, z: 0 }).land, true);
    arena.mode = "island";
    const pad = make(arena, native.isle, 7, 0, { id: "extra", data: { size: 1.2, y: 1.4 } });
    const bird = make(arena, native.puff, 7, 0, { data: { autonomy: true } });
    const map = readFrame(freeze(structuredClone(arena)), native);
    const q = map.items.find((item) => item.id === bird.id);
    assert.equal(q.ground.cell, -1);
    assert(q.ground.land && q.ground.height > 1);
    assert.equal(q.y, worldY(arena, bird));
    for (const [i, { shore, walk }] of map.coast.points.entries()) {
      const a = (i / 160) * 2 * Math.PI;
      assert(Math.abs(Math.hypot(shore.x, shore.z) - edge(a, arena.seed)) < 1e-10);
      assert(Math.abs(Math.hypot(walk.x, walk.z) - (edge(a, arena.seed) - 0.73)) < 1e-10);
    }
    const cells = terrain(arena, native, island);
    const grid = navigationOverlay(arena, native, bird.id);
    assert.deepEqual(
      grid.cells.map((p) => index(island, p)),
      cells.nodes.flatMap((p, i) => (cells.walls[i] ? [] : [i])),
    );
    for (const p of cells.nodes)
      assert.deepEqual(groundAt(arena, p), {
        land: inland(arena, p.x, p.z),
        height: elevation(arena, p.x, p.z),
        cell: index(island, p),
      });
    pad.data.visible = false;
    assert(!readFrame(arena, native).items.some((item) => item.id === pad.id));
    arena.entities = arena.entities.filter((e) => e !== pad);
    assert(!groundAt(arena, bird).land);
  }
  console.log(
    "Read-only projections, terrain, observed power trail, decision and replay equivalence passed.",
  );
} finally {
  globalThis.fetch = original;
  await s.close();
}
