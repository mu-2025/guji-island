// Isolated protocol experiment. No provider calls or player data.
import assert from "node:assert/strict";
import { createServer } from "vite";
import { example } from "./protocol-examples.mjs";
const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, watch: null, ws: false, hmr: false },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const originalFetch = globalThis.fetch;
try {
  const load = (p) => server.ssrLoadModule("/" + p + ".ts");
  const { native } = await load("src/engine/library");
  const { one } = await load("src/engine/types");
  const { advance } = await load("src/engine/rules");
  const { restoreCopy } = await load("src/engine/backup");
  const { terrain } = await load("src/engine/living/perception");
  const { empty, put, act, grid, cell } = await load("examples/habitat/scenes");
  const { charging, lunar, station } = await load("examples/habitat/port-scenes");
  const { validateCatalog, identity, goal, enroll, inspectPorts, nominate, usePort } =
    await load("src/engine/living/ports");
  globalThis.fetch = () => assert.fail("network request");
  const read = (w, e, schema) => inspectPorts(w, e, schema, terrain(w, native, grid));
  const use = (w, e, schema, p) => usePort(w, e, schema, native, grid, p);
  const tick = (w) => advance(w, native, [], undefined, grid);
  const backup = async (world) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, book: { world }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const declaration = example("离线端口实验");
  validateCatalog(declaration);
  for (const mutation of [
    (c) => (c.version = 99),
    (c) => c.resources.push(c.resources[0]),
    (c) => c.recipes.push(c.recipes[0]),
    (c) => (c.recipes[0].spend = []),
    (c) => (c.recipes[0].give[0].unit = "pulse"),
    (c) => c.recipes[0].spend.push(c.recipes[0].spend[0]),
    (c) => (c.recipes[0].spend[0].amount = -1),
    (c) => (c.recipes[0].spend[0].amount = 0.5),
    (c) => (c.recipes[0].give[0].amount = 6),
    (c) => (c.recipes[0].duration = 0),
    (c) => (c.recipes[0].target = { group: "sources", id: "bulb" }),
    (c) => (c.recipes[0].range = 3),
    (c) => (c.recipes[0].give = c.recipes[0].spend),
    (c) => (c.recipes[0].give[0].key = "__proto__"),
    (c) => (c.recipes[0].code = "unknown"),
  ]) {
    const bad = structuredClone(declaration);
    mutation(bad);
    assert.throws(() => validateCatalog(bad));
  }
  for (const definition of [charging, lunar]) {
    const { world: w, catalog, demand, actor } = station(definition);
    const before = structuredClone(w);
    const { view } = read(w, actor, catalog);
    const id = view.actions.find((a) => a.target.id === "near").id;
    assert.deepEqual(goal(view, catalog, demand), {
      key: "pilot." + definition.reserve.key,
      minimum: 31,
    });
    assert.throws(() => goal(view, catalog, { ...demand, unit: "bogus" }));
    const first = nominate(view, id);
    view.stock["near." + definition.source.key] = 999;
    view.actions.find((a) => a.id === id).give = { arbitrary: 999 };
    assert.deepEqual(w, before);
    for (const extra of [
      { minute: w.minute - 1 },
      { version: 2 },
      { actor: { ...first.actor, binding: "invalid" } },
      { changes: [] },
      { action: id + "/extra" },
    ]) {
      const invalid = use(w, actor, catalog, { ...first, ...extra });
      assert.notEqual(invalid.status, "working");
      assert.deepEqual(invalid.changes, []);
      assert.deepEqual(w, before);
    }
    const request = use(w, actor, catalog, first);
    assert.equal(request.status, "working");
    assert.deepEqual(request.changes, []);
    assert.equal(use(w, actor, catalog, first).status, "duplicate");
    assert.equal(actor.data["stock_" + definition.reserve.key], 1);
    tick(w);
    assert.equal(use(w, actor, catalog, first).status, "stale");
    const resumed = await backup(w);
    const second = nominate(read(w, actor, catalog).view, id);
    const receipt = use(w, actor, catalog, second);
    assert.equal(receipt.status, "completed");
    assert.deepEqual(
      receipt.changes.map((c) => [c.owner, c.before, c.after]),
      [
        ["near", 1, 0],
        ["pilot", 1, 31],
      ],
    );
    assert.equal(w.history.at(-1).no, receipt.event);
    const other = use(resumed, one(resumed, "pilot"), catalog, JSON.parse(JSON.stringify(second)));
    assert.deepEqual(other, receipt);
    assert.equal(use(w, actor, catalog, second).status, "duplicate");
    tick(w);
    assert.equal(use(w, actor, catalog, { ...second, minute: w.minute }).status, "shortage");
  }
  // A changed catalog cannot reinterpret existing inventory by changing
  // its unit. A partially affordable recipe cannot debit its first input.
  {
    const { world: w, catalog, actor } = station(charging);
    const item = catalog.recipes[0];
    const { view } = read(w, actor, catalog);
    const selected = nominate(view, view.actions.find((a) => a.target.id === "near").id);
    const before = structuredClone(w);
    const redefined = structuredClone(catalog);
    redefined.resources[0].unit = redefined.recipes[0].spend[0].unit = "liter";
    assert.equal(use(w, actor, redefined, selected).status, "unit");
    assert.deepEqual(w, before);
    item.give = [{ owner: "provider", key: "cells", unit: "cell", amount: 1 }];
    item.spend = [{ owner: "actor", key: "battery", unit: "joule", amount: 1 }];
    item.require = [{ owner: "actor", key: "battery", unit: "joule", amount: 2 }];
    assert.equal(use(w, actor, catalog, selected).status, "require");
    assert.deepEqual(w, before);
    catalog.resources.push({ key: "permit", unit: "pass", capacity: 2 });
    item.require = [];
    actor.data.stock_permit = 0;
    actor.data.unit_permit = "pass";
    item.spend.push({ owner: "actor", key: "permit", unit: "pass", amount: 1 });
    assert.equal(use(w, actor, catalog, selected).status, "shortage");
    assert.equal(actor.data.stock_battery, 1);
    assert.equal(one(w, "near").data.stock_cells, 1);
  }
  const sample = () => {
    const w = empty();
    w.traits.life = false;
    const join = (id, kind, x, group, stock, values = {}) => {
      const e = put(w, kind, cell(x, 4), id, values);
      enroll(w, e, group, declaration.resources, stock);
      return e;
    };
    const actor = join("cooler", "fridge", 3, "loads", { reserve: 0 }, { sight: 6 });
    const flower = join(
      "flower",
      "tree",
      4,
      "sources",
      { light: 1 },
      { solid: false, provides: "glow" },
    );
    flower.name = "发光花";
    const swarm = join("swarm", "ball", 2, "sources", { light: 2 }, { provides: "glow" });
    swarm.name = "萤火虫群";
    const late = join("beacon", "lamp", 5, "loads", { reserve: 1 }, { sight: 6 });
    const start = (q = actor, catalog = declaration) => read(w, q, catalog);
    const pick = (provider, a = actor, catalog = declaration) => {
      const { view } = start(a, catalog);
      return nominate(view, view.actions.find((x) => x.target.id === provider.id).id);
    };
    return { w, actor, flower, swarm, late, start, pick, join };
  };
  {
    const { w, actor, flower, swarm, start, pick } = sample();
    const first = pick(flower);
    flower.name = swarm.name;
    flower.visual = "rock";
    w.entities.reverse();
    assert.deepEqual(pick(flower), first);
    assert.equal(use(w, actor, declaration, first).status, "completed");
    tick(w);
    assert.equal(use(w, actor, declaration, pick(swarm)).status, "completed");
    assert.equal(actor.data.stock_reserve, 2);
    assert.equal(flower.data.stock_light, 0);
    assert.equal(swarm.data.stock_light, 1);
    assert.equal(start().view.actions.length, 2);
  }
  {
    const { w, actor, flower, swarm, start } = sample();
    const schema = structuredClone(declaration);
    const day = schema.recipes[0];
    day.target = identity(flower);
    day.when = "day";
    const night = { ...day, id: "afterDark", when: "night", target: identity(swarm) };
    schema.recipes.push(night);
    assert.deepEqual(
      start(actor, schema).view.actions.map((a) => a.target.id),
      ["flower"],
    );
    w.minute = 1140;
    assert.deepEqual(
      start(actor, schema).view.actions.map((a) => a.target.id),
      ["swarm"],
    );
    const { view } = start(actor, schema);
    const p = nominate(view, view.actions[0].id);
    const before = structuredClone(w);
    const copy = await backup(w);
    assert.deepEqual(
      use(w, actor, schema, p),
      use(copy, one(copy, "cooler"), schema, structuredClone(p)),
    );
    assert.equal(swarm.data.stock_light, 1);
    assert.equal(flower.data.stock_light, 1);
    assert.equal(before.entities.find((e) => e.id === "swarm").data.stock_light, 2);
  }
  {
    const { w, actor, flower, late, pick } = sample();
    const first = pick(flower),
      other = pick(flower, late);
    const a = use(w, actor, declaration, first),
      b = use(w, late, declaration, other);
    assert.equal(a.status, "completed");
    assert.equal(b.status, "shortage");
    assert.equal(flower.data.stock_light, 0);
    assert.equal(late.data.stock_reserve, 1);
    assert.deepEqual(b.changes, []);
  }
  {
    const { w, actor, flower, start, pick, join } = sample();
    const fixed = structuredClone(declaration);
    fixed.recipes[0].target = identity(flower);
    const old = pick(flower, actor, fixed);
    act(w, { op: "remove", id: "flower" });
    const replacement = join("flower", "lamp", 4, "sources", { light: 3 }, { provides: "glow" });
    assert.equal(replacement.born, flower.born);
    assert.notEqual(identity(replacement).binding, old.action.split("/")[2]);
    assert.equal(start(actor, fixed).view.actions.length, 0);
    assert.equal(use(w, actor, fixed, old).status, "missing");
    assert.equal(start().view.actions.length, 2);
    assert.equal(use(w, actor, declaration, old).status, "missing");
    assert.equal(replacement.data.stock_light, 3);
  }
  for (const [reason, change] of [
    ["unit", (f) => (f.flower.data.unit_light = "charge")],
    ["inventory", (f) => delete f.flower.data.stock_light],
    [
      "capability",
      (f) => {
        f.flower.data.provides = "";
        f.flower.data.tags = "glow";
        f.flower.name = "glow";
      },
    ],
    ["unseen", (f) => (f.flower.data.visible = false)],
    ["distance", (f) => (f.flower.x += 1)],
    [
      "unreachable",
      (f) => {
        f.flower.x += 0.2;
        Object.assign(f.flower.data, { solid: true, size: 5 });
      },
    ],
    ["capacity", (f) => (f.actor.data.stock_reserve = 5)],
    ["held", (f) => (f.actor.movable = false)],
    [
      "shortage",
      (f) => {
        f.flower.fx.stock_light = 9;
        f.flower.data.stock_light = 0;
      },
    ],
  ]) {
    const f = sample();
    const nominated = f.pick(f.flower);
    change(f);
    const copy = structuredClone(f.w);
    const receipt = use(f.w, f.actor, declaration, nominated);
    assert.equal(receipt.status, reason, reason);
    assert.deepEqual(f.w, copy);
    if (reason === "unseen") assert(!JSON.stringify(f.start().view).includes("flower"));
  }
  {
    const { actor, world: w, catalog } = station(lunar);
    const req = nominate(
      read(w, actor, catalog).view,
      "collect/near/" + identity(one(w, "near")).binding,
    );
    assert.equal(use(w, actor, catalog, req).status, "working");
    tick(w);
    tick(w);
    assert.equal(use(w, actor, catalog, { ...req, minute: w.minute }).status, "working");
    assert.equal(actor.data.stock_magic, 1);
    w.minute = 1440 + 360;
    assert.equal(use(w, actor, catalog, { ...req, minute: w.minute }).status, "closed");
    assert.equal(one(w, "near").data.stock_rays, 1);
  }
  {
    const { start, join } = sample();
    for (let i = 0; i < 33; i++)
      join("extra" + i, "lamp", 4, "sources", { light: 1 }, { provides: "glow" });
    const { view, exceeded } = start();
    assert(exceeded);
    assert.equal(view.actions.length, 32);
    assert.equal(new Set(view.actions.map((a) => a.target.id)).size, 32);
  }
  console.log(
    "Ports: bounded discovery, units, alternative providers, atomic transfer, stale input, reload and competition passed.",
  );
} finally {
  globalThis.fetch = originalFetch;
  await server.close();
}
