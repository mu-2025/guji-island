import assert from "node:assert/strict";
import { createServer } from "vite";
import { example } from "./protocol-examples.mjs";

const server = await createServer({
  mode: "lite",
  appType: "custom",
  server: { middlewareMode: true, watch: null, ws: false, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const load = (q) => server.ssrLoadModule("/src/engine/" + q + ".ts");
  const { native, start, make } = await load("library");
  const { one, distance } = await load("types");
  const { edit } = await load("changes");
  const { advance } = await load("rules");
  const { restoreCopy } = await load("backup");
  const { gardenWorld } = await load("living/garden-world");
  const { terrain, island } = await load("living/perception");
  const { forecast } = await load("living/decisions");
  const { supply } = await load("living/equipment");
  const { collect, forage } = await load("living/missions");
  const { validateAbilities, applyAbility } = await load("living/abilities");
  const { identity, nominate } = await load("living/ports");
  globalThis.fetch = () => assert.fail("unexpected network");
  const act = (w, ...ops) =>
    edit(w, native, { origin: "control", cn: "编辑", en: "Edit", ops, laws: [], species: [] }, "编辑");
  const setup = (w, e, profile) => applyAbility(w, e, { kind: "install", profile });
  const stock = (w, id, key) => one(w, id).port.profile.stock.find((s) => s.key === key);
  const restore = async (world) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, book: { world }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const peek = (w, id = "pilot", choose) => forecast(w, one(w, id), terrain(w, native, island), choose);
  const step = (w, choose, reports = []) => {
    const actions = [],
      receipts = [],
      minute = w.minute;
    advance(w, native, reports, undefined, undefined, { actions, receipts, nominate: choose });
    assert.equal(w.minute, minute + 1);
    assert.equal(new Set(actions.map((r) => r.actor.id)).size, actions.length);
    for (const r of actions) {
      assert.equal(r.minute, minute);
      if (r.status !== "completed") assert.deepEqual(r.changes, []);
      else assert(w.history.some((t) => t.no === r.event && t.time === minute));
    }
    validateAbilities(w);
    return { actions, receipts };
  };
  const advanceOne = (w, choose) => step(w, choose).actions[0];
  const code = (r) => r.action.split("/")[0];
  const garden = () => gardenWorld("Orchard");
  function finish(w, id = "pilot", max = 120) {
    const actor = one(w, id),
      paid = [];
    for (let i = 0; i < max; i++) {
      const prev = { x: actor.x, z: actor.z };
      const r = advanceOne(w);
      assert(distance(prev, actor) <= actor.data.speed + 1e-8);
      if (r.status === "completed") paid.push(code(r));
      if (actor.data.hunger < 52) return paid;
    }
    assert.fail("did not reach fruit");
  }
  {
    const w = garden(),
      prior = structuredClone(w);
    const expected = ["fetch", "fill", "water", "wait", "eat"];
    const plan = peek(w);
    assert.deepEqual(
      plan.reference.steps.map((id) => id.split("/")[0]),
      expected,
    );
    assert.deepEqual(w, prior);
    assert(plan.reference.expanded <= 256);
    const first = plan.selected;
    const copy = structuredClone(w);
    const actual = [];
    while (one(w, "pilot").data.hunger >= 52 && w.minute - prior.minute < 80) {
      const ref = peek(w),
        result = advanceOne(w);
      if (result.status === "completed") actual.push(code(result));
      if (result.status === "working") {
        assert.equal(code(result), "wait");
        assert.equal(stock(w, "tree", "wet").amount, 1);
        assert.equal(one(w, "tree").data.fruit, 0);
        const resumed = await restore(w);
        const control = structuredClone(w);
        assert.deepEqual(finish(resumed), finish(control));
        assert.deepEqual(
          JSON.parse(JSON.stringify(resumed.entities)),
          JSON.parse(JSON.stringify(control.entities)),
        );
        assert(peek(w).reference.cost < ref.reference.cost);
      }
      if (code(result) === "eat") {
        assert.equal(result.changes[0].key, "fruit");
        assert.equal(result.changes[0].before, 1);
        assert.equal(result.changes[0].after, 0);
        assert.equal(result.changes[1].key, "hunger");
        assert(Math.abs(result.changes[1].before - result.changes[1].after - 60) < 1e-6);
      } else assert(one(w, "pilot").data.hunger >= 75);
    }
    assert.deepEqual(actual, expected);
    assert.equal(stock(w, "rack", "tool").amount, 0);
    assert.equal(stock(w, "well", "wellWater").amount, 2);
    assert.equal(one(w, "tree").data.fruit, 0);
    assert.equal(advanceOne(w).status, "satisfied");
    // Batch stepping vs one minute at a time. No display-frame state is consulted.
    while (copy.minute < w.minute) advance(copy, native, []);
    assert.deepEqual(w, copy);
    console.log("Orchard", first.id, actual, w.minute - prior.minute - 1, "world minutes");
  }
  {
    const w = garden();
    for (let i = 0; i < 10 && !stock(w, "pilot", "bucket").amount; i++) advanceOne(w);
    assert.equal(stock(w, "pilot", "bucket").amount, 1);
    assert.equal(code(advanceOne(w)), "fill");
    act(w, {
      op: "ability",
      id: "stall",
      ability: { kind: "supply", binding: one(w, "stall").port.binding, key: "snack", amount: 1 },
    });
    assert.equal(code(advanceOne(w)), "shortcut");
    assert.deepEqual(finish(w), ["shortcut"]);
    assert.equal(stock(w, "well", "wellWater").amount, 3);
    assert.equal(stock(w, "pilot", "bucket").amount, 1);
    assert.equal(stock(w, "stall", "snack").amount, 0);
  }
  for (const reason of ["blocked", "hidden", "empty", "removed"]) {
    const w = garden(),
      well = one(w, "well");
    for (let i = 0; i < 2; i++) advanceOne(w);
    if (reason === "blocked") make(w, native.rock, -1, -0.36, { id: "wall", data: { size: 1.15 } });
    if (reason === "hidden") well.data.visible = false;
    if (reason === "empty") stock(w, "well", "wellWater").amount = 0;
    if (reason === "removed") act(w, { op: "remove", id: "well" });
    const r = advanceOne(w);
    assert.equal(r.status, "unavailable", reason);
    assert.equal(stock(w, "pilot", "water").amount, 0);
    if (reason === "blocked") act(w, { op: "remove", id: "wall" });
    if (reason === "hidden") well.data.visible = true;
    if (reason === "empty") stock(w, "well", "wellWater").amount = 2;
    if (reason === "removed") {
      const newWell = make(w, native.pool, 0, -1.2, { id: "well" });
      setup(w, newWell, well.port.profile);
      assert.notEqual(well.port.binding, newWell.port.binding);
    }
    assert.deepEqual(finish(w), ["fill", "water", "wait", "eat"]);
  }
  {
    const w = garden();
    const actor = one(w, "pilot");
    actor.data.diet = "meat";
    assert.equal(peek(w).reference.status, "unavailable");
    assert(peek(w).rejected.some((r) => r.reason === "ineligible"));
    actor.data.diet = "fruit";
    make(w, native.rock, actor.x + 0.6, actor.z, { id: "threat", data: { danger: 500, solid: false } });
    const before = distance(actor, one(w, "threat"));
    let calls = 0;
    const r = advanceOne(w, () => {
      calls++;
    });
    assert.equal(r.status, "fleeing");
    assert.equal(calls, 0);
    assert(distance(actor, one(w, "threat")) > before);
    act(w, { op: "remove", id: "threat" });
    assert.deepEqual(finish(w), ["fetch", "fill", "water", "wait", "eat"]);
  }
  {
    const w = garden(),
      actor = one(w, "pilot"),
      tree = one(w, "tree");
    tree.data.food = "apple";
    actor.data.avoid = "apple";
    assert(!peek(w).view.actions.some((a) => a.id.startsWith("eat/")), "An apple is not allowed");
    assert.equal(advanceOne(w).status, "unavailable");
    assert.equal(stock(w, "rack", "tool").amount, 1);
    actor.data.avoid = "";
    actor.data.diet = "apple";
    assert.deepEqual(finish(w), ["fetch", "fill", "water", "wait", "eat"]);
  }
  {
    const w = garden(),
      actor = one(w, "pilot"),
      tree = one(w, "tree");
    tree.data.foodGroups = "citrus";
    for (let i = 0; i < 45 && !tree.data.fruit; i++) advanceOne(w);
    assert.equal(tree.data.fruit, 1);
    const previous = actor.data.hunger;
    actor.data.avoid = "citrus";
    assert.equal(advanceOne(w).status, "unavailable");
    assert.equal(tree.data.fruit, 1);
    assert(actor.data.hunger >= previous);
  }
  for (const why of ["locked", "following", "physics", "player", "script", "sleep"]) {
    const w = garden(),
      actor = one(w, "pilot");
    if (why === "locked") act(w, { op: "mobility", id: "pilot", movable: false });
    if (why === "following") actor.data.follow = "guji";
    if (why === "physics") Object.assign(actor.data, { body: "dynamic", vx: 0.1 });
    if (why === "player") act(w, { op: "move", id: "pilot", x: -2.1, z: 2.1 });
    if (why === "sleep") actor.data.sleeping = true;
    if (why === "script")
      w.laws.push({
        id: "go",
        on: true,
        affected: [],
        active: [],
        count: 0,
        layers: [],
        memory: {},
        title: "Go",
      });
    const reports =
      why === "script"
        ? [
            {
              id: "go",
              memory: {},
              effects: [{ op: "go", id: "pilot", x: -2.1, z: 2.1, data: { speed: 0.1 } }],
            },
          ]
        : [];
    const ref = structuredClone(w);
    delete one(ref, "pilot").port;
    let called = false;
    const tested = step(
      w,
      () => {
        called = true;
      },
      reports,
    );
    step(ref, undefined, reports);
    assert.equal(tested.actions[0].status, "held", why);
    assert(!called);
    assert.equal(distance(one(ref, "pilot"), actor), 0, why);
    assert.equal(stock(w, "rack", "tool").amount, 1);
    assert.equal(one(ref, "pilot").data.hunger, actor.data.hunger);
  }
  {
    const w = garden();
    for (let i = 0; i < 45; i++) if (advanceOne(w).status === "working") break;
    const e = one(w, "pilot");
    assert.equal(e.port.portElapsed, 1);
    e.data.still = true;
    assert.equal(advanceOne(w).status, "held");
    e.data.still = false;
    assert.equal(advanceOne(w).status, "working");
    assert.equal(e.port.portElapsed, 1);
    assert.equal(one(w, "tree").data.fruit, 0);
    // A normal resident may consume the very same fruit after it ripens.
    assert.equal(advanceOne(w).status, "working");
    assert.equal(advanceOne(w).status, "completed");
    assert.equal(one(w, "tree").data.fruit, 1);
    const rival = make(w, native.puff, 1.5, 0.3, {
      id: "first",
      data: { autonomy: true, sight: 5, hunger: 90, speed: 0.3 },
    });
    if (w.minute % 2) w.minute++;
    const { actions, receipts } = step(w);
    assert.equal(receipts.find((r) => r.actor === "first").result, "consumed");
    assert(rival.data.hunger < 52);
    assert.equal(actions[0].status, "shortage");
    assert(e.data.hunger > 70);
    assert.equal(one(w, "tree").data.fruit, 0);
  }
  const setupStations = (key = "battery", phase = "always", unit = "piece") => {
    const w = start("Supply", "blank", 91);
    w.minute = 1140;
    const e = make(w, native.puff, -1.5, 0, {
      id: "pilot",
      data: { autonomy: true, hunger: 10, sight: 7, speed: 0.3, nocturnal: true },
    });
    const near = make(w, native.gem, -0.6, 0, { id: "near", data: { solid: false } });
    const far = make(w, native.gem, 1.8, 0, { id: "far", data: { solid: false } });
    setup(w, e, collect(key, unit, 1, 1.2, 2));
    for (const provider of [near, far]) setup(w, provider, supply(key, unit, 1, 0, phase));
    return { w, e, near, far };
  };
  for (const [resource, phase, unit] of [
    ["battery", "always", "piece"],
    ["moonlight", "night", "piece"],
    ["pollenA", "always", "grain"],
  ]) {
    const { w, near, e, far } = setupStations(resource, phase, unit);
    const shadow = structuredClone(w);
    const policy = (view, demand, first) => {
      assert.equal(demand.key, resource);
      const result = nominate(view, first);
      view.stock["near." + resource] = 999;
      view.actions.length = 0;
      demand.minimum = 99;
      return result;
    };
    const first = advanceOne(w, policy);
    assert.equal(first.status, "working");
    assert.deepEqual(first, advanceOne(shadow));
    assert.deepEqual(w, shadow);
    stock(w, "near", resource).amount = 0;
    assert.equal(advanceOne(w).target.id, "far");
    for (let i = 0; i < 26 && !stock(w, e.id, resource).amount; i++) advanceOne(w);
    assert.equal(stock(w, e.id, resource).amount, 1);
    assert.equal(stock(w, far.id, resource).amount, 0);
    assert.equal(stock(w, near.id, resource).amount, 0);
    assert.equal(advanceOne(w).status, "satisfied");
    const also = setupStations(resource, phase, unit);
    const fixed = identity(also.near);
    also.e.port.profile.mission.catalog.recipes[0].target = fixed;
    act(also.w, { op: "remove", id: "near" });
    const replacement = make(also.w, native.rock, -0.9, 0, { id: "near" });
    setup(also.w, replacement, supply(resource, unit, 10, 0, phase));
    assert.equal(advanceOne(also.w).status, "unavailable");
  }
  {
    // The actor is inside the last grid cell but outside the true radius.
    const { w, e, near } = setupStations();
    e.x = -1.6;
    near.x = -0.31;
    assert.equal(peek(w).selected.steps, 0);
    assert.equal(peek(w).reference.cost, 3);
    assert.equal(advanceOne(w).status, "moving");
    assert(distance(e, near) <= 1.2);
    assert.equal(advanceOne(w).status, "working");
    assert.equal(advanceOne(w).status, "completed");
  }
  for (const fault of ["throw", "stale", "forged", "missing", "noReply"]) {
    const { w } = setupStations(),
      copy = structuredClone(w);
    const policy = (view, _d, first) => {
      if (fault === "throw") throw Error("offline");
      if (fault === "noReply") return;
      const result = nominate(view, first);
      if (fault === "stale") result.minute--;
      if (fault === "forged") result.changes = [];
      if (fault === "missing") result.action = "absent";
      return result;
    };
    assert(peek(w, "pilot", policy).fallback);
    for (let i = 0; i < 10; i++) {
      assert.deepEqual(advanceOne(w, policy), advanceOne(copy));
    }
    assert.deepEqual(w, copy);
  }
  {
    const { w, e, near, far } = setupStations();
    near.data.visible = false;
    assert.equal(
      advanceOne(w, (view, d, first) => {
        assert(!JSON.stringify(view).includes("near"));
        return nominate(view, first);
      }).target.id,
      "far",
    );
    near.data.visible = true;
    far.x = -0.6;
    far.z = 0.3;
    e.port.profile.mission.prefer = identity(near);
    assert.equal(peek(w).selected.target.id, "near");
    assert.equal(
      advanceOne(w, (view) => nominate(view, view.actions.find((a) => a.target.id === "far").id)).target
        .id,
      "far",
    );
    near.data.visible = false;
    far.data.visible = false;
    const plain = structuredClone(w);
    delete one(plain, "pilot").port;
    for (let i = 0; i < 6; i++) {
      step(w);
      step(plain);
      assert.equal(distance(e, one(plain, "pilot")), 0);
    }
  }
  {
    const { w, e } = setupStations();
    const other = make(w, native.puff, -0.9, 0.6, {
      id: "rival",
      data: { autonomy: true, hunger: 1, sight: 7, speed: 0.3 },
    });
    setup(w, other, collect("battery", "piece", 1, 1.2, 2));
    assert(step(w).actions.every((a) => a.status === "working"));
    const results = step(w).actions;
    assert.deepEqual(results.map((a) => a.status).sort(), ["completed", "shortage"]);
    assert.equal(stock(w, "near", "battery").amount, 0);
    assert.equal(stock(w, e.id, "battery").amount + stock(w, other.id, "battery").amount, 1);
    for (let i = 0; i < 30; i++) step(w);
    assert.equal(stock(w, e.id, "battery").amount + stock(w, other.id, "battery").amount, 2);
  }
  {
    const { w, e } = setupStations();
    e.port.profile.mission.consumeEvery = 3;
    e.born = w.minute;
    for (let i = 0; i < 4; i++) advanceOne(w);
    assert.equal(stock(w, "pilot", "battery").amount, 0);
    assert.equal(stock(w, "near", "battery").amount, 0);
    assert.equal(peek(w).selected.target.id, "far");
    e.data.autonomy = false;
    const before = structuredClone(e.port);
    assert.equal(step(w).actions.length, 0);
    assert.deepEqual(e.port, before);
    e.data.autonomy = true;
    w.traits.life = false;
    assert.equal(step(w).actions.length, 0);
    assert.deepEqual(e.port, before);
  }
  {
    const { w, e } = setupStations();
    for (const change of [
      (m) => (m.catalog.recipes[0].duration = 0),
      (m) => (m.demand.unit = "fake"),
      (m) => (m.demand.minimum = 1000),
      (m) => (m.catalog.recipes = []),
      (m) => (m.prefer = { id: "near", binding: "?" }),
      (m) => (m.consumeEvery = 0),
      (m) => (m.nutrition = 5),
      (m) => (m.catalog.recipes[0].code = "noop"),
    ]) {
      const copy = structuredClone(w);
      change(one(copy, "pilot").port.profile.mission);
      await assert.rejects(restore(copy));
    }
    for (let i = 0; i < 7; i++) setup(w, make(w, native.puff, 0, i * 0.3), forage());
    assert.throws(() => setup(w, make(w, native.puff, 2, 2), forage()));
    e.port.profile.mission.demand.minimum = 10;
    assert(["depth", "unavailable"].includes(peek(w).reference.status));
  }
  const w = garden();
  assert.deepEqual(example("居民的本地目标"), one(w, "pilot").port.profile.mission.demand);
  console.log(
    "Resident goals: stepwise orchard, real hunger and shared fruit, alternatives, interruption, energy, lunar and arbitrary supplies, fallback, contention and restoration passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
