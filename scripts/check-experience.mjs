// Only the isolated port experiment emits these outcomes. No personal records.
import assert from "node:assert/strict";
import { createServer } from "vite";
const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const load = (p) => server.ssrLoadModule("/" + p + ".ts");
  const { experiences, forgetExperiences } = await load("src/engine/living/experience");
  const { reconsider, withExperience } = await load("examples/habitat/experience-demo");
  const { station, lunar, charging } = await load("examples/habitat/port-scenes");
  const { enroll, identity, nominate, usePort, inspectPorts } = await load("src/engine/living/ports");
  const { terrain } = await load("src/engine/living/perception");
  const { journeyMinute, inspectJourney } = await load("examples/habitat/journey");
  const { grid, put, act, cell, empty } = await load("examples/habitat/scenes");
  const { one, trace } = await load("src/engine/types");
  const { advance } = await load("src/engine/rules");
  const { native } = await load("src/engine/library");
  const { restoreCopy } = await load("src/engine/backup");
  globalThis.fetch = () => assert.fail("memory cannot require a model");
  const reload = async (world) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, library: [], book: { world } })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const produce = {
    capability: "harvest",
    source: { key: "boxes", unit: "crate", capacity: 10 },
    reserve: { key: "meals", unit: "portion", capacity: 100 },
    phase: "always",
  };
  function sample(def) {
    const { world: w, actor, catalog, demand } = station(def);
    catalog.recipes[0].duration = 1;
    demand.minimum = 61;
    one(w, "far").data["stock_" + def.source.key] = 3;
    const partner = put(w, "rabbit", cell(3, 4), "partner", { speed: 0.5, sight: 10 });
    enroll(w, partner, "residents", catalog.resources, { [def.reserve.key]: 1 });
    const requests = [actor, partner].map((e) => ({ actor: identity(e), demand }));
    return { w, actor, partner, catalog, requests };
  }
  for (const def of [produce, charging, lunar]) {
    const { w, catalog, requests } = sample(def);
    const [miss, success] = requests.map((r) => r.actor);
    const decide = (world, remember = true) =>
      requests.map(
        (r) =>
          inspectJourney(world, catalog, r, remember ? withExperience(world) : undefined).selected
            ?.target.id,
      );
    assert.deepEqual(decide(w), ["near", "near"]);
    assert.deepEqual(experiences(w, miss), []);
    const shared = journeyMinute(w, catalog, requests).results;
    assert.deepEqual(
      shared.map((r) => r.receipt.status),
      ["completed", "shortage"],
    );
    assert.deepEqual(shared[1].receipt.shortageOwners, ["near"]);
    const won = experiences(w, success),
      lost = experiences(w, miss);
    assert.equal(won.length, 1);
    assert.equal(lost.length, 1);
    assert.equal(lost[0].event, shared[1].receipt.event);
    assert.equal(won[0].outcome, "completed");
    assert.equal(lost[0].outcome, "shortage");
    assert.equal(lost[0].source, "settlement");
    assert.equal(lost[0].minute, w.minute - 1);
    assert.equal(lost[0].expires, w.minute + 12);
    assert.deepEqual(decide(w), ["far", "far"]);
    const supply = "stock_" + def.source.key;
    act(w, { op: "change", id: "near", data: { [supply]: 1 } });
    assert.deepEqual(decide(w, false), ["near", "near"]);
    const saved = structuredClone(w);
    assert.deepEqual(decide(w), ["far", "near"]);
    const info = inspectJourney(w, catalog, requests[0]);
    const change = reconsider(info.view, requests[0].demand, info.selected.id, lost);
    assert.equal(change.event, lost[0].event);
    assert.equal(change.proposal.action.split("/")[1], "far");
    assert(!reconsider(info.view, requests[0].demand, info.selected.id, won));
    for (let i = 0; i < 30; i++) assert.deepEqual(decide(w), ["far", "near"]);
    assert.deepEqual(w, saved, "preview changed memory");
    lost[0].target.id = "untrusted";
    shared[1].receipt.target.id = "mutated";
    assert.deepEqual(decide(w), ["far", "near"]);
    const unconnected = await reload(w);
    assert.deepEqual(decide(unconnected), ["far", "near"]);
    const proceed = (world, n) =>
      Array.from({ length: n }, () => journeyMinute(world, catalog, requests, withExperience(world)));
    const other = structuredClone(w);
    const replayed = proceed(other, 10);
    assert.deepEqual([...proceed(unconnected, 3), ...proceed(unconnected, 7)], replayed);
    assert(requests.every((r) => one(other, r.actor.id).data["stock_" + def.reserve.key] >= 61));
    assert.deepEqual(
      replayed[0].results.map((r) => r.receipt.target?.id),
      ["far", "near"],
    );
    const without = structuredClone(w);
    one(without, "far").data.visible = false;
    one(without, "near").data[supply] = 3;
    assert.deepEqual(decide(without), ["near", "near"], "a single available route is not blacklisted");
    assert.deepEqual(
      experiences(w, miss).map((v) => v.target.id),
      ["near"],
    );
    const elapsed = structuredClone(w);
    for (let i = 0; i < 11; i++) advance(elapsed, native, [], undefined, grid);
    assert.equal(experiences(elapsed, miss).length, 1);
    advance(elapsed, native, [], undefined, grid);
    assert.deepEqual(experiences(elapsed, miss), []);
    assert.deepEqual(decide(elapsed), ["near", "near"]);
    const reset = structuredClone(w);
    const retained = structuredClone(reset.history);
    forgetExperiences(reset, miss);
    assert.deepEqual(reset.history.slice(0, retained.length), retained);
    assert.deepEqual(experiences(reset, miss), []);
    assert.deepEqual(experiences(reset, success), won);
    assert.deepEqual(decide(reset), ["near", "near"]);
    assert.deepEqual(experiences(await reload(reset), miss), []);
    const removed = structuredClone(w);
    act(removed, { op: "remove", id: "near" });
    const fresh = put(removed, "lamp", cell(2, 4), "near", { provides: def.capability });
    enroll(removed, fresh, "stations", catalog.resources, { [def.source.key]: 1 });
    assert.deepEqual(experiences(removed, miss), []);
    assert.deepEqual(decide(removed), ["near", "near"]);
    const otherActor = structuredClone(w);
    act(otherActor, { op: "remove", id: miss.id });
    const newActor = put(otherActor, "bear", cell(1, 4), miss.id, { sight: 10 });
    const rebound = enroll(otherActor, newActor, "residents", catalog.resources, {
      [def.reserve.key]: 1,
    });
    assert.deepEqual(experiences(otherActor, rebound), []);
    assert.throws(() => forgetExperiences(otherActor, miss));
    const unrelated = structuredClone(w);
    trace(unrelated, {
      source: "system",
      basis: "observed",
      title: "库存不足",
      why: "same minute",
      en: "missing",
      actors: [miss.id, "near"],
      parents: [],
    });
    assert.deepEqual(experiences(unrelated, miss), experiences(w, miss));
    const duplicate = structuredClone(w);
    duplicate.history.push(structuredClone(duplicate.history.find((t) => t.no === change.event)));
    assert.deepEqual(experiences(duplicate, miss), []);
    const stale = structuredClone(w);
    stale.history = stale.history.filter((t) => t.no !== change.event);
    assert.equal(experiences(stale, miss).length, 0);
    for (const mutate of [
      (p) => (p.expires += 1),
      (p) => (p.version = 2),
      (p) => (p.action = "script"),
      (p) => (p.outcome = "moving"),
      (p) => (p.target.id = "far"),
      (p) => (p.actor.id = "unknown"),
      (p) => (p.injected = true),
    ]) {
      const broken = structuredClone(w);
      mutate(broken.history.find((t) => t.no === change.event).portEvent);
      assert.deepEqual(experiences(broken, miss), []);
      await assert.rejects(reload(broken));
    }
    console.log(def.capability, "different receipts, visible alternative, reset and replay passed");
  }
  {
    // Actor B is also A's supplier. B can run out of its own input between
    // observation and settlement. That is not evidence against the other shop.
    const w = empty(63);
    w.traits.life = false;
    const a = put(w, "bear", cell(2, 3), "first", { sight: 5 });
    const b = put(w, "rabbit", cell(3, 3), "second", { sight: 5, provides: "share" });
    const market = put(w, "ball", cell(4, 3), "market", { provides: "cook" });
    const resources = ["grain", "meal"].map((key) => ({ key, unit: "portion", capacity: 2 }));
    const first = enroll(w, a, "guests", resources, { meal: 0 });
    const second = enroll(w, b, "guests", resources, { meal: 0, grain: 1 });
    const shop = enroll(w, market, "shops", resources, {});
    const trade = (name, target, owner) => ({
      id: name,
      capability: name,
      target,
      range: 0.5,
      duration: 1,
      when: "always",
      spend: [{ owner, key: "grain", amount: 1, unit: "portion" }],
      give: [{ owner: "actor", key: "meal", amount: 1, unit: "portion" }],
    });
    const schema = {
      version: 1,
      resources,
      recipes: [trade("share", second, "provider"), trade("cook", shop, "actor")],
    };
    const requests = [first, second].map((actor) => ({
      actor,
      demand: { key: "meal", unit: "portion", minimum: 1 },
    }));
    const { results } = journeyMinute(w, schema, requests);
    assert.equal(results[0].receipt.status, "completed");
    assert.deepEqual(results[1].receipt.shortageOwners, ["second"]);
    assert.equal(results[1].receipt.target.id, "market");
    assert.deepEqual(experiences(w, second), []);
    assert.equal(experiences(w, first)[0].outcome, "completed");
  }
  {
    const { w, actor, catalog, requests } = sample(charging);
    one(w, "near").data.stock_cells = 10;
    one(w, "far").data.stock_cells = 0;
    catalog.recipes[0].give[0].amount = 1;
    const ref = identity(actor);
    // A plan beyond the depth bound must not turn into a remembered failure.
    const none = journeyMinute(w, catalog, [requests[0]]);
    assert.equal(none.results[0].receipt.status, "depth");
    assert.deepEqual(experiences(w, ref), []);
    for (let i = 0; i < 10; i++) {
      const oneStep = { ...requests[0], demand: { ...requests[0].demand, minimum: 2 + i } };
      const step = journeyMinute(w, catalog, [oneStep]);
      assert.equal(step.results[0].receipt.status, "completed");
    }
    const recent = experiences(w, ref);
    assert.equal(recent.length, 8);
    assert.equal(recent[0].minute, w.minute - 1);
    assert.equal(recent.at(-1).minute, w.minute - 8);
    assert.equal(one(w, "near").data.stock_cells, 0);
    const view = inspectPorts(w, actor, catalog, terrain(w, native, grid)).view;
    const forged = { ...nominate(view, view.actions[0].id), portEvent: recent[0] };
    assert.equal(usePort(w, actor, catalog, native, grid, forged).status, "stale");
    assert.deepEqual(experiences(w, ref), recent);
  }
} finally {
  globalThis.fetch = original;
  await server.close();
}
