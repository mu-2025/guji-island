import assert from "node:assert/strict";
import { createServer } from "vite";
import { plan, attempt, snapshot } from "../examples/habitat/planning.mjs";

const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const load = (p) => server.ssrLoadModule("/" + p + ".ts");
  const { orchard, addShortcut } = await load("examples/habitat/orchard");
  const { station, charging, lunar } = await load("examples/habitat/port-scenes");
  const { act, where, cell, put, grid } = await load("examples/habitat/scenes");
  const { identity, enroll, nominate } = await load("src/engine/living/ports");
  const { inspectJourney, journeyMinute } = await load("examples/habitat/journey");
  const { native } = await load("src/engine/library");
  const { one, distance } = await load("src/engine/types");
  const { restoreCopy } = await load("src/engine/backup");
  globalThis.fetch = () => assert.fail("Unnecessary network request");
  const request = (s, actor = s.actor) => ({ actor: identity(actor), demand: s.demand });
  const inspect = (s) => inspectJourney(s.world, s.catalog, request(s));
  const run = (s, choose) => {
    const t = s.world.minute;
    const { receipt } = journeyMinute(s.world, s.catalog, [request(s)], choose).results[0];
    assert.equal(s.world.minute, t + 1);
    assert.equal(receipt.minute, t);
    if (receipt.status !== "completed") assert.deepEqual(receipt.changes, []);
    for (const e of s.world.entities)
      for (const [k, v] of Object.entries(e.data))
        if (k.startsWith("stock_")) assert(Number.isSafeInteger(v) && v >= 0);
    return receipt;
  };
  const progress = (s, n, choose) => Array.from({ length: n }, () => run(s, choose));
  const code = (t) => t.action.split("/")[0];
  const stages = ["fetch", "fill", "water", "wait", "eat"];
  {
    // The independent follow controller still runs when automatic life is off.
    const s = orchard();
    put(s.world, "ball", cell(0, 4), "leader");
    s.actor.data.follow = "leader";
    const expected = structuredClone(s.world);
    const { advance } = await load("src/engine/rules");
    advance(expected, native, [], undefined, grid);
    let asked = false;
    const r = run(s, () => {
      asked = true;
    });
    assert.equal(r.status, "held");
    assert(!asked);
    assert.deepEqual(s.world, expected);
    delete s.actor.data.follow;
    assert.equal(run(s).status, "moving");
  }
  {
    const s = station(charging);
    put(s.world, "ball", cell(0, 4), "leader");
    s.actor.data.follow = "leader";
    for (const r of progress(s, 3)) assert.equal(r.status, "held");
    assert.equal(s.actor.data.stock_battery, 1);
    assert.equal(one(s.world, "near").data.stock_cells, 1);
    assert.equal(s.actor.data.portMinute, undefined);
  }
  {
    const s = orchard();
    Object.assign(s.actor.data, { body: "dynamic", vx: 0.7 });
    const expected = structuredClone(s.world);
    const { advance } = await load("src/engine/rules");
    advance(expected, native, [], undefined, grid);
    assert.equal(run(s).status, "held");
    assert.deepEqual(s.world, expected);
  }
  {
    const s = orchard();
    s.actor.data.follow = "absent";
    assert.equal(run(s).status, "moving");
  }
  for (const speed of [0.5, 0.25]) {
    const s = orchard();
    s.actor.data.speed = speed;
    const before = structuredClone(s.world);
    const estimate = inspect(s).reference;
    assert.deepEqual(
      estimate.steps.map((id) => id.split("/")[0]),
      stages,
    );
    assert.deepEqual(s.world, before);
    assert.equal(estimate.cost, speed === 0.5 ? 13 : 19);
    const receipts = [];
    for (let i = 0; i < estimate.cost; i++) {
      assert.equal(inspect(s).reference.cost, estimate.cost - i, "remaining time at step " + i);
      receipts.push(run(s));
    }
    assert.deepEqual(receipts.filter((r) => r.status === "completed").map(code), stages);
    assert.equal(receipts.filter((r) => r.status === "working").length, 2);
    assert.equal(receipts.filter((r) => r.status === "moving").length, estimate.cost - 7);
    assert.equal(where(s.actor), cell(7, 4));
    assert.equal(one(s.world, "well").data.stock_water, 0);
    assert.equal(s.actor.data.stock_satiety, 1);
    assert.equal(one(s.world, "tree").data.stock_fruit, 0);
    assert.equal(run(s).status, "satisfied");
  }
  {
    const s = orchard();
    const initial = structuredClone(s.world);
    assert.throws(() => journeyMinute(s.world, s.catalog, [request(s), request(s)]));
    assert.deepEqual(initial, s.world);
    assert.equal(run(s).status, "moving");
    assert.equal(one(s.world, "rack").data.stock_tool, 1);
    assert.equal(s.actor.data.stock_bucket, 0);
    assert.equal(run(s).status, "completed");
    assert.equal(s.actor.data.stock_bucket, 1);
    addShortcut(s.world, s.catalog);
    assert.equal(code(run(s)), "shortcut");
    assert.equal(run(s).status, "completed");
    assert.equal(s.actor.data.stock_satiety, 1);
    assert.equal(one(s.world, "well").data.stock_water, 1);
  }
  for (const reason of ["empty", "delete", "wall", "far", "hidden"]) {
    const s = orchard();
    progress(s, 2);
    const well = one(s.world, "well");
    if (reason === "empty") well.data.stock_water = 0;
    if (reason === "delete") act(s.world, { op: "remove", id: "well" });
    if (reason === "wall") put(s.world, "rock", cell(3, 4), "wall");
    if (reason === "hidden") well.data.visible = false;
    if (reason === "far") s.actor.data.sight = 0.4;
    const waiting = run(s);
    assert.equal(waiting.status, "unavailable", reason);
    assert.equal(s.actor.data.stock_bucket, 1);
    assert.equal(s.actor.data.stock_water, 0);
    assert.equal(s.actor.data.stock_satiety, 0);
    if (reason === "delete") continue;
    if (reason === "empty") well.data.stock_water = 1;
    if (reason === "wall") act(s.world, { op: "remove", id: "wall" });
    if (reason === "hidden") well.data.visible = true;
    if (reason === "far") s.actor.data.sight = 10;
    assert.equal(run(s).status, "moving");
    progress(s, 10);
    assert.equal(s.actor.data.stock_satiety, 1);
  }
  {
    const s = orchard();
    progress(s, 2);
    const actor = s.actor;
    actor.movable = false;
    assert.equal(run(s).status, "held");
    actor.movable = true;
    const danger = put(s.world, "fox", cell(2, 3), "risk", { danger: 400 });
    const before = distance(actor, danger);
    let asked = false;
    assert.equal(
      run(s, () => {
        asked = true;
      }).status,
      "fleeing",
    );
    assert(!asked && distance(actor, danger) > before);
    assert.equal(actor.data.stock_bucket, 1);
    assert.equal(one(s.world, "well").data.stock_water, 1);
    act(s.world, { op: "remove", id: "risk" });
    assert.equal(code(run(s)), "fill");
  }
  {
    // Saving midway through a timed action must not debit or restart it.
    const s = orchard();
    const pending = progress(s, 10).at(-1);
    assert.equal(pending.status, "working");
    const tree = one(s.world, "tree");
    assert.equal(tree.data.stock_wet, 1);
    const frozen = structuredClone(s.world);
    for (let i = 0; i < 20; i++) inspect(s);
    assert.deepEqual(s.world, frozen);
    const { world } = await restoreCopy(
      new Blob([
        JSON.stringify({ app: "guji-island", version: 2, book: { world: s.world }, library: [] }),
      ]),
      native,
      new AbortController().signal,
    );
    const resumed = { ...s, world, actor: one(world, "pilot") };
    const a = progress(s, 3);
    const b = [...progress(resumed, 1), ...progress(resumed, 2)];
    assert.deepEqual(b, a);
    assert.deepEqual(
      a.map((r) => r.status),
      ["working", "completed", "completed"],
    );
    assert.equal(resumed.actor.data.stock_satiety, 1);
    assert.equal(one(world, "tree").data.stock_wet, 0);
  }
  for (const def of [charging, lunar]) {
    const s = station(def);
    const seen = inspect(s);
    assert.equal(seen.selected.target.id, "near");
    assert.equal(run(s).status, "working");
    const close = one(s.world, "near");
    close.data["stock_" + def.source.key] = 0;
    const alt = inspect(s);
    assert.equal(alt.selected.target.id, "far");
    assert.equal(alt.view.actions.find((a) => a.target.id === "near").unavailable, "shortage");
    const relocated = one(s.world, "far");
    relocated.x += grid.unit;
    const cost = inspect(s).reference.cost;
    assert.equal(cost, alt.reference.cost + 1);
    const rows = progress(s, cost);
    assert.equal(rows.at(-1).status, "completed");
    assert.equal(rows.at(-1).target.id, "far");
    assert.equal(s.actor.data["stock_" + def.reserve.key], 31);
    assert.equal(relocated.data["stock_" + def.source.key], 0);
  }
  {
    const s = station(charging);
    const second = put(s.world, "rabbit", cell(3, 4), "second", { sight: 10, speed: 0.5 });
    enroll(s.world, second, "residents", s.catalog.resources, { battery: 1 });
    const requests = [request(s), request(s, second)];
    const race = () => journeyMinute(s.world, s.catalog, requests).results;
    assert(race().every((row) => row.receipt.status === "working"));
    const copy = structuredClone(s.world);
    const rows = race();
    assert.deepEqual(journeyMinute(copy, s.catalog, requests.toReversed()).results, rows);
    assert.deepEqual(
      rows.map((r) => r.receipt.status),
      ["completed", "shortage"],
    );
    assert.equal(one(s.world, "near").data.stock_cells, 0);
    assert.equal(s.actor.data.stock_battery + second.data.stock_battery, 32);
    assert.equal(rows[1].receipt.changes.length, 0);
    assert.equal(race().find((row) => row.receipt.status === "moving").receipt.target.id, "far");
  }
  {
    const reference = orchard();
    const receipts = progress(reference, 13);
    for (const choose of [
      (view) => nominate(view, view.actions.find((a) => !a.unavailable).id),
      () => {
        throw Error("offline");
      },
      (view) => ({ ...nominate(view, "madeUp"), minute: view.minute - 1 }),
      (view) => {
        view.stock["rack.tool"] = 10;
        return { ...nominate(view, "fake"), changes: [1] };
      },
    ]) {
      const alternative = orchard();
      assert.deepEqual(progress(alternative, 13, choose), receipts);
      assert.deepEqual(alternative.world, reference.world);
    }
  }
  {
    const s = station(charging);
    s.catalog.recipes[0].range = 0;
    const second = put(s.world, "rabbit", cell(3, 4), "second", { sight: 10, speed: 0.5 });
    enroll(s.world, second, "residents", s.catalog.resources, { battery: 1 });
    const both = journeyMinute(s.world, s.catalog, [request(s), request(s, second)]).results;
    assert.deepEqual(
      both.map((r) => r.receipt.status),
      ["moving", "blocked"],
    );
    assert.equal(where(s.actor), cell(2, 4));
    assert.equal(where(second), cell(3, 4));
    assert.equal(one(s.world, "near").data.stock_cells, 1);
  }
  {
    const s = station(lunar);
    const first = run(s);
    assert.equal(first.status, "working");
    s.actor.movable = false;
    assert.equal(run(s).status, "held");
    s.actor.movable = true;
    assert.equal(run(s).status, "working");
    assert.equal(one(s.world, "near").data.stock_rays, 1);
    assert.equal(run(s).status, "completed");
    assert.equal(one(s.world, "near").data.stock_rays, 0);
  }
  {
    const s = station(charging);
    for (let j = 0; j < 31; j++) {
      const q = put(s.world, "lamp", cell(4, 4), "node" + j, { provides: "charge" });
      enroll(s.world, q, "stations", s.catalog.resources, { cells: 1 });
    }
    const receipt = run(s);
    assert.equal(receipt.status, "budget");
    assert.equal(s.actor.data.stock_battery, 1);
  }
  {
    const s = orchard();
    let call = 0;
    const provider = (view) => {
      call++;
      const first = view.actions.find((a) => !a.unavailable);
      return nominate(view, first.id);
    };
    for (let t = 0; t < 13; t++) run(s, provider);
    assert.equal(call, 13);
    assert.equal(s.actor.data.stock_satiety, 1);
  }
  const repeated = snapshot(0, { a: 2, b: 0 }, [
    { id: "repeat", site: 0, duration: 3, remaining: 1, spend: { a: 1 }, give: { b: 1 } },
  ]);
  assert.equal(plan(repeated, { key: "b", minimum: 2 }, () => 0).cost, 4);
  const over = snapshot(
    0,
    { a: 1, b: 0 },
    [{ id: "tooMuch", site: 0, duration: 1, spend: { a: 1 }, give: { b: 2 } }],
    { b: 1 },
  );
  assert.equal(plan(over, { key: "b", minimum: 1 }, () => 0).status, "unavailable");
  assert.deepEqual(
    attempt(over, "tooMuch", () => 0),
    { reason: "capacity", key: "b" },
  );
  assert.deepEqual(over.stock, { a: 1, b: 0 });
  assert.throws(() => snapshot(0, { a: 2 }, [], { a: 1 }));
  console.log(
    "Journey: 5 real exchanges, 13/19 steps, detours, interruptions, conflicts and offline replay passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
