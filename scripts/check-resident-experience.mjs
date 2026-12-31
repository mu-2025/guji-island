import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const load = (p) => server.ssrLoadModule("/src/engine/" + p + ".ts");
  const { sharedMarket } = await load("living/shared-market");
  const { gardenWorld } = await load("living/garden-world");
  const { native, make, start } = await load("library");
  const { one, trace } = await load("types");
  const { advance } = await load("rules");
  const { edit } = await load("changes");
  const { terrain, island } = await load("living/perception");
  const { forecast } = await load("living/decisions");
  const { experiences, forgetExperiences } = await load("living/experience");
  const { applyAbility } = await load("living/abilities");
  const { identity, nominate } = await load("living/ports");
  const { collect } = await load("living/missions");
  const { supply } = await load("living/equipment");
  const { restoreCopy } = await load("backup");
  const { context } = await server.ssrLoadModule("/src/bridge/protocol.ts");
  globalThis.fetch = () => assert.fail("no network");
  const copy = structuredClone;
  const restore = async (world) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, book: { world }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const step = (w, select) => {
    const actions = [];
    advance(w, native, [], undefined, undefined, { actions, nominate: select });
    return actions;
  };
  const act = (w, ops, origin = "control") =>
    edit(w, native, { cn: "控制操作", en: "Control", origin, ops, laws: [], species: [] }, "控制操作");
  const memory = (w, id) => experiences(w, identity(one(w, id)));
  const preview = (w, id, policy) => forecast(w, one(w, id), terrain(w, native, island), policy);
  const route = (w) => ["a", "b"].map((id) => preview(w, id).selected?.target.id);
  const refill = (w) =>
    act(w, [
      {
        op: "ability",
        id: "near",
        ability: {
          kind: "supply",
          binding: one(w, "near").port.binding,
          key: one(w, "near").port.profile.stock[0].key,
          amount: 1,
        },
      },
    ]);
  const reset = (w, id, origin) =>
    act(
      w,
      [{ op: "ability", id, ability: { kind: "forget", binding: one(w, id).port.binding } }],
      origin,
    );
  const amount = (w, id) => one(w, id).port.profile.stock[0].amount;
  const startPair = (key) => {
    if (key === "snack") return sharedMarket("Market");
    const w = start("Stations", "blank", 63);
    w.minute = 1140;
    const add = (e, profile) => applyAbility(w, e, { kind: "install", profile });
    for (const [id, z] of [
      ["a", -0.6],
      ["b", 0.6],
    ])
      add(
        make(w, native.puff, -1.5, z, {
          id,
          data: { speed: 0.3, sight: 6, hunger: 10, autonomy: true, nocturnal: true },
        }),
        collect(key, "piece", 2, 1.2, 1),
      );
    for (const [id, x, n] of [
      ["near", -0.6, 1],
      ["far", 1.8, 6],
    ])
      add(
        make(w, native.gem, x, 0, { id, data: { size: 0.75, solid: false } }),
        supply(key, "piece", n, 0, key === "moonlight" ? "night" : "always"),
      );
    return w;
  };
  function contest(key) {
    const w = startPair(key);
    assert.deepEqual(route(w), ["near", "near"]);
    const [a, b] = step(w);
    assert.equal(a.actor.id, "a");
    assert.equal(a.status, "completed");
    assert.equal(b.status, "shortage");
    assert.deepEqual(b.changes, []);
    assert.equal(amount(w, "near"), 0);
    assert.deepEqual(
      memory(w, "b").map((m) => [m.source, m.minute, m.outcome, m.event, m.effort]),
      [["settlement", w.minute - 1, "shortage", b.event, { minutes: 1, walking: 0 }]],
    );
    assert.deepEqual(
      memory(w, "a").map((m) => m.outcome),
      ["completed"],
    );
    assert.deepEqual(route(w), ["far", "far"]);
    refill(w);
    return w;
  }
  for (const key of ["snack", "battery", "moonlight"]) {
    const w = contest(key);
    const state = copy(w);
    assert.deepEqual(route(w), ["near", "far"], key);
    assert.equal(preview(w, "b").reason.event, memory(w, "b")[0].event);
    assert.deepEqual(state, w);
    assert.deepEqual(route(await restore(w)), route(w));
    const without = copy(w);
    reset(without, "b");
    assert.deepEqual(route(without), ["near", "near"]);
    assert.deepEqual(memory(without, "b"), []);
    assert.deepEqual(memory(without, "a"), memory(w, "a"));
    assert.deepEqual(without.history.slice(0, w.history.length), state.history);
    assert.equal(amount(without, "near"), 1);
    assert.deepEqual(route(await restore(without)), ["near", "near"]);
    assert.throws(() => reset(w, "b", "typed"));
    assert.deepEqual(w, state);
    const plain = step(without);
    assert.equal(plain.find((a) => a.actor.id === "a").status, "shortage");
    const events = [];
    const loaded = await restore(w);
    for (let n = 0; n < 11; n++) {
      const r = step(w);
      assert.deepEqual(
        step(loaded, (view, demand, first, recent) => {
          const output = nominate(view, first);
          assert(
            recent.every(
              (m) => m.actor.id === view.actor.id && view.actions.some((a) => a.id === m.action),
            ),
          );
          recent.splice(0);
          demand.key = "wrong";
          view.actions.length = 0;
          return output;
        }),
        r,
      );
      events.push(...r);
    }
    assert.equal(events.filter((r) => r.status === "shortage").length, 0);
    assert.equal(amount(w, "near"), 0);
    assert(!events.some((r) => r.actor.id === "b" && r.target?.id === "near"));
    const successes = memory(w, "b").filter((m) => m.outcome === "completed");
    assert.equal(successes.length, 2);
    const successful = successes.at(-1);
    assert.equal(successes[0].effort.walking, 0);
    assert(successful?.effort.walking > 0);
    assert.equal(successful.effort.minutes, successful.effort.walking + 1);
    assert.deepEqual(memory(w, "b"), memory(loaded, "b"));
    assert.deepEqual(
      JSON.parse(JSON.stringify(w.entities)),
      JSON.parse(JSON.stringify(loaded.entities)),
    );
    if (key === "snack") {
      assert(one(w, "a").data.hunger < 52 && one(w, "b").data.hunger < 52);
      assert.equal(amount(w, "far"), 4);
    } else assert.equal(amount(w, "a") + amount(w, "b"), 4);
    const expired = copy(state);
    expired.minute = memory(state, "b")[0].expires - 1;
    assert.equal(preview(expired, "b").selected.target.id, "far");
    expired.minute++;
    assert.deepEqual(memory(expired, "b"), []);
    assert.deepEqual(route(expired), ["near", "near"]);
    console.log(key, "different choices after one refill, bounded memory, reset and restore passed");
  }
  {
    const w = contest("snack"),
      ref = identity(one(w, "b"));
    const expected = memory(w, "b");
    trace(w, {
      source: "nature",
      actors: ["b", "far"],
      basis: "observed",
      parents: [],
      title: "库存不足",
      why: "标题相似",
      en: "An unrelated event.",
    });
    assert.deepEqual(memory(w, "b"), expected);
    one(w, "near").data.visible = false;
    assert.deepEqual(memory(w, "b"), []);
    one(w, "near").data.visible = true;
    one(w, "near").x = 8;
    let checked = false;
    preview(w, "b", (view, demand, first, recent) => {
      assert(!JSON.stringify(view).includes("near"));
      assert.deepEqual(recent, []);
      checked = true;
      return nominate(view, first);
    });
    assert(checked);
    const current = copy(one(w, "near").port.profile);
    act(w, [{ op: "remove", id: "near" }]);
    assert.deepEqual(memory(w, "b"), []);
    const newTarget = make(w, native.mushroom, -0.6, 0, { id: "near" });
    applyAbility(w, newTarget, { kind: "install", profile: current });
    assert.deepEqual(route(w), ["near", "near"]);
    assert.deepEqual(memory(w, "b"), []);
    act(w, [{ op: "remove", id: "b" }]);
    assert.throws(() => forgetExperiences(w, ref));
  }
  {
    const w = contest("snack");
    one(w, "far").data.visible = false;
    assert.deepEqual(route(w), ["near", "near"]);
    assert.equal(step(w).find((r) => r.actor.id === "b").status, "completed");
    assert.deepEqual(
      memory(w, "b").map((m) => m.outcome),
      ["completed", "shortage"],
    );
    one(w, "far").data.visible = true;
    refill(w);
    assert.equal(preview(w, "b").selected.target.id, "near");
    // Re-nominating a previously rejected counter is allowed, reporting a success is not.
    const fresh = contest("snack");
    const allowed = preview(fresh, "b", (v) =>
      nominate(v, v.actions.find((a) => a.target.id === "near").id),
    );
    assert.equal(allowed.selected.target.id, "near");
    assert(!allowed.reason);
    const broken = preview(fresh, "b", (v, d, first) => ({
      ...nominate(v, first),
      outcome: "completed",
    }));
    assert(broken.fallback);
    assert.equal(broken.selected.target.id, "far");
    assert.deepEqual(
      memory(fresh, "b").map((m) => m.outcome),
      ["shortage"],
    );
  }
  {
    // Replaying an archived world without conversation or a full history must
    // not let unrelated high-volume devices evict the actor's last observation.
    const w = contest("snack"),
      original = memory(w, "b");
    const noLog = { ...copy(w), history: [] };
    assert.deepEqual(route(noLog), route(w));
    for (let i = 0; i < 190; i++)
      trace(w, {
        title: "Tick",
        why: "Unrelated",
        en: "Tick",
        source: "nature",
        actors: [],
        parents: [],
      });
    assert.equal(w.history.length, 180);
    assert.deepEqual(memory(w, "b"), original);
    assert.deepEqual(route(await restore(w)), ["near", "far"]);
    const noMemory = copy(w);
    reset(noMemory, "b");
    assert.equal(memory(noMemory, "b").length, 0);
  }
  {
    const w = contest("snack");
    for (const change of [
      (m) => (m.source = "rumor"),
      (m) => (m.event += 100),
      (m) => m.minute++,
      (m) => m.expires++,
      (m) => (m.action = "other/near/b3"),
      (m) => (m.actor.binding = "b1"),
      (m) => (m.target.id = "far"),
      (m) => (m.effort.minutes = 0),
      (m) => (m.effort.walking = -1),
      (m) => (m.effort.walking = 3),
      (m) => (m.outcome = "completed"),
      (m) => (m.extra = "text"),
    ]) {
      const bad = copy(w);
      change(one(bad, "b").port.recollections[0]);
      await assert.rejects(restore(bad));
    }
    const repeated = copy(w);
    const q = one(repeated, "b").port.recollections;
    q.push(copy(q[0]));
    await assert.rejects(restore(repeated));
    const serialized = JSON.stringify(context(w, native, "b", "hello"));
    assert(!/experienceCutoff|recollections|portEvent|walking|shortcut\/near\//.test(serialized));
    const ongoing = copy(w);
    step(ongoing);
    assert.equal(one(ongoing, "b").port.trip.walking, 1);
    const saved = await restore(ongoing);
    for (let i = 0; i < 11; i++) assert.deepEqual(step(saved), step(ongoing));
    assert.deepEqual(memory(saved, "b"), memory(ongoing, "b"));
    const bad = copy(w);
    step(bad);
    one(bad, "b").port.trip.start += 30;
    await assert.rejects(restore(bad));
  }
  {
    const w = gardenWorld("Garden");
    for (let i = 0; i < 33; i++) step(w);
    const paused = await restore(w);
    for (let i = 0; i < 3; i++) assert.deepEqual(step(paused), step(w));
    const final = memory(w, "pilot");
    assert.equal(final.find((x) => x.action.startsWith("wait/")).effort.minutes, 3);
    assert.deepEqual(final, memory(paused, "pilot"));
    assert(!final.some((x) => x.outcome === "shortage"));
  }
  {
    const w = startPair("battery");
    one(w, "a").data.autonomy = false;
    const actor = one(w, "b"),
      near = one(w, "near"),
      far = one(w, "far");
    Object.assign(far, { x: -1.5, z: 1.5 });
    // Equal distance and time. A real successful choice breaks the next
    // tie. A player preference still outranks that default.
    assert.equal(preview(w, "b").selected.target.id, "far");
    const chosen = step(w, (v) => nominate(v, v.actions.find((a) => a.target.id === "near").id));
    assert.equal(chosen[0].status, "completed");
    refill(w);
    assert.equal(preview(w, "b").selected.target.id, "near");
    actor.port.profile.mission.prefer = identity(far);
    assert.equal(preview(w, "b").selected.target.id, "far");
    delete actor.port.profile.mission.prefer;
    reset(w, "b");
    assert.equal(preview(w, "b").selected.target.id, "far");
    assert.equal(near.port.profile.stock[0].amount, 1);
  }
  {
    const w = startPair("battery");
    one(w, "a").data.autonomy = false;
    one(w, "near").port.profile.stock[0].amount = 25;
    for (let i = 0; i < 11; i++) {
      one(w, "b").port.profile.stock[0].amount = 1;
      step(w);
    }
    assert.equal(memory(w, "b").length, 8);
    assert.equal(one(w, "b").port.recollections.length, 8);
    assert.equal(memory(w, "b").at(-1).minute, w.minute - 8);
  }
  {
    const full = await createServer({
      mode: "production",
      server: { middlewareMode: true, watch: null, hmr: false, ws: false },
      appType: "custom",
      optimizeDeps: { noDiscovery: true },
    });
    try {
      const { requestRaw } = await full.ssrLoadModule("/src/bridge/protocol.ts");
      const { ideas } = await full.ssrLoadModule("/src/bridge/english.ts");
      const w = sharedMarket("Preview");
      step(w);
      assert(w.history.at(-1).portEvent);
      w.history.at(-1).en = "Synthetic private episode.";
      const sent = [];
      globalThis.fetch = async (url, request) => {
        sent.push(url);
        assert.doesNotMatch(
          request.body,
          /Synthetic private episode|experienceCutoff|recollections|portEvent|shortcut\/near\//,
        );
        if (url === "/english")
          return Response.json({ ideas: [{ en: "Try again.", cn: "再试一次。" }] });
        assert.equal(url, "/imagine");
        return new Response(JSON.stringify({ done: true, final: "OK" }) + "\n");
      };
      const signal = new AbortController().signal;
      await requestRaw(w, native, "Try again.", "b", undefined, signal, () => {});
      await ideas(w, native, "b", signal);
      assert.deepEqual(sent, ["/imagine", "/english"]);
      console.log("Creation and English requests omit personal settlement episodes.");
    } finally {
      await full.close();
    }
  }
} finally {
  globalThis.fetch = original;
  await server.close();
}
