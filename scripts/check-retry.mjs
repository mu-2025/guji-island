import assert from "node:assert/strict";
import { indexedDB, IDBKeyRange } from "fake-indexeddb";
import { createServer } from "vite";
import { example } from "./protocol-examples.mjs";

Object.assign(globalThis, { indexedDB, IDBKeyRange });
const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const originalFetch = globalThis.fetch;
try {
  const load = (path) => server.ssrLoadModule("/" + path + ".ts");
  const { initial, play, confirmChange, retry, encode, replay, compare, journalKey, ManualWind } =
    await load("examples/habitat/windmill/retry");
  const { adjust, startNight, stepNight, dusk, length } = await load(
    "examples/habitat/windmill/scenario",
  );
  const { causes } = await load("src/engine/causes");
  const { forkSnapshot } = await load("src/engine/snapshots");
  const store = await load("src/engine/storage");
  const { act, put } = await load("examples/habitat/scenes");
  const { one } = await load("src/engine/types");
  const { restoreCopy } = await load("src/engine/backup");
  let requests = 0;
  globalThis.fetch = () => {
    requests++;
    throw Error("Offline");
  };
  const until = (round, minute) => {
    while (round.night.world.minute < minute) round = play(round);
    return round;
  };
  const end = dusk + length;
  const baseline = until(initial(), end);
  // The same timeline, not the same freedom to edit the external supply.
  const locked = initial("playtest");
  assert.notEqual(journalKey(locked), journalKey(initial()));
  assert.deepEqual(until(locked, end).night, baseline.night);
  const strong = { op: "wind", level: 2 };
  const unlimited = until(confirmChange(initial(), strong), end);
  assert.equal(unlimited.night.arrived, dusk + 12);
  assert.equal(unlimited.records.at(-1).fresh, 100);
  assert.throws(() => confirmChange(locked, strong), ManualWind);
  assert.throws(() => replay(encode(unlimited), "playtest"), ManualWind);
  assert.deepEqual(replay(encode(unlimited)).round, unlimited);
  assert.equal(locked.records.length, 0);
  const change = { minute: dusk + 12, first: "catch.chilled" };
  const { round, comparison } = replay(encode(baseline, change), "playtest");
  assert.equal(round.mode, "playtest");
  assert.equal(comparison.alternate.mode, "playtest");
  assert.deepEqual(comparison.delta, { arrival: 4, freshness: 52 });
  const cold = until(confirmChange(locked, { op: "priority", first: "catch.chilled" }), end);
  const early = until(
    confirmChange(locked, {
      op: "relation",
      request: {
        version: 1,
        op: "add",
        field: "chilled",
        value: true,
        when: "always",
        unless: "nightOutside",
        priority: 5,
      },
    }),
    end,
  );
  assert(early.night.arrived < cold.night.arrived);
  assert(early.records.at(-1).fresh < cold.records.at(-1).fresh);
  assert(early.records.at(-1).fresh > baseline.records.at(-1).fresh);
  assert.deepEqual(
    early.records.map((r) => r.bill.supply),
    cold.records.map((r) => r.bill.supply),
  );
  const afterWind = baseline.records[26];
  const w = afterWind.after.world;
  const history = structuredClone(w.history);
  const trail = causes(w.history, afterWind.cause);
  assert.deepEqual(w.history, history);
  assert(trail.every((t) => t.kind === "entry"));
  assert.deepEqual(
    trail.map((t) => t.entry.title),
    [
      "鲜鱼 鲜度下降",
      "冷藏箱 未运行",
      "冷藏箱 · 让位给路灯",
      "路灯 · 获得供电",
      "本分钟可供电 1 单位",
      "风力减弱为微风",
    ],
  );
  assert.equal(w.evidence["catch.fresh"], afterWind.cause);
  const without = history.filter((t) => t.no !== trail[2].entry.no);
  without.push({ ...trail[2].entry, no: 700, title: "unrelated" });
  assert.deepEqual(
    causes(without, afterWind.cause).map((t) => t.kind),
    ["entry", "entry", "missing"],
  );
  const duplicate = [...history, trail[2].entry];
  assert.equal(causes(duplicate, afterWind.cause).at(-1).kind, "missing");
  assert.equal(causes([], undefined)[0].kind, "empty");
  assert.equal(causes([], 42)[0].kind, "missing");
  assert.equal(causes([{ no: 1, parents: [] }], 1).at(-1).kind, "unknown");
  assert.equal(
    causes(
      [
        { no: 1, parents: [2] },
        { no: 2, parents: [1] },
      ],
      1,
    ).at(-1).kind,
    "cycle",
  );
  assert.deepEqual(
    causes(history, afterWind.cause, 3).map((t) => t.kind),
    ["entry", "entry", "limit"],
  );
  assert.equal(
    causes(
      [
        { no: 1, parents: [2, 3] },
        { no: 2, parents: [], basis: "observed" },
      ],
      1,
      2,
    ).at(-1).kind,
    "limit",
  );
  assert.equal(causes(history, afterWind.cause, 0).length, 1);
  assert.equal(causes(history, afterWind.cause, 2 ** 30).length, 6);

  const fixture = example("从同一快照重试");
  assert.equal(fixture.minute, end);
  const original = structuredClone(baseline);
  const fork = retry(baseline, fixture.choice);
  assert.equal(fork.left.key, fork.right.key);
  assert.equal(fork.left.start, fixture.choice.minute);
  assert.deepEqual(fork.delta, { arrival: 4, freshness: 52 });
  assert.deepEqual(compare(fork.right, fork.left), { arrival: -4, freshness: -52 });
  assert.equal(compare({ ...fork.left, key: "unknown" }, fork.right), undefined);
  assert.equal(compare({ ...fork.left, end: end - 1 }, fork.right), undefined);
  assert.deepEqual(compare(fork.left, { ...fork.right, arrived: undefined, fresh: undefined }), {
    arrival: undefined,
    freshness: undefined,
  });
  assert.throws(() => retry(baseline, { minute: dusk, first: "post.lit" }));
  assert.throws(() => retry(baseline, { minute: end, first: null }));
  assert.deepEqual(replay(JSON.stringify(fixture)).comparison.alternate, fork.alternate);
  assert.deepEqual(replay(encode(baseline, fixture.choice)).round, baseline);
  const independent = until(
    confirmChange(until(initial(), fixture.choice.minute), {
      op: "priority",
      first: fixture.choice.first,
    }),
    end,
  );
  assert.deepEqual(fork.alternate, independent);
  fork.alternate.records[0].before.world.entities[0].name = "changed";
  fork.alternate.night.world.history.length = 0;
  assert.deepEqual(baseline, original);

  const adjusted = until(
    confirmChange(
      until(confirmChange(initial(), { op: "wire", port: "post.lit", device: "beacon" }), dusk + 18),
      { op: "wind", level: 2 },
    ),
    end,
  );
  const second = retry(adjusted, fixture.choice);
  assert.equal(second.alternate.night.wind, 2);
  assert.equal(second.alternate.actions.length, adjusted.actions.length + 1);
  assert.equal(second.alternate.records[20].bill.supply, 2);
  assert.deepEqual(replay(encode(adjusted, fixture.choice)).comparison.alternate, second.alternate);
  assert(
    causes(adjusted.records[0].after.world.history, adjusted.records[0].cause).some(
      (t) => t.entry?.title === "接入信号灯",
    ),
  );
  const invalid = [
    {},
    null,
    { ...fixture, version: 2 },
    { ...fixture, minute: end + 1 },
    { ...fixture, choice: { ...fixture.choice, spent: 0 } },
    { ...fixture, choice: { minute: dusk - 1, first: null } },
    { ...fixture, actions: [{ minute: dusk, change: { op: "wire", port: "post.lit", device: "box" } }] },
    { ...fixture, actions: [{ minute: dusk, change: { op: "priority", first: null, fresh: 100 } }] },
    { ...fixture, actions: [{ minute: dusk, change: { op: "run", code: "ignored" } }] },
    { ...fixture, actions: Array(97).fill({ minute: dusk, change: { op: "wind", level: 2 } }) },
  ];
  for (const x of invalid) assert.throws(() => replay(JSON.stringify(x)));
  assert.throws(() => replay(" ".repeat(65537)));
  assert.throws(() => replay("{"));

  let full = initial();
  for (let i = 0; i < 96; i++) full = confirmChange(full, { op: "wind", level: i % 2 ? null : 1 });
  assert.throws(() => confirmChange(full, { op: "priority", first: null }));
  assert.throws(() => confirmChange(baseline, { op: "priority", first: null }));
  const limitPair = replay(encode(until(full, end), fixture.choice)).comparison;
  assert.equal(limitPair.alternate.actions.length, 97);
  assert.deepEqual(limitPair.delta, fork.delta);

  const crowded = startNight();
  crowded.world.env.wind = 1;
  one(crowded.world, "mill").data.power = 1;
  crowded.world.circuit.sources[0].capacity = 32;
  crowded.wind = 2;
  for (let i = 0; i < 20; i++) {
    const id = "extra" + i;
    put(crowded.world, "lamp", i, id, { provides: "light" });
    crowded.world.circuit.loads.push({
      device: id,
      target: id,
      field: "lit",
      priority: 1,
      connected: true,
      units: 1,
    });
  }
  const many = stepNight(crowded);
  assert.equal(many.record.bill.charges.length, 22);
  assert.equal(many.record.bill.remaining, 10);
  assert(many.record.bill.charges.every((r) => r.received === 1));
  assert(many.next.world.history.length < 20);
  assert.equal(many.next.world.evidence["extra19.lit"], undefined);
  assert.equal(one(many.next.world, "extra19").fx.lit, true);

  let tiny = startNight();
  for (let i = 0; i < length; i++) {
    tiny.world.history = [];
    const { record, next } = stepNight(tiny);
    assert.deepEqual(record.bill, baseline.records[i].bill);
    assert.equal(record.fresh, baseline.records[i].fresh);
    assert.equal(record.distance, baseline.records[i].distance);
    tiny = next;
  }
  assert.equal(tiny.arrived, baseline.night.arrived);
  const n = startNight();
  act(n.world, {
    op: "relate",
    id: "day",
    control: { to: "catch.chilled", value: true, when: [{ read: "sky.night", op: "eq", value: false }] },
  });
  const idle = stepNight(n);
  assert.equal(idle.record.rules[0].result, "等待条件");
  one(n.world, "box").data.provides = "water";
  const absent = stepNight(n);
  assert.equal(absent.record.bill.charges[1].reason, "incompatible");
  assert(
    causes(absent.next.world.history, absent.record.cause).some((t) =>
      t.entry?.title.includes("缺少所需能力"),
    ),
  );
  const cut = stepNight(adjust(startNight(), { op: "wire", port: "catch.chilled", device: null }));
  const cutTrail = causes(cut.next.world.history, cut.record.cause);
  assert(cutTrail.some((t) => t.entry?.title === "断开冷藏箱"));
  assert(!cutTrail.some((t) => t.entry?.title.includes("微风")));

  // Contemporaneous settings are not automatically causes. A zero
  // reading is different from a source the meter could not sample at all.
  const selected = adjust(startNight(), { op: "priority", first: "catch.chilled" });
  const outage = stepNight(adjust(selected, { op: "wind", level: 0 }));
  const chain = ({ next, record }) =>
    causes(next.world.history, record.cause).flatMap((t) => (t.kind === "entry" ? [t.entry] : []));
  assert.equal(outage.record.bill.sources[0].status, "measured");
  assert(chain(outage).some((e) => e.title === "风停了"));
  assert(!chain(outage).some((e) => e.title === "冷藏优先"));
  assert(chain(stepNight(selected)).some((e) => e.title === "冷藏优先"));
  assert(
    !chain(stepNight(adjust(selected, { op: "wind", level: 2 }))).some((e) => e.title === "冷藏优先"),
  );
  for (const [status, reason] of [
    ["disconnected", "电源已断开"],
    ["hidden", "电源不可见"],
    ["missing", "未找到电源"],
    ["unavailable", "没有有效功率"],
  ]) {
    const night = structuredClone(selected);
    const world = night.world;
    const mill = one(world, "mill");
    if (status === "disconnected") world.circuit.sources[0].connected = false;
    if (status === "hidden") mill.data.visible = false;
    if (status === "missing") world.entities = world.entities.filter((e) => e !== mill);
    if (status === "unavailable") {
      mill.data.windRotor = false;
      mill.data.power = "unknown";
    }
    const result = stepNight(night);
    assert.deepEqual(result.record.bill.sources, [{ id: "mill", supplied: 0, status }]);
    assert(chain(result).some((e) => e.why.includes(reason)));
    assert(!chain(result).some((e) => e.title === "微风" || e.title === "冷藏优先"));
    assert.equal(result.record.lost, 4);
  }
  for (const effect of ["set", "add"]) {
    const permanent = startNight();
    Object.assign(one(permanent.world, "mill").data, { windRotor: false, power: 1 });
    act(permanent.world, {
      op: "task",
      id: "cutPower",
      control: { to: "mill.power", value: effect === "set" ? 0 : -1, effect },
    });
    const issued = stepNight(permanent);
    const event = issued.next.world.evidence["mill.power"];
    assert(chain(issued).some((e) => e.no === event));
    const later = stepNight(issued.next);
    assert.equal(later.next.world.programs.length, 0);
    assert.equal(later.record.bill.supply, 0);
    assert(
      chain(later).some((e) => e.no === event),
      "completed " + effect + " lost its lasting evidence",
    );
    const saved = await restoreCopy(
      new Blob([
        JSON.stringify({
          app: "guji-island",
          version: 2,
          book: { world: later.next.world },
          library: [],
        }),
      ]),
      (await load("src/engine/library")).native,
      new AbortController().signal,
    );
    assert(chain(stepNight({ ...later.next, world: saved.world })).some((e) => e.no === event));
    const old = structuredClone(later.next);
    delete old.world.evidence["mill.storedPower"];
    assert(chain(stepNight(old)).some((e) => e.no === event));
    act(later.next.world, { op: "task", id: "boost", control: { to: "mill.power", value: 1 } });
    const boosted = stepNight(later.next);
    assert.equal(boosted.record.bill.supply, 2);
    assert(!chain(boosted).some((e) => e.no === event));
    const released = stepNight(boosted.next);
    assert.equal(released.record.bill.supply, 0);
    assert(chain(released).some((e) => e.no === event));
    act(released.next.world, { op: "change", id: "mill", data: { power: 1 } });
    const replacement = released.next.world.history.at(-1).no;
    const changed = stepNight(released.next);
    assert.equal(changed.record.bill.supply, 2);
    assert(!chain(changed).some((e) => e.no === event));
    assert(chain(changed).some((e) => e.no === replacement));
    const secondWrite = structuredClone(changed.next);
    act(secondWrite.world, { op: "change", id: "mill", data: { power: 0 } });
    assert(!chain(stepNight(secondWrite)).some((e) => e.no === replacement));
    changed.next.world.circuit.sources[0].connected = false;
    assert(!chain(stepNight(changed.next)).some((e) => e.no === replacement));
  }
  const mixed = startNight();
  mixed.world.circuit.sources[0].connected = false;
  put(mixed.world, "mill", 8, "spare", { power: 1 });
  mixed.world.circuit.sources.push({ id: "spare", capacity: 1, connected: true });
  const supplied = stepNight(mixed);
  assert.equal(supplied.record.bill.supply, 1);
  assert(!chain(supplied).some((e) => e.title === "微风"));
  assert(chain(supplied).some((e) => e.title.includes("让位给路灯")));
  const paused = adjust(startNight(), { op: "wire", port: "catch.chilled", device: null });
  act(paused.world, {
    op: "relate",
    id: "hold",
    control: {
      to: "catch.chilled",
      value: true,
      when: [{ read: "sky.night", op: "eq", value: true }],
    },
  });
  const denied = stepNight(paused);
  assert.equal(denied.record.bill.charges[1].rule, "hold");
  assert(!chain(denied).some((e) => e.rule === "hold"));
  assert(chain(denied).some((e) => e.title === "断开冷藏箱"));
  await store.open();
  const book = { id: "world", world: structuredClone(w) };
  const pin = store.capture(book, "checkpoint");
  await store.write(book, { pin });
  const restored = (await store.getSnapshots(book.id))[0];
  const branch = forkSnapshot(restored, "alternate");
  assert.notEqual(branch.id, book.id);
  branch.world.circuit.loads[0].connected = false;
  await store.write(branch);
  assert.equal((await store.getWorld(branch.id)).world.circuit.loads[0].connected, false);
  await store.removeWorld(branch.id, [book]);
  assert.deepEqual((await store.getWorld(book.id)).world, w);
  assert.deepEqual((await store.getSnapshots(book.id))[0], pin);
  assert.throws(() => forkSnapshot({ ...pin, time: 0 }));
  const backup = new Blob([JSON.stringify({ app: "guji-island", version: 2, book, library: [] })]);
  const loaded = await restoreCopy(
    backup,
    (await load("src/engine/library")).native,
    new AbortController().signal,
  );
  assert.deepEqual(causes(loaded.world.history, afterWind.cause), JSON.parse(JSON.stringify(trail)));
  assert.equal(requests, 0);
  console.log(
    "Causality: verified trail, missing evidence, isolated branch, replay and storage passed.",
  );
} finally {
  globalThis.fetch = originalFetch;
  await server.close();
}
