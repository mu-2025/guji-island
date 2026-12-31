// Run with node scripts/build.mjs && node scripts/check-planning.mjs.
import assert from "node:assert/strict";
import { createServer } from "vite";
import { attempt, plan, snapshot } from "../examples/habitat/planning.mjs";

const server = await createServer({
  server: { middlewareMode: true, watch: null, ws: false, hmr: false },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
try {
  const { offers } = await server.ssrLoadModule("/src/engine/living/semantics.ts");
  const { empty, put, where } = await server.ssrLoadModule("/examples/habitat/scenes.ts");

  // One unobstructed row. Each site is a cell, one step apart. The fixtures
  // explicitly expose only known sites. A capability by itself conveys no stock.
  const walk = (from, to) => Math.abs(from - to);
  for (const [capability, resource, need] of [
    ["charge", "power", "battery"],
    ["moonlight", "light", "magic"],
  ]) {
    const w = empty();
    const sites = [66, 72].map((cell, i) => put(w, "lamp", cell, "node" + i, { provides: capability }));
    const goal = { key: need, minimum: 31 };
    const stock = { [need]: 1, ["node0." + resource]: 10, ["node1." + resource]: 10 };
    const observe = () =>
      snapshot(
        64,
        stock,
        sites
          .filter((e) => offers(e, capability))
          .map((e) => ({
            id: e.id,
            site: where(e),
            duration: 2,
            spend: { [e.id + "." + resource]: 10 },
            give: { [need]: 30 },
          })),
      );
    const original = observe();
    const first = plan(original, goal, walk);
    assert.deepEqual(first.steps, ["node0"]);
    assert.equal(first.cost, 4);
    assert.deepEqual(original.stock, stock);
    sites[0].name = "Something else";
    sites.reverse();
    assert.deepEqual(plan(observe(), goal, walk), first);
    const blocked = (from, to) => (to === 66 ? Infinity : walk(from, to));
    assert.equal(attempt(observe(), "node0", blocked).reason, "unreachable");
    assert.deepEqual(plan(observe(), goal, blocked).steps, ["node1"]);
    // Another resident claims the last unit before this one can act.
    const spent = attempt(original, "node0", walk);
    assert.equal(spent.stock[need], 31);
    stock["node0." + resource] = spent.stock["node0." + resource];
    assert.equal(stock["node0." + resource], 0);
    assert.equal(attempt(observe(), "node0", walk).reason, "shortage");
    const revised = plan(observe(), goal, walk);
    assert.deepEqual(revised.steps, ["node1"]);
    const result = attempt(observe(), revised.steps[0], walk);
    assert.equal(result.stock[need], 31);
    assert.equal(result.stock["node1." + resource], 0);
    sites[0].data.visible = false;
    assert.equal(attempt(observe(), "node1", walk).reason, "missing");
    assert.equal(plan(observe(), goal, walk).status, "unavailable");
    console.log(capability, { first, revised });
  }

  const goal = { key: "full", minimum: 1 };
  const stock = { tool: 1, bucket: 0, well: 1, water: 0, wet: 0, fruit: 0, full: 0, snack: 0 };
  const actions = [
    { id: "eat", site: 7, duration: 1, spend: { fruit: 1 }, give: { full: 1 } },
    { id: "wait", site: 7, duration: 3, spend: { wet: 1 }, give: { fruit: 1 } },
    { id: "water", site: 7, duration: 1, spend: { water: 1 }, give: { wet: 1 } },
    { id: "fill", site: 4, duration: 1, require: { bucket: 1 }, spend: { well: 1 }, give: { water: 1 } },
    { id: "fetch", site: 2, duration: 1, spend: { tool: 1 }, give: { bucket: 1 } },
    { id: "shortcut", site: 3, duration: 1, spend: { snack: 1 }, give: { full: 1 } },
  ];
  let view = snapshot(1, stock, actions);
  const expected = ["fetch", "fill", "water", "wait", "eat"];
  const initial = plan(view, goal, walk);
  assert.deepEqual(initial.steps, expected);
  assert.equal(initial.cost, 13);
  let total = 0;
  for (const id of expected) {
    const next = plan(view, goal, walk);
    assert.equal(next.steps[0], id);
    const outcome = attempt(view, id, walk);
    total += outcome.cost;
    view = snapshot(outcome.at, outcome.stock, actions);
    if (id === "fetch") {
      const shortcut = snapshot(view.at, { ...view.stock, snack: 1 }, actions);
      assert.deepEqual(plan(shortcut, goal, walk).steps, ["shortcut"]);
      const dry = snapshot(view.at, { ...view.stock, well: 0 }, actions);
      assert.equal(plan(dry, goal, walk).status, "unavailable");
      assert.equal(attempt(dry, "fill", walk).reason, "shortage");
      assert.equal(dry.stock.bucket, 1);
    }
  }
  assert.equal(total, initial.cost);
  assert.deepEqual(plan(view, goal, walk).steps, []);
  assert.equal(view.stock.full, 1);
  assert.equal(view.stock.well, 0);
  console.log("orchard", initial);

  const change = { id: "repeat", site: 1, duration: 1, give: { fruit: 1 } };
  const run = (list) => plan(snapshot(1, stock, list), goal, walk);
  assert.equal(run([{ ...change, spend: { tool: 1 }, give: { tool: 1 } }]).status, "unavailable");
  const rollback = snapshot(0, stock, [{ ...change, site: 0, spend: { tool: 1, bucket: 1 } }]);
  assert.equal(attempt(rollback, "repeat", walk).reason, "shortage");
  assert.deepEqual(rollback.stock, stock);
  // A two-step route can beat the cheapest first action and a slow direct route.
  const routes = [
    { id: "direct", site: 1, duration: 9, give: { full: 1 } },
    { id: "near", site: 1, duration: 1, give: { water: 1 } },
    { id: "slow", site: 1, duration: 6, spend: { water: 1 }, give: { full: 1 } },
    { id: "far", site: 3, duration: 1, give: { fruit: 1 } },
    { id: "quick", site: 3, duration: 1, spend: { fruit: 1 }, give: { full: 1 } },
  ];
  assert.deepEqual(run(routes).steps, ["far", "quick"]);
  assert.deepEqual(run(routes.reverse()).steps, ["far", "quick"]);
  assert.equal(run([change]).status, "depth");
  const many = Object.keys(stock)
    .filter((k) => k !== "full")
    .map((key) => ({ ...change, id: key, give: { [key]: 1 } }));
  assert.deepEqual(run(many), { status: "budget", expanded: 256 });
  assert.throws(() => run([change, change]), /Invalid action/);
  assert.throws(() => run([{ ...change, spend: { well: -1 } }]), /Invalid resource/);
  assert.throws(() => run(Array(33).fill(change)), /Too many/);
  console.log("Bounds and invalid input checks passed.");
} finally {
  await server.close();
}
