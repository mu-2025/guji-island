import assert from "node:assert/strict";
import { example } from "./protocol-examples.mjs";
import { Scene, Vector3 } from "three";
import { createServer } from "vite";
const s = await createServer({
  mode: "lite",
  appType: "custom",
  server: { middlewareMode: true, watch: null, ws: false, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const get = (n) => s.ssrLoadModule("/src/engine/" + n + ".ts");
  const { liftWorld } = await get("living/lift-world");
  const { rigSetup, applyHoist, motors, levelOf, validateHoists } = await get("living/hoist");
  const { native, start, make } = await get("library");
  const { one, sky } = await get("types");
  const { advance } = await get("rules");
  const { restoreCopy } = await get("backup");
  const { edit } = await get("changes");
  const { worldY } = await get("position");
  const { gravity, bodyHeight } = await get("living/physics");
  const { applyFitting, wing } = await get("living/fittings");
  const { readObject, objectTrail } = await get("observation");
  globalThis.fetch = () => assert.fail("network");
  const restore = async (world) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, book: { world }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const fresh = () => liftWorld("Lift");
  const cp = structuredClone,
    plain = (w) => JSON.parse(JSON.stringify({ ...w, name: "" }));
  const act = (w, ops, origin = "control") =>
    edit(w, native, { origin, ops, species: [], laws: [], en: "", cn: "升降台" }, "升降台");
  const stock = (w) => one(w, "cell").port.profile.stock[0].amount;
  const tune = (w, id, change) => {
    const e = one(w, id);
    const { binding, revision } = e.hoist;
    act(w, [
      {
        op: "hoist",
        id,
        hoist: { kind: "adjust", binding, revision, setup: { ...rigSetup(e), ...change } },
      },
    ]);
  };
  const cell = (w) => motors(w).find((m) => m.kind === "battery");
  const next = (w, n = 1) => {
    while (n-- > 0) {
      advance(w, native, []);
      validateHoists(w);
    }
    return one(w, "ore").hoist.last;
  };

  const { previewLift, liftChange } = await get("lift-edit");
  const { capture, forkSnapshot } = await get("snapshots");
  const { applyAbility } = await get("living/abilities");
  const { generator, supply } = await get("living/equipment");
  const { contact } = await get("living/physics");
  const { preset, maxLifts, epsilon } = await get("living/hoist");
  const { partAt } = await get("living/fittings");
  const { driveLifts } = await get("living/transmission");
  const near = (a, b) => assert(Math.abs(a - b) <= epsilon, a + " ≠ " + b);
  const verify = (w) => {
    const rows = w.entities.filter((e) => e.hoist).map((e) => e.hoist.last);
    for (const r of rows) {
      assert(r.used >= 0 && r.used <= r.available + epsilon && r.loss >= 0);
      near(r.used, r.stored + r.loss);
      near(r.stored, (r.to - r.from) * r.mass * gravity);
      assert(r.event <= w.serial);
    }
    return rows;
  };
  const setting = (w, id, settings) => ({ ...rigSetup(one(w, id)), ...settings });
  const read = (w, id = "ore") => one(w, id).hoist.last;
  const amount = (w) => one(w, "cell").port.profile.stock[0];
  // Trace the explicit setup that ran. A weather edit must not be
  // mistaken for the cause of disconnection, a script or battery use.
  {
    const w = fresh();
    const log = () => w.history.find((t) => t.no === read(w).event);
    const wind = (value) => act(w, [{ op: "env", data: { wind: value } }]);
    const report = (...effects) => advance(w, native, [{ id: "trial", effects, memory: {} }]);
    tune(w, "ore", { gear: 2 });
    const gearing = w.serial;
    wind(0);
    const calm = w.serial;
    assert.equal(next(w).result, "calm");
    assert.deepEqual(log().parents, [calm, gearing]);
    const serial = w.serial;
    next(w, 16);
    assert.equal(w.serial, serial);
    tune(w, "ore", { engaged: false });
    const disconnected = w.serial;
    next(w);
    assert.deepEqual(log().parents, [disconnected]);
    tune(w, "ore", { engaged: true });
    wind(0.8);
    const gust = w.serial;
    next(w);
    const upstream = w.history.find((t) => t.no === log().parents[0]);
    assert.deepEqual(upstream.parents, [gust]);
    assert.deepEqual(plain(await restore(w)), plain(w));
    w.laws.push({ id: "trial", on: true, count: 0, active: [], affected: [], memory: {} });
    report({ op: "env", data: { wind: 0 } });
    assert.equal(read(w).result, "calm");
    assert(!log().parents.includes(gust));
    assert.equal(log().basis, "unknown");
    tune(w, "ore", { source: cell(w) });
    report({ op: "set", id: "ore", data: { y: 0.2 } });
    assert.equal(read(w).result, "busy");
    assert.equal(levelOf(one(w, "ore")), 0.2);
    assert.equal(stock(w), 5);
    report({ op: "show", id: "ore", data: { altitude: 1.2 } });
    assert.equal(read(w).result, "busy");
    assert.equal(stock(w), 5);
    report();
    assert.equal(read(w).result, "rising");
    assert.equal(stock(w), 4);
    const bill = w.history.find((t) => t.no === log().parents[0]);
    assert.deepEqual(bill.parents, []);
    assert.equal(bill.actors[0], "cell");
  }
  {
    const w = fresh(),
      e = one(w, "ore");
    act(w, [liftChange(e)]);
    act(w, [example("风轮与升降台")]);
    assert.equal(next(w).result, "rising");
  }
  {
    const w = fresh();
    tune(w, "ore", { source: cell(w) });
    driveLifts(w, native, new Set());
    const state = cp(w);
    driveLifts(w, native, new Set());
    assert.deepEqual(w, state);
    assert.equal(amount(w).amount, 4);
    const idle = fresh();
    next(idle, 50);
    assert.equal(idle.history.filter((t) => t.title.includes("负载过重")).length, 1);
  }
  // A visible spinning part alone doesn't move a load. Both the measured
  // input and a connected shaft must exist in the current world.
  {
    const w = fresh(),
      e = one(w, "ore");
    const pin = capture({ world: w, id: "lift" }, "Start");
    assert.equal(next(w).result, "heavy");
    assert.equal(read(w).used, 0);
    assert.equal(levelOf(e), 0);
    assert.equal(stock(w), 5);
    const before = cp(w);
    const plan = previewLift(w, native, e, setting(w, "ore", { gear: 2 }));
    assert.deepEqual(w, before);
    assert.throws(() => act(w, [plan.confirm(w)], "typed"));
    assert.throws(
      () =>
        edit(
          w,
          native,
          {
            origin: "control",
            proposal: { selected: e.id },
            ops: [plan.confirm(w)],
            species: [],
            laws: [],
            en: "",
            cn: "升级",
          },
          "升级",
        ),
      /确认升降台/,
    );
    assert.deepEqual(w, before);
    act(w, [plan.confirm(w)]);
    assert.throws(() => plan.confirm(w));
    const raised = next(w);
    assert.equal(raised.result, "rising");
    near(raised.available, 3.072);
    near(raised.used, 3.072);
    near(raised.to, (3.072 * 0.8) / (3 * 9.8 * 1.1));
    assert.equal(readObject(w, e, native).y, worldY(w, e));
    assert(
      objectTrail(w, readObject(w, e, native)).some(
        (t) => t.kind === "entry" && t.title.includes("传动供给"),
      ),
    );
    const moving = cp(w);
    for (const [key, patch] of [
      ["open", { engaged: false }],
      ["hold", { direction: "hold" }],
      ["heavy", { mass: 100 }],
    ]) {
      const trial = cp(moving);
      tune(trial, "ore", patch);
      const r = next(trial);
      assert.equal(r.result, key);
      assert.equal(r.to, r.from);
      assert.equal(r.used, 0);
    }
    tune(w, "ore", { engaged: false });
    next(w, 3);
    near(levelOf(e), raised.to);
    tune(w, "ore", { engaged: true });
    w.env.wind = 0;
    assert.equal(next(w).result, "calm");
    near(levelOf(e), raised.to);
    w.env.wind = 0.8;
    const restored = await restore(w);
    for (let n = 0; n < 40; n++) {
      const r = next(w);
      verify(w);
      assert.deepEqual(next(restored), r);
      assert.equal(stock(w), 5);
    }
    assert.equal(levelOf(e), 2);
    assert.equal(read(w).result, "top");
    assert.equal(read(w).used, 0);
    assert.deepEqual(plain(w), plain(restored));
    tune(w, "ore", { direction: "lower" });
    let released = 0;
    for (let i = 0; i < 12; i++) {
      const r = next(w);
      released += r.loss;
      assert.equal(r.used, 0);
      verify(w);
    }
    near(levelOf(e), 0);
    near(released, 58.8);
    assert.equal(stock(w), 5);
    assert.deepEqual(forkSnapshot(pin).world, fresh());
  }
  {
    const free = fresh(),
      drag = cp(free);
    tune(free, "ore", { mass: 2, friction: 0, gear: 2 });
    tune(drag, "ore", { mass: 2, friction: 0.7, gear: 2 });
    const a = next(free),
      b = next(drag);
    assert(a.to > b.to && b.loss > a.loss);
    for (const m of [0.1, 1, 2, 3, 9, 100])
      for (const wind of [0, 0.01, 0.4, 0.8, 1, 2]) {
        for (const gear of [1, 2, 4]) {
          const world = fresh();
          world.env.wind = wind;
          tune(world, "ore", { gear, mass: m });
          tune(world, "spare", { gear, direction: "raise" });
          const power = 6 * Math.min(1, sky(world).wind) ** 3;
          next(world);
          const rows = verify(world);
          assert(rows[0].available + rows[1].available <= power + epsilon);
          assert(rows[0].used + rows[1].used <= power + epsilon);
          assert(rows.every((r) => r.to >= 0 && r.to <= 2));
        }
      }
    console.log("Power, force, ratios, drag, brake and bounded descent passed.");
  }
  // Two platforms split a single discrete pulse. Only the sources with
  // positive work are debited, regardless of traversal order.
  {
    const w = fresh();
    tune(w, "ore", { source: cell(w), mass: 2 });
    const before = cp(w);
    const e = one(w, "spare");
    const plan = previewLift(
      w,
      native,
      e,
      setting(w, "spare", { source: cell(w), mass: 2, direction: "raise" }),
    );
    assert(plan.notes.some((s) => s.includes("蓝矿台")));
    assert.deepEqual(before, w);
    act(w, [plan.confirm(w)]);
    const reversed = cp(w);
    reversed.entities.reverse();
    for (let t = 0; t < 6; t++) {
      next(w);
      next(reversed);
      const rows = verify(w);
      assert.equal(stock(w), Math.max(4 - t, 0));
      assert.equal(rows[0].to, rows[1].to);
      near(rows[0].used + rows[1].used, t === 5 ? 0 : 6);
      assert.deepEqual(read(w), read(reversed));
      assert.deepEqual(read(w, "spare"), read(reversed, "spare"));
    }
    assert.equal(read(w).result, "empty");
    assert.equal(read(w, "spare").result, "empty");
    const refill = one(w, "cell");
    applyAbility(w, refill, { kind: "supply", binding: refill.port.binding, key: "battery", amount: 1 });
    tune(w, "ore", { engaged: false });
    tune(w, "spare", { direction: "hold" });
    next(w);
    assert.equal(stock(w), 1);
    tune(w, "ore", { engaged: true });
    next(w);
    assert.equal(stock(w), 0);
    assert.equal(read(w).used, 6);
  }
  // The vertical proxy must stop at the first obstruction. A continuing
  // contact never polls as a new hit and cannot consume another battery.
  {
    const w = fresh(),
      e = one(w, "ore");
    tune(w, "ore", { source: cell(w), mass: 0.1 });
    const block = make(w, native.rock, e.x, e.z, {
      id: "roof",
      data: { y: bodyHeight(e, native) + 0.07 },
    });
    const hit = next(w);
    assert.equal(hit.result, "contact");
    assert.equal(hit.obstacle, block.id);
    near(hit.to, 0.07);
    near(worldY(w, e) + bodyHeight(e, native), worldY(w, block));
    assert.equal(stock(w), 4);
    assert.equal(contact(w, e.id).ny, 1);
    const startTime = contact(w, e.id).start;
    const after = await restore(w);
    next(w, 5);
    next(after, 5);
    assert.deepEqual(plain(after), plain(w));
    assert.equal(read(w).used, 0);
    assert.equal(stock(w), 4);
    assert.equal(contact(w, e.id).start, startTime);
    assert.equal(w.history.filter((t) => t.title === "开始接触").length, 1);
    act(w, [{ op: "place", id: "roof", x: 3, z: -3 }]);
    assert.equal(next(w).result, "rising");
    assert(!contact(w, e.id));
    assert.equal(stock(w), 3);
    assert.equal(w.history.filter((t) => t.title === "结束接触").length, 1);
    act(w, [{ op: "mobility", id: "ore", movable: false }]);
    assert.equal(next(w).result, "locked");
    assert.equal(stock(w), 3);
    act(w, [
      { op: "mobility", id: "ore", movable: true },
      { op: "place", id: "ore", x: -4, z: 2 },
    ]);
    assert.equal(next(w).result, "far");
    assert.equal(stock(w), 3);
    act(w, [{ op: "place", id: "ore", x: 1.81, z: 0.78 }]);
    assert.equal(next(w).result, "rising");
    assert.equal(stock(w), 2);
    act(w, [{ op: "remove", id: "cell" }]);
    assert.equal(next(w).result, "missing");
    assert.deepEqual(plain(await restore(w)), plain(w));
  }
  {
    const w = fresh(),
      source = one(w, "windmill"),
      e = one(w, "ore");
    tune(w, "ore", { gear: 2 });
    const shaft = partAt(source, "hub");
    applyFitting(w, source, {
      socket: "hub",
      revision: source.mounts.revision,
      style: { ...shaft.style, tip: "#00aacc" },
    });
    assert.equal(next(w).result, "rising");
    applyFitting(w, source, { socket: "hub", revision: source.mounts.revision });
    assert.equal(next(w).result, "missing");
    applyFitting(w, source, { socket: "hub", style: wing("hub"), revision: source.mounts.revision });
    assert.equal(next(w).result, "missing");
    const current = motors(w).find((m) => m.kind === "wheel");
    assert.notEqual(current.binding, shaft.id);
    tune(w, "ore", { source: current });
    assert.equal(next(w).result, "rising");
    applyAbility(w, source, { kind: "install", profile: generator("day", 2, 0) });
    assert.equal(next(w).result, "missing");
    assert.equal(source.port.profile.stock[0].amount, 2);
    assert.equal(one(w, "spare").hoist.last.result, "hold");
    act(w, [liftChange(e)]);
    assert(!e.hoist);
  }
  {
    const w = start("Cycle", "blank", 1);
    const source = make(w, native.rock, 0, -2, { id: "drive" });
    const cargo = make(w, native.rock, 0, 0, { id: "weight" });
    applyFitting(w, source, { socket: "hub", revision: 0, style: wing("hub") });
    applyFitting(w, cargo, { socket: "hub", revision: 0, style: wing("hub") });
    const [a, b] = motors(w);
    applyHoist(w, cargo, { kind: "install", setup: preset(a) });
    const before = cp(w);
    assert.throws(() => applyHoist(w, source, { kind: "install", setup: preset(b) }));
    assert.throws(() => applyHoist(w, source, { kind: "install", setup: preset(a) }));
    assert.deepEqual(w, before);
    for (let i = 1; i < maxLifts; i++)
      applyHoist(w, make(w, native.rock, 1, i), { kind: "install", setup: preset(a) });
    const extra = make(w, native.rock, 0, 3);
    assert.throws(() => applyHoist(w, extra, { kind: "install", setup: preset(a) }));
  }
  {
    const w = fresh();
    const e = one(w, "ore");
    for (const values of [
      { mass: Infinity },
      { mass: 0 },
      { friction: 4 },
      { direction: "fly" },
      { source: { ...cell(w), binding: "b999" } },
      { gear: 3 },
      { limit: 19 },
    ]) {
      const before = cp(w);
      assert.throws(() => tune(w, "ore", values));
      assert.deepEqual(w, before);
    }
    const old = liftChange(e, setting(w, "ore", { gear: 2 }));
    tune(w, "ore", { gear: 2 });
    assert.throws(() => act(w, [old]));
    next(w);
    for (const change of [
      (h) => (h.command = h.last.event),
      (h) => (h.command = w.serial + 1),
      (h) => (h.last.used = -1),
      (h) => (h.last.stored = 0),
      (h) => (h.last.loss = 30),
      (h) => (h.last.at = w.minute),
      (h) => (h.revision = 0),
      (h) => (h.control.gear = 0.1),
      (h) => (h.control.source.id = "ore"),
      (h) => (h.control.unsafe = true),
    ]) {
      const bad = cp(w);
      change(one(bad, "ore").hoist);
      await assert.rejects(restore(bad));
    }
    const custom = make(w, native.gem, 0, 3);
    applyAbility(w, custom, { kind: "install", profile: supply("battery", "unknown", 5, 0, "always") });
    assert(!motors(w).some((m) => m.id === custom.id));
    const legacy = start("Legacy", "blank", 23);
    assert.deepEqual(plain(await restore(legacy)), plain(legacy));
  }
  {
    const { Actor } = await s.ssrLoadModule("/src/art/figures.ts");
    const doc = globalThis.document;
    try {
      globalThis.document = {
        createElement: () => ({
          getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
        }),
      };
      const w = fresh(),
        e = one(w, "ore");
      tune(w, e.id, { gear: 2 });
      const actor = new Actor(w, e, native.rock, new Scene(), 0, true, assert.fail);
      let other = cp(w);
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 32; j++) next(w);
        next(other, 32);
        assert.deepEqual(plain(w), plain(other));
        const view = readObject(w, e, native),
          before = cp(w);
        actor.step(w, e, i, 0.033, i, 0, sky(w).wind, i, { walk: 0, travel: 0 }, native);
        near(actor.group.position.y, view.y);
        near(actor.lift.root.getWorldPosition(new Vector3()).y, view.ground.height);
        assert.deepEqual(w, before);
        other = await restore(other);
        const direction = i % 2 ? "raise" : "lower";
        for (const world of [w, other]) tune(world, e.id, { direction });
      }
      act(w, [liftChange(e)]);
      actor.step(w, e, 8, 0.033, 8, 0, 0.8, 8, undefined, native);
      assert(!actor.lift);
      actor.dispose();
    } finally {
      if (doc === undefined) delete globalThis.document;
      else globalThis.document = doc;
    }
  }
  {
    const w = fresh();
    const e = one(w, "ore");
    tune(w, "ore", { source: cell(w), direction: "lower" });
    const block = make(w, native.rock, e.x, e.z, { id: "foot" });
    e.data.y = bodyHeight(block, native) + 0.08;
    const hit = next(w);
    assert.equal(hit.result, "contact");
    assert.equal(contact(w, e.id).ny, -1);
    near(worldY(w, e), worldY(w, block) + bodyHeight(block, native));
    near(hit.loss, 0.08 * hit.mass * gravity);
    assert.equal(stock(w), 5);
    act(w, [{ op: "remove", id: "foot" }]);
    next(w, 8);
    assert.equal(read(w).result, "base");
    assert.equal(stock(w), 5);
    assert(!contact(w, e.id));
  }
  {
    // Native consumers see the same balance after a lift's draw.
    const w = fresh(),
      { collect } = await get("living/missions");
    w.traits.life = true;
    const provider = one(w, "cell");
    const guest = make(w, native.puff, provider.x, provider.z + 1, {
      data: { autonomy: true, speed: 0.22, nocturnal: true },
    });
    applyAbility(w, guest, { kind: "install", profile: collect("battery", "piece", 1, 1.3, 1) });
    amount(w).amount = 1;
    tune(w, "ore", { source: cell(w), mass: 2 });
    const alternative = cp(w);
    tune(alternative, "ore", { direction: "hold" });
    next(w);
    next(alternative);
    assert.equal(guest.port.profile.stock[0].amount, 0);
    assert.equal(one(alternative, guest.id).port.profile.stock[0].amount, 1);
    assert.equal(stock(w), 0);
    assert.equal(stock(alternative), 0);
    assert.equal(read(w).used, 6);
    assert.equal(read(alternative).used, 0);
  }
  console.log(
    "Contact, clipping, recovery, shared pulse, locks, replacement and invalid drives passed.",
  );
} finally {
  globalThis.fetch = original;
  await s.close();
}
