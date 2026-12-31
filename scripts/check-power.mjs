// Use the same advance, inventory and resident code as the game. No providers.
import assert from "node:assert/strict";
import { createServer } from "vite";
import { example } from "./protocol-examples.mjs";
const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
try {
  const load = (path) => server.ssrLoadModule("/" + path + ".ts");
  const { startNight, adjust, stepNight, readings, dusk, length } = await load("examples/habitat/windmill/scenario");
  const { act, circuit, wind, grid, put } = await load("examples/habitat/scenes");
  const { native } = await load("src/engine/library");
  const { one, attr } = await load("src/engine/types");
  const { allocatePower, validateCircuit } = await load("src/engine/living/electricity");
  const { advance } = await load("src/engine/rules");
  const { restoreCopy } = await load("src/engine/backup");
  const restore = async (world, version = 2) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version, book: { world }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const tick = (world, options) => {
    const bills = [];
    const minute = world.minute;
    advance(world, native, [], undefined, grid, options, bills);
    assert.equal(world.minute, minute + 1);
    assert.equal(bills.length, Number(!!world.circuit));
    return bills[0];
  };
  const conserve = (bill) => {
    assert(bill.remaining >= 0);
    assert.equal(
      bill.supply,
      bill.sources.reduce((sum, s) => sum + s.supplied, 0),
    );
    assert.equal(bill.supply, bill.remaining + bill.charges.reduce((sum, c) => sum + c.received, 0));
    for (const row of bill.charges) {
      assert(row.received === 0 || row.received === row.requested);
      assert.equal(row.received > 0, row.reason === "running");
    }
  };
  const run = (n, minutes = length) => {
    const records = [];
    for (let i = 0; i < minutes; i++) {
      const { next, record } = stepNight(n);
      conserve(record.bill);
      assert.equal(record.bill.minute, n.world.minute);
      assert.equal(next.world.minute, n.world.minute + 1);
      records.push(record);
      n = next;
    }
    return { n, records };
  };
  const original = startNight();
  const copy = structuredClone(original);
  const light = run(original);
  const cold = run(adjust(original, example("短局的电力分配")));
  const share = adjust(original, { op: "priority", first: null });
  const alternating = run(share);
  assert.deepEqual(original, copy);
  assert.deepEqual(run(original), light);
  assert.throws(() => stepNight(light.n));
  const [first, second] = [light, cold].map(({ records }) => records[0]);
  assert.deepEqual(
    first.bill.charges.map((r) => r.received),
    [1, 0],
  );
  assert.deepEqual(
    second.bill.charges.map((r) => r.received),
    [0, 1],
  );
  assert.deepEqual(first.bill.charges[1].ahead, ["post.lit"]);
  assert(first.moved > second.moved && first.lost > second.lost);
  assert(light.n.arrived < cold.n.arrived && cold.n.arrived <= dusk + length);
  assert(readings(light.n).fresh < readings(cold.n).fresh);
  assert.deepEqual(
    alternating.records.slice(0, 6).map((r) => r.bill.charges[0].received),
    [0, 1, 0, 1, 0, 1],
  );
  assert(
    alternating.records
      .slice(6, 11)
      .every(
        ({ bill }) =>
          bill.supply === 0 && bill.nextCursor === 6 && bill.charges.every((r) => r.reason === "outage"),
      ),
  );
  assert.equal(alternating.records[11].bill.charges[1].received, 1);
  assert.equal(alternating.records[22].bill.supply, 2);
  assert(alternating.records[22].bill.charges.every((r) => r.received === 1));
  {
    const { world: w } = startNight();
    const receipts = [];
    const bill = tick(w, {
      receipts,
      choose: () => {
        throw Error("offline");
      },
    });
    assert(receipts.some((r) => r.actor === "walker" && r.result === "moving"));
    assert.deepEqual(bill, first.bill);
    const saved = structuredClone(w);
    for (let i = 0; i < 5; i++) allocatePower(w, w.circuit);
    assert.deepEqual(w, saved);
    const restored = await restore(w);
    assert.deepEqual(restored.circuit, w.circuit);
    for (let i = 0; i < 15; i++) assert.deepEqual(tick(w), tick(restored));
    assert.equal(one(w, "walker").x, one(restored, "walker").x);
    assert.equal(one(w, "catch").data.fresh, one(restored, "catch").data.fresh);
  }
  {
    const off = adjust(original, { op: "wire", port: "post.lit", device: null });
    const row = stepNight(off).record.bill.charges[0];
    assert.equal(row.reason, "disconnected");
    assert.equal(row.requested, 0);
    const replace = adjust(off, { op: "wire", port: "post.lit", device: "beacon" });
    one(replace.world, "beacon").name = "云朵";
    replace.world.circuit.loads.reverse();
    assert.deepEqual(readings(run(replace).n), readings(light.n));
    assert.throws(() => adjust(off, { op: "wire", port: "post.lit", device: "locker" }));
    assert.throws(() => adjust(off, { op: "priority", first: "unknown" }));
    assert.throws(() => adjust(off, { op: "wind", level: -1 }));
    const w = replace.world;
    act(w, { op: "remove", id: "beacon" });
    put(w, "lamp", 2, "beacon", { provides: "light" });
    assert.equal(tick(w).charges[1].reason, "missing");
    assert.equal(attr(one(w, "post"), "lit"), false);
    act(w, { op: "remove", id: "mill" });
    assert.equal(tick(w).supply, 0);
  }
  {
    const { world: w } = startNight();
    w.circuit.loads[0].units = 2;
    assert.deepEqual(
      tick(w).charges.map((c) => c.reason),
      ["insufficient", "running"],
    );
    one(w, "catch").data.servings = 0;
    assert.equal(tick(w).charges[1].reason, "idle");
    one(w, "bulb").data.provides = "water";
    assert.equal(tick(w).remaining, 1);
    assert.equal(tick(w).charges[0].reason, "incompatible");
    one(w, "mill").data.visible = false;
    assert.equal(tick(w).supply, 0);
    one(w, "mill").data.visible = true;
    put(w, "mill", 9, "other", { windRotor: true });
    w.circuit.sources.push({ id: "other", capacity: 4, connected: true });
    assert.equal(tick(w).supply, 3);
  }
  {
    const { world: w } = startNight();
    act(w, {
      op: "relate",
      id: "hold",
      control: {
        to: "catch.chilled",
        value: true,
        priority: 7,
        when: [{ read: "sky.night", op: "eq", value: true }],
      },
    });
    const bill = tick(w);
    assert.equal(bill.charges[1].rule, "hold");
    assert.equal(bill.charges[1].received, 1);
    w.env.wind = 0;
    act(w, { op: "task", id: "boost", control: { to: "mill.power", value: 1 } });
    assert.equal(tick(w).supply, 0);
    assert.equal(attr(one(w, "catch"), "chilled"), false);
    act(w, { op: "change", id: "walker", name: "A" });
    assert.equal(attr(one(w, "catch"), "chilled"), false);
    assert.equal(w.circuit.cursor, 1);
    w.env.wind = 1 / 3;
    act(w, { op: "task", id: "disable", control: { to: "catch.chilled", value: false } });
    assert.equal(tick(w).charges[1].reason, "paused");
    assert.equal(tick(w).charges[1].received, 1);
  }
  for (const invalidate of [
    (c) => c.sources.push(c.sources[0]),
    (c) => c.loads.push(c.loads[1]),
    (c) => (c.loads[1].device = "bulb"),
    (c) => (c.loads[0].units = 0),
    (c) => (c.cursor = -1),
    (c) => (c.loads[0].priority = 1.2),
    (c) => (c.sources[0].capacity = 10001),
    (c) => (c.loads[0].field = "fresh"),
    (c) => (c.paths[0].darkSpeed = -1),
    (c) => (c.version = 2),
  ]) {
    const { world: w } = startNight();
    invalidate(w.circuit);
    assert.throws(() => validateCircuit(w.circuit));
    await assert.rejects(restore(w));
  }
  // Old saves keep broadcasting the direct signal to *both* relations.
  const old = await restore(circuit(), 1);
  wind(old, true);
  for (let i = 0; i < 5; i++) tick(old);
  assert(!("circuit" in old));
  assert(attr(one(old, "lamp"), "lit") && attr(one(old, "fish"), "chilled"));
  console.log(
    "Power: offline replay, metering, replacement, compatibility and budgets passed",
    [light, cold, alternating].map(({ n }) => [n.arrived - dusk, readings(n).fresh]),
  );
} finally {
  await server.close();
}
