import assert from "node:assert/strict";
import { createServer } from "vite";
import { example } from "./protocol-examples.mjs";

const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const load = (name) => server.ssrLoadModule("/src/engine/" + name + ".ts");
  const { native, start, make } = await load("library");
  const { one } = await load("types");
  const { advance } = await load("rules");
  const { edit } = await load("changes");
  const { restoreCopy } = await load("backup");
  const { capture, forkSnapshot } = await load("snapshots");
  const { applyAbility, validateAbilities } = await load("living/abilities");
  const { nominate } = await load("living/ports");
  const { supply, generator } = await load("living/equipment");
  const { orchardWorld } = await load("living/orchard-world");
  const { plots, fieldView, inputs, cropRecipe, orchardStats, sourceOf } =
    await load("living/cultivation");
  const { context } = await server.ssrLoadModule("/src/bridge/protocol.ts");
  globalThis.fetch = () => assert.fail("No network during cultivation");
  const copy = structuredClone;
  const plain = (w) => JSON.parse(JSON.stringify({ ...w, name: "test" }));
  const restore = async (world) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, book: { world }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const apply = (w, ops, origin = "control") =>
    edit(w, native, { origin, cn: "果园", en: "Orchard", ops, species: [], laws: [] }, "果园");
  const policy = (w, mode) =>
    plots(w).map((t) => ({
      op: "ability",
      id: t.id,
      ability: { kind: "harvest", binding: t.port.binding, policy: mode },
    }));
  const act = (w, e, op) => applyAbility(w, e, { binding: e.port.binding, ...op });
  const grow = (w, steps, nomination, chunk = 1) => {
    const until = w.minute + steps;
    while (w.minute < until) {
      for (let i = 0; i < chunk && w.minute < until; i++) {
        advance(w, native, [], undefined, undefined, { nominate: nomination });
        for (const e of w.entities) {
          for (const stock of e.port?.profile.stock ?? [])
            assert(
              Number.isInteger(stock.amount) && stock.amount >= 0 && stock.amount <= stock.capacity,
            );
          if (!e.port?.plot) continue;
          assert(e.data.fruit >= 0 && e.data.fruit <= 4 && e.data.seeds >= 0 && e.data.seeds <= 1);
          assert(e.port.plot.log.length <= 16);
        }
      }
    }
  };
  const dawn = (w, n, fn, chunk) => grow(w, (n - 1) * 1440 + 480 - w.minute, fn, chunk);
  const fruit = (w) => orchardStats(w).fruit;
  const stock = (w, id = "well") => one(w, id).port.profile.stock[0];
  const fresh = () => orchardWorld("果园");
  {
    const w = fresh(),
      e = one(w, "peach");
    const r = copy(e.port.plot.recipe);
    act(w, e, { kind: "detach" });
    apply(w, [example("跨日种植")]);
    assert.deepEqual(e.port.plot.recipe, r);
  }
  // From the same save, change only how harvest is shared. Retain a branch at
  // the shortage and switch policy without restoring supplies or resetting hunger.
  {
    const first = fresh(),
      seed = copy(first);
    apply(seed, policy(seed, "seed"));
    dawn(first, 3);
    dawn(seed, 3);
    const poor = first.mornings[0],
      grown = seed.mornings[0];
    assert.equal(poor.fruit, 0);
    assert.equal(poor.hunger, 100);
    assert(grown.fruit > poor.fruit && grown.bearing > poor.bearing && grown.hunger < poor.hunger);
    const archive = capture({ id: "test", world: first }, "原地");
    const changed = forkSnapshot(archive).world;
    apply(changed, policy(changed, "seed"));
    assert.deepEqual(orchardStats(changed), poor);
    assert.equal(stock(changed).amount, stock(first).amount);
    dawn(changed, 6);
    assert(
      changed.mornings[0].hunger <= 50 && fruit(changed) >= 2 && orchardStats(changed).bearing >= 2,
    );
    assert.deepEqual(archive.world, first);
    validateAbilities(changed);
    assert.deepEqual(plain(await restore(changed)), plain(changed));
    // Repeat from the very beginning with batches, save mid-growth and
    // after a real meal, resume with the same suggestion or a failed service.
    let replay = copy(fresh());
    let calls = 0;
    const same = (v, d, step) => {
      calls++;
      const a = nominate(v, step);
      v.actions.length = 0;
      return a;
    };
    grow(replay, 12, same, 32);
    assert(one(replay, "picker").port.recollections?.length);
    replay = await restore(replay);
    grow(replay, 850, same, 32);
    replay = await restore(replay);
    dawn(replay, 3, same, 32);
    assert(calls > 0);
    assert.deepEqual(plain(replay), plain(first));
    apply(replay, policy(replay, "seed"));
    dawn(
      replay,
      4,
      () => {
        throw Error("offline");
      },
      32,
    );
    replay = await restore(replay);
    dawn(replay, 6, () => ({ version: 1, minute: -1 }), 32);
    assert.deepEqual(plain(replay), plain(changed));
    const ctx = context(replay, native);
    assert(!ctx.recent.some((t) => t.cropEvent || t.portEvent));
    assert(!JSON.stringify(ctx).includes('"mornings"'));
    console.log("Cross-day divergence, recovery, single steps, batches, branches and restores agree.");
  }
  // Seed dispersal follows the actual eater and consumes exactly one fruit.
  {
    const a = fresh(),
      b = fresh();
    for (const w of [a, b]) {
      apply(w, policy(w, "carry"));
      const actor = one(w, "picker");
      Object.assign(actor, { x: -1.15, z: -0.65 });
      const near = one(w, w === a ? "lemon" : "berry");
      Object.assign(near, { x: -0.1, z: 0.3 });
      const far = one(w, w === a ? "berry" : "lemon");
      Object.assign(far, { x: 2, z: -2 });
      const before = copy(w);
      for (let n = 0; n < 4; n++) for (const e of plots(w)) fieldView(w, e);
      assert.deepEqual(w, before);
      grow(w, 1);
      assert.equal(fruit(w), 0);
      assert.equal(near.data.seeds, 1);
      assert.equal(far.data.seeds, 0);
      assert.equal(near.port.plot.ticks, 0);
      assert.equal(actor.port.recollections[0].outcome, "completed");
      assert(actor.data.hunger < 20);
    }
    assert.notDeepEqual(
      plots(a).map((t) => t.data.seeds),
      plots(b).map((t) => t.data.seeds),
    );
  }
  // No free water: an empty or replaced supplier cannot run a recipe.
  {
    const w = fresh();
    w.traits.life = false;
    const tree = one(w, "peach"),
      well = one(w, "well");
    const recipe = copy(tree.port.plot.recipe);
    delete well.port.profile.renew;
    act(w, well, { kind: "supply", key: "wellWater", amount: 0 });
    grow(w, 300);
    assert.equal(fruit(w), 1);
    assert.equal(tree.port.plot.blocked, "empty");
    assert.equal(tree.port.plot.log.length, 1);
    act(w, well, { kind: "supply", key: "wellWater", amount: 1 });
    grow(w, 1);
    assert.equal(fruit(w), 3);
    assert.equal(stock(w).amount, 0);
    act(w, well, { kind: "detach" });
    applyAbility(w, well, { kind: "install", profile: supply("wellWater", "bucket", 7, 0, "always") });
    grow(w, 260);
    assert(!sourceOf(w, recipe.input));
    assert.equal(stock(w).amount, 7);
    assert.equal(tree.port.plot.blocked, "missing");
    const repaired = await restore(w);
    const t = one(repaired, "peach"),
      moon = inputs(repaired).find((i) => i.key === "moonlight");
    const before = copy(repaired);
    for (const patch of [
      { input: moon },
      { input: { ...moon, unit: "bucket" }, when: "night" },
      { cost: 0 },
      { minutes: 2 },
      { yield: 1.5 },
      { policy: "other" },
      { version: 2 },
    ]) {
      assert.throws(() => act(repaired, t, { kind: "tend", recipe: { ...recipe, ...patch } }));
      assert.deepEqual(repaired, before);
    }
    act(repaired, t, {
      kind: "tend",
      recipe: { ...recipe, input: moon, when: "night", minutes: 30, cost: 2, yield: 1 },
    });
    assert.equal(t.port.plot.ticks, 0);
    grow(repaired, 1140 - repaired.minute);
    const light = stock(repaired, "fall").amount;
    grow(repaired, 1);
    // The night supplier renews on the first minute of its open phase.
    assert.equal(stock(repaired, "fall").amount, light + 1);
    assert.equal(fruit(repaired), 3);
    grow(repaired, 29);
    assert.equal(fruit(repaired), 4);
    assert.equal(stock(repaired, "fall").amount, light + 1 - 2);
    assert.match(t.port.plot.log[0].why, /月光 7 → 5/);
    assert.equal(stock(repaired).amount, 7);
    grow(repaired, 30);
    assert.equal(t.port.plot.blocked, "full");
    assert.equal(fruit(repaired), 4);
  }
  // Share the last unit at the same time. The tree waiting longest takes
  // the next one. Repeated edits never resume or fast-forward the clock.
  {
    const w = fresh();
    w.traits.life = false;
    const well = one(w, "well");
    delete well.port.profile.renew;
    const [a, b] = plots(w);
    for (const t of [a, b]) {
      t.data.growth = 1;
      t.data.fruit = 0;
      t.port.plot.ticks = 479;
    }
    stock(w).amount = 1;
    grow(w, 1);
    assert.equal(fruit(w), 2);
    assert.equal(stock(w).amount, 0);
    const winner = plots(w).find((t) => t.data.fruit);
    const next = winner === a ? b : a;
    assert.equal(next.port.plot.blocked, "empty");
    stock(w).amount = 1;
    winner.port.plot.ticks = 479;
    grow(w, 1);
    assert.equal(next.data.fruit, 2);
    assert.equal(stock(w).amount, 0);
    assert.equal(winner.data.fruit, 2);
    const ticks = next.port.plot.ticks;
    w.env.temperature = -3;
    grow(w, 120);
    assert.equal(next.port.plot.ticks, ticks);
    w.env.temperature = 20;
    w.traits.garden = false;
    grow(w, 60);
    assert.equal(next.port.plot.ticks, ticks);
    w.traits.garden = true;
    apply(w, [{ op: "env", data: { hour: 8 } }]);
    assert.equal(w.mornings, undefined);
    assert.equal(next.port.plot.ticks, ticks);
  }
  {
    const w = fresh();
    w.traits.life = false;
    const gen = make(w, native.rock, -1, 0, { id: "sun" });
    applyAbility(w, gen, { kind: "install", profile: generator("day", 0, 1) });
    grow(w, 3);
    assert.equal(stock(w, "sun").amount, 1);
    one(w, "peach").data.visible = false;
    grow(w, 2);
    assert.equal(stock(w, "sun").amount, 3);
    assert.equal(one(w, "peach").port.plot.ticks, 6);
  }
  {
    const w = fresh();
    w.traits.life = false;
    const count = w.entities.length;
    const recipe = {
      ...cropRecipe(inputs(w)[0]),
      minutes: 30,
      policy: "seed",
      yield: 4,
      when: "always",
    };
    for (let i = 0; i < 5; i++)
      applyAbility(w, make(w, native.grove, 0, i / 2, { data: { growth: 0.12, fruit: 0 } }), {
        kind: "cultivate",
        recipe,
      });
    const ninth = make(w, native.grove, 2, -2, { data: { fruit: 0 } });
    assert.throws(() => applyAbility(w, ninth, { kind: "cultivate", recipe }));
    for (const t of plots(w)) act(w, t, { kind: "tend", recipe });
    one(w, "well").port.profile.renew.every = 1;
    grow(w, 1440 * 9, undefined, 32);
    assert.equal(plots(w).length, 8);
    assert.equal(w.entities.length, count + 6);
    assert.equal(w.mornings.length, 7);
    assert(orchardStats(w).bearing > 1);
    assert.deepEqual(plain(await restore(w)), plain(w));
    console.log("Finite slots, shared input, dispersal, shade, loss and replacement passed.");
  }
  {
    const w = fresh();
    assert.throws(() => apply(w, policy(w, "seed"), "typed"));
    assert.throws(() => apply(w, [{ op: "change", id: "peach", data: { fruit: 4 } }]));
    assert.throws(() => apply(w, [{ op: "task", control: { to: "peach.fruit", value: 3 } }]));
    assert.equal(fruit(w), 1);
    for (const alter of [
      (p) => (p.recipe.input.binding = "b99999"),
      (p) => (p.ticks = 500),
      (p) => (p.last = w.minute),
      (p) => (p.recipe.minutes = 0),
      (p) => (p.recipe.yield = 9),
      (p) => (p.recipe.unsafe = true),
      (p) => (p.log = [{}]),
    ]) {
      const bad = copy(w);
      alter(plots(bad)[0].port.plot);
      await assert.rejects(restore(bad));
    }
    const bad = copy(w);
    bad.mornings = [orchardStats(w)];
    await assert.rejects(restore(bad));
    const legacy = start("Old", "blank", 3);
    grow(legacy, 1440);
    assert(!Object.hasOwn(legacy, "mornings"));
    assert.deepEqual(plain(await restore(legacy)), plain(legacy));
  }
} finally {
  globalThis.fetch = original;
  await server.close();
}
