import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createServer } from "vite";

const server = await createServer({
  mode: "lite",
  appType: "custom",
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
globalThis.indexedDB = indexedDB;
try {
  const load = (name) => server.ssrLoadModule("/src/engine/" + name + ".ts");
  const { native } = await load("library");
  const { relayWorld } = await load("living/relay-world");
  const { sharedMarket } = await load("living/shared-market");
  const { advance, editSnapshot } = await load("rules");
  const { one } = await load("types");
  const { observeResource, resourceChoices } = await load("resource-window");
  const { decayReceipt } = await load("living/meter-events");
  const { readFrame } = await load("observation");
  const { capture, forkSnapshot } = await load("snapshots");
  const copy = structuredClone;
  const food = { id: "basket", metric: "freshness" };
  const start = (w) => observeResource(w, native, food);
  globalThis.fetch = () => assert.fail("unexpected network");
  const step = (w, watch, amend) => {
    const prior = w.serial,
      bills = [],
      actions = [];
    advance(w, native, [], undefined, undefined, { actions }, bills);
    amend?.(w, bills, actions);
    assert.equal(watch.record(w, prior, bills[0], actions), true);
    return watch.snapshot(w);
  };
  const checkPrivacy = (v) =>
    assert.doesNotMatch(
      JSON.stringify(v),
      /SENTINEL|basket|guide|runner|command\d|archive|recording|dialogue|星灯|菇篮|小橙|\.chilled|sourceCode/,
    );
  {
    const w = relayWorld(false);
    w.name = "SENTINEL-island";
    one(w, "basket").name = "SENTINEL-food";
    w.archive.push({
      time: w.minute,
      request: "SENTINEL-text",
      answer: "SENTINEL-answer",
      recording: "SENTINEL-audio",
    });
    w.laws.push({
      id: "custom",
      on: false,
      title: "SENTINEL-law",
      code: "SENTINEL-source",
      active: [],
      memory: {},
      affected: [],
    });
    const original = copy(w),
      watch = start(w),
      reference = copy(w);
    const initial = watch.snapshot(w);
    assert.deepEqual(w, original);
    assert.equal(initial.samples.length, 1);
    assert.equal(initial.evidence.root, null);
    checkPrivacy(initial);
    const snap = step(w, watch);
    advance(reference, native, []);
    assert.deepEqual(w, reference);
    assert(!watch.current(w, initial));
    assert(watch.current(w, snap));
    assert.equal(snap.minute, readFrame(w, native).minute);
    assert.equal(snap.serial, w.serial);
    assert.deepEqual(
      snap.samples.map((s) => s.value),
      [100, 99],
    );
    const root = snap.evidence.events.find((t) => t.no === snap.evidence.root);
    assert.deepEqual(root.change, { before: 100, after: 99 });
    assert(snap.evidence.complete);
    const meter = snap.evidence.events.find((t) => t.allocation?.reason === "yielded");
    assert.equal(meter.allocation.requested, 1);
    assert.equal(meter.allocation.received, 0);
    assert(
      meter.parents.includes(snap.evidence.events.find((t) => t.allocation?.reason === "running").no),
    );
    const cut = watch.snapshot(w, meter.no - 1);
    assert.equal(cut.evidence.complete, false);
    assert(cut.evidence.events.every((t) => t.no < meter.no));
    assert.deepEqual(cut.samples, snap.samples);
    assert.equal(cut.revision, snap.revision);
    assert.throws(() => watch.snapshot(w, -1));
    assert.throws(() => watch.snapshot(w, w.serial + 1));
    assert.throws(() => watch.snapshot(w, NaN));
    const next = step(w, watch);
    assert(next.evidence.complete);
    assert(next.evidence.events.some((e) => e.minute === initial.minute && e.source === "law"));
    checkPrivacy(next);
    const draft = copy(next);
    next.samples[0].value = 456;
    next.evidence.events[0].parents.push(900);
    assert.deepEqual(watch.snapshot(w), draft);
    const branch = forkSnapshot(capture({ id: "source", world: w }, "Start"));
    assert(!watch.current(branch.world, draft));
    assert.notEqual(start(branch.world).snapshot(branch.world).branchRef, draft.branchRef);
    editSnapshot(
      w,
      native,
      {
        origin: "control",
        ops: [{ op: "change", id: "guide", name: "Changed" }],
        cn: "Rename",
        en: "",
        species: [],
        laws: [],
      },
      "Rename",
    );
    assert.equal(w.minute, draft.minute);
    assert(!watch.current(w, draft));
    assert.throws(() => watch.snapshot(w), /过期/);
  }
  {
    const { install } = await load("living/programs");
    const w = relayWorld(false);
    install(w, {
      op: "task",
      name: "Set freshness",
      control: { mode: "once", effect: "set", to: "basket.fresh", value: 50 },
    });
    const watch = start(w);
    const mixed = step(w, watch);
    assert.deepEqual(
      mixed.samples.map((s) => s.value),
      [100, 49],
    );
    const decay = w.history.find((t) => t.no === w.evidence["basket.fresh"]);
    assert.deepEqual(decayReceipt(decay), { id: "basket", before: 50, after: 49 });
    assert.equal(decayReceipt(copy(decay)), undefined);
    assert.equal(mixed.evidence.complete, false);
    assert.equal(mixed.evidence.root, null);
    assert.deepEqual(mixed.evidence.events, []);
    const next = step(w, watch);
    assert.equal(next.evidence.complete, true);
    assert.deepEqual(next.evidence.events.find((t) => t.no === next.evidence.root).change, {
      before: 49,
      after: 48,
    });
  }
  for (const mode of ["copied", "different-after", "different-actor"]) {
    const w = relayWorld(false),
      watch = start(w);
    const snap = step(w, watch, (world) => {
      const i = world.history.findIndex((t) => t.no === world.evidence["basket.fresh"]);
      if (mode === "copied") world.history[i] = copy(world.history[i]);
      if (mode === "different-after") one(world, "basket").data.fresh = 88;
      if (mode === "different-actor") world.history[i].actors = ["guide"];
    });
    assert.equal(snap.evidence.root, null);
    assert.equal(snap.evidence.complete, false);
    assert.deepEqual(snap.evidence.events, []);
    assert.equal(snap.samples.at(-1).value, mode === "different-after" ? 88 : 99);
  }
  for (const mode of ["missing", "duplicate", "cycle", "no-bill", "wrong-minute", "unknown"]) {
    const w = relayWorld(false),
      watch = start(w);
    const snap = step(w, watch, (world, bills) => {
      const row = world.history.find((t) => t.facts?.[1] === "yielded");
      if (mode === "missing") world.history = world.history.filter((t) => t !== row);
      if (mode === "duplicate") world.history.push(copy(row));
      if (mode === "cycle") row.parents.push(row.no);
      if (mode === "unknown") row.basis = "unknown";
      if (mode === "no-bill") bills.length = 0;
      if (mode === "wrong-minute") bills[0].minute--;
    });
    if (mode !== "wrong-minute" && mode !== "no-bill") assert(!snap.evidence.complete);
    if (mode !== "unknown")
      assert(!snap.evidence.events.some((t) => t.allocation?.reason === "yielded"));
    assert.equal(snap.samples.at(-1).value, 99);
  }
  {
    const w = sharedMarket("Synthetic");
    const watch = observeResource(w, native, { id: "near", metric: "stock", key: "snack" });
    const snap = step(w, watch);
    assert.deepEqual(
      snap.samples.map((r) => r.value),
      [1, 0],
    );
    const result = snap.evidence.events.find((e) => e.no === snap.evidence.root);
    assert.deepEqual(result.change, { before: 1, after: 0 });
    assert.equal(result.source, "system");
    assert.doesNotMatch(JSON.stringify(snap), /snack|near|SENTINEL/);
    one(w, "near").port.binding = "b999";
    assert(!watch.current(w, snap));
  }
  {
    const w = relayWorld(false),
      watch = start(w);
    assert.throws(() => observeResource(w, native, { id: "runner", metric: "freshness" }));
    const original = copy(w);
    for (let n = 0; n < 100; n++) {
      const snap = step(w, watch);
      assert(snap.samples.length <= 31 && snap.evidence.events.length <= 32);
      advance(original, native, []);
    }
    assert.deepEqual(w, original);
    const snap = watch.snapshot(w);
    watch.stop();
    assert(!watch.current(w, snap));
    assert.throws(() => watch.snapshot(w));
    const late = start(w);
    const before = w.serial;
    advance(w, native, []);
    advance(w, native, []);
    assert(!late.record(w, before));
  }
  {
    const { previewRelation } = await load("relations");
    const { relationPhrase } = await load("phrases");
    const w = relayWorld(false);
    const plan = previewRelation(w, relationPhrase("优先冷藏到 19:04，优先级 10"));
    assert.equal(plan.status, "ready");
    editSnapshot(
      w,
      native,
      { origin: "control", ops: [plan.operation], species: [], laws: [], cn: "Update", en: "" },
      "Update",
    );
    const watch = start(w);
    const cutoff = w.minute + 4;
    for (let i = 0; i < 4; i++) assert.equal(step(w, watch).validThrough, cutoff);
    assert.equal(step(w, watch).validThrough, undefined);
    const scripted = relayWorld(false);
    scripted.laws.push({
      id: "test",
      title: "SENTINEL",
      on: true,
      code: "SENTINEL",
      active: [],
      memory: {},
      affected: [],
    });
    const snap = start(scripted).snapshot(scripted);
    assert.equal(snap.validThrough, scripted.minute);
    checkPrivacy(snap);
  }
  {
    const w = relayWorld(false);
    const box = one(w, "basket");
    const stock = observeResource(w, native, { id: box.id, metric: "servings" });
    const atStart = stock.snapshot(w);
    assert.equal(atStart.unit, "portion");
    assert.equal(atStart.samples[0].value, 1);
    const observed = start(w);
    one(w, "basket").fx.fresh = 8;
    assert.equal(observed.snapshot(w).samples[0].value, 100);
    const original = observed.snapshot(w);
    for (const key of ["revision", "serial", "minute", "branchRef", "worldRef"])
      assert(!observed.current(w, { ...original, [key]: original[key] + 1 }));
    box.data.visible = false;
    assert.throws(() => observed.snapshot(w), /过期/);
    assert(!stock.current(w, atStart));
  }
  {
    const { orchardWorld } = await load("living/orchard-world");
    const w = orchardWorld("SENTINEL");
    const fruit = observeResource(w, native, { id: "peach", metric: "fruit" });
    const next = step(w, fruit);
    assert.equal(next.unit, "fruit");
    assert.equal(next.samples.at(-1).value, one(w, "peach").data.fruit);
    checkPrivacy(next);
  }
  globalThis.BroadcastChannel = undefined;
  globalThis.window = {
    setTimeout: (fn, ms) => {
      const t = setTimeout(fn, ms);
      t.unref();
      return t;
    },
    clearTimeout,
    addEventListener() {},
  };
  globalThis.document = { hidden: false, addEventListener() {} };
  globalThis.sessionStorage = { getItem: () => null, removeItem: () => {}, setItem: () => {} };
  const storage = await load("storage");
  await storage.open();
  const { Game } = await load("game");
  const g = new Game();
  g.status = "ready";
  await g.createRelay(false);
  const first = g.watchResource(food);
  const watch = g.watchResource(food);
  assert.throws(() => first.snapshot());
  first.stop();
  const saved = copy(g.w);
  g.play(20);
  await g.step(8);
  g.pause();
  const snap = watch.snapshot();
  assert.equal(snap.samples.length, 9);
  assert.equal(snap.samples.at(-1).value, 92);
  assert(watch.current(snap));
  assert(snap.evidence.events.some((t) => t.allocation?.reason === "yielded"));
  for (let i = 0; i < 8; i++) advance(saved, native, []);
  assert.deepEqual(g.w, saved);
  g.apply("Move", [{ op: "place", id: "guide", x: 1, z: 0 }]);
  assert(!watch.current(snap));
  const editWatch = g.watchResource(food);
  const later = editWatch.snapshot();
  g.undo();
  assert(!editWatch.current(later));
  const next = g.watchResource(food);
  const last = next.snapshot();
  await g.createRelay(true);
  assert(!next.current(last));
  await g.persist();
  assert.doesNotMatch(JSON.stringify(await storage.getWorld(g.book.id)), /branchRef|worldRef/);
  {
    await g.createRelay(false);
    g.panel("laws");
    const { initialGoal, goalOptions, goalResource } = await load("island-goals");
    const box = one(g.w, "basket"),
      power = one(g.w, "blossom");
    assert.deepEqual(resourceChoices(box)[0], food);
    assert(resourceChoices(box).some((s) => s.metric === "servings"));
    const list = goalOptions(g.w);
    const stock = list.find((c) => c.kind === "stock" && c.id === power.id);
    const fresh = list.find((c) => c.kind === "fresh" && c.id === box.id);
    assert.deepEqual(goalResource(g.w, fresh), food);
    assert(
      resourceChoices(power).some((s) => s.metric === "stock" && s.key === goalResource(g.w, stock).key),
    );
    const prior = power.port.binding;
    power.port.binding = "changed";
    assert.equal(goalResource(g.w, stock), undefined);
    power.port.binding = prior;
    const begin = g.w.minute;
    g.setIslandGoal({ ...initialGoal(g.w), minutes: 4 }, g.w);
    const inspect = g.watchResource(food);
    const first = inspect.snapshot();
    for (const minutes of [-1, 0, 1.5, 4, Infinity, NaN]) await g.stepForReading(first, minutes);
    await g.stepMinute();
    assert.equal(g.w.minute, begin);
    await g.stepForReading(first, 3);
    assert.deepEqual(
      inspect.snapshot().samples.map((v) => v.value),
      [100, 99, 98, 97],
    );
    await g.stepForReading(first, 1);
    assert.equal(g.w.minute, begin + 3);
    await g.stepForReading(inspect.snapshot(), 3);
    assert.equal(g.w.minute, begin + 4);
    assert(g.book.goal.result);
    const last = inspect.snapshot();
    inspect.stop();
    await g.stepForReading(last, 1);
    assert.equal(g.w.minute, begin + 4);
  }
  {
    await g.createRelay(false);
    g.panel("detail");
    const inspect = g.watchResource(food);
    const atStart = inspect.snapshot();
    const release = Promise.withResolvers();
    const previous = g.runner.exec;
    g.w.laws.push({ on: true });
    g.runner.exec = () => release.promise;
    const pending = g.stepForReading(atStart, 3);
    inspect.stop();
    g.w.laws.pop();
    release.resolve([]);
    await pending;
    g.runner.exec = previous;
    assert.equal(g.w.minute, atStart.minute);
    const fresh = g.watchResource(food);
    await g.stepForReading(fresh.snapshot(), 1);
    assert.equal(g.w.minute, atStart.minute + 1);
    fresh.stop();
  }
  console.log(
    "Local resource windows: receipts, causality, missing evidence, bounded sampling, branches, batch play and privacy passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
