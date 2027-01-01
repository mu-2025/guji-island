import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "vite";
import { example } from "./protocol-examples.mjs";

const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const get = (name) => server.ssrLoadModule("/src/engine/" + name + ".ts");
  const { native, start, make } = await get("library");
  const { one } = await get("types");
  const { edit } = await get("changes");
  const { capture, forkSnapshot } = await get("snapshots");
  const { advance } = await get("rules");
  const { restoreCopy } = await get("backup");
  const { exportPlayset, portableChoices } = await get("recipes");
  const { parsePlayset } = await get("playset-format");
  const { previewPlayset, choicesFor } = await get("playsets");
  const { relayWorld } = await get("living/relay-world");
  const { orchardWorld } = await get("living/orchard-world");
  const { supply, appliance } = await get("living/equipment");
  const { applyAbility } = await get("living/abilities");
  const { previewRelation } = await get("relations");
  const { context } = await server.ssrLoadModule("/src/bridge/protocol.ts");
  globalThis.fetch = () => assert.fail("No requests while carrying or replaying a playset");
  const cp = structuredClone,
    plain = (w) => JSON.parse(JSON.stringify({ ...w, name: "" }));
  const restore = async (world) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, library: [], book: { world } })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const act = (w, ops, label = "Import") =>
    edit(w, native, { origin: "control", ops, laws: [], species: [], cn: label, en: "" }, label);
  const install = (w, e, profile) => applyAbility(w, e, { kind: "install", profile });
  const all = (w) =>
    exportPlayset(
      w,
      portableChoices(w).map((c) => c.key),
    );
  const step = (w) => {
    const bills = [];
    advance(w, native, [], undefined, undefined, undefined, bills);
    return bills[0];
  };
  const source = relayWorld(false);
  const pack = all(source);
  const sample = parsePlayset(
    readFileSync(new URL("../examples/habitat/relay.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(pack, sample);
  const choice = (w, slot, id) => choicesFor(w, slot).find((item) => item.id === id)?.value;
  const ids = (w, p = pack, targets = ["firefly", "guest", "keeper"]) =>
    p.slots.map((role, i) => choice(w, role, targets[i]));
  const minimal = example("跨岛玩法包");
  const destination = relayWorld(true);
  assert.equal(previewPlayset(destination, native, minimal, ids(destination, minimal)).maxDemand, 1);
  const commit = (w, plan) => {
    const { ops, label } = plan.confirm(w, native);
    const next = cp(w);
    act(next, ops, label);
    return next;
  };
  // Export an exact allow-list. A free-form title, a dialogue turn and a
  // custom script must not reach a portable object.
  const names = cp(source);
  names.name = "test source";
  for (const e of names.entities) e.name = "test name " + e.id;
  for (const p of names.programs) p.name = "test title";
  names.archive = [{ time: 0, request: "test text", answer: "answer", recording: "voice", cn: "" }];
  names.laws = [{ id: "script", title: "test script", code: "test code", on: false }];
  names.history.push({ title: "test history" });
  assert.deepEqual(all(names), sample);
  assert.throws(() => exportPlayset(names, ["script"]));
  assert.throws(() => exportPlayset(names, []));
  assert.throws(() => exportPlayset(names, Array(2).fill(portableChoices(names)[0].key)));
  assert.throws(() => parsePlayset(" ".repeat(16385)));
  assert.throws(() => parsePlayset("["));
  assert.throws(() => parsePlayset("null"));
  for (const change of [
    (p) => (p.version = 2),
    (p) => (p.world = "other"),
    (p) => (p.permissions = []),
    (p) => p.permissions.push("crop"),
    (p) => (p.slots[0] = "device"),
    (p) => p.slots.push("resident"),
    (p) => (p.rules[0].target = 2.4),
    (p) => (p.rules[0].target = 1),
    (p) => (p.rules[1].code = "script"),
    (p) => (p.rules[0].priority = 17),
    (p) => (p.rules[0].subject = 2),
    (p) => (p.rules[0].when = "rain"),
    (p) => (p.rules[1].unless = "always"),
    (p) => (p.rules[0].value = "yes"),
    (p) => (p.rules[1].nightOnly = true),
    (p) => (p.rules[1].remaining = 0),
    (p) => Object.assign(p.rules[1], { remaining: 1, nights: 1 }),
    (p) => (p.rules[1].when = "toString"),
    (p) => (p.rules = Array(9).fill(p.rules[0])),
  ]) {
    const file = cp(pack);
    change(file);
    assert.throws(() => parsePlayset(JSON.stringify(file)));
  }
  {
    const w = relayWorld(true),
      before = cp(w);
    // A same-name rock and an extra genuine lamp with a duplicate display
    // name cannot fill even a single missing binding.
    const other = make(w, native.rock, 0, 0, { name: "萤花" });
    install(w, other, appliance("lit", 2));
    assert.deepEqual(
      choicesFor(w, "lit").map((q) => q.id),
      ["firefly", other.id],
    );
    const snapshot = cp(w);
    for (const bindings of [
      [],
      ["", "", ""],
      ids(w).slice(0, 2),
      [choice(w, "chilled", "keeper"), ...ids(w).slice(1)],
    ])
      assert.throws(() => previewPlayset(w, native, pack, bindings));
    const plan = previewPlayset(w, native, pack, ids(w));
    assert.deepEqual(w, snapshot);
    assert.throws(() => plan.confirm(cp(w), native));
    const e = one(w, "firefly");
    applyAbility(w, e, { kind: "detach", binding: e.port.binding });
    install(w, e, appliance("lit", 2));
    assert.throws(() => plan.confirm(w, native));
    const unpowered = cp(before);
    act(unpowered, [{ op: "remove", id: "sunhat" }]);
    const empty = cp(unpowered);
    assert.throws(() => previewPlayset(unpowered, native, pack, ids(unpowered)), /电源/);
    assert.deepEqual(unpowered, empty);
    const check = previewPlayset(before, native, pack, ids(before));
    step(before);
    assert.throws(() => check.confirm(before, native));
    const noCold = relayWorld(true);
    one(noCold, "keeper").data.visible = false;
    assert.throws(() => previewPlayset(noCold, native, pack, ids(noCold)));
    assert.equal(noCold.programs, undefined);
  }
  {
    const w = relayWorld(true),
      before = cp(w);
    const pin = capture({ world: w, id: "paired" }, "Before");
    const portable = cp(pack),
      links = ids(w),
      plan = previewPlayset(w, native, portable, links);
    assert.equal(plan.maxDemand, 2);
    assert.deepEqual(plan.forecast, ["萤花 · 获得 1 份电", "冰晶 · 未分到电"]);
    assert.match(plan.lines[1], /白天/);
    assert.deepEqual(w, before);
    links[0] = "other";
    portable.rules[0].priority = 1;
    const after = commit(w, plan);
    assert.deepEqual(all(after), pack);
    assert.equal(after.minute, w.minute);
    assert.equal(after.programs.length, 2);
    assert.deepEqual(after.entities, w.entities);
    assert(!JSON.stringify(context(after, native)).includes("guji-playset"));
    assert.throws(() => previewPlayset(after, native, pack, ids(after)), /相同/);
    const manual = cp(w),
      commands = [];
    for (const request of [
      { target: "firefly", subject: "guest", field: "lit", when: "nightOutside", priority: 9 },
      { target: "keeper", field: "chilled", when: "always", unless: "night", priority: 8 },
    ])
      commands.push(
        previewRelation(manual, { op: "add", version: 1, value: true, ...request }).operation,
      );
    act(manual, commands, plan.confirm(w, native).label);
    assert.deepEqual(manual, after);
    const original = cp(source),
      loaded = await restore(after);
    for (let i = 0; i < 100; i++) {
      const bill = step(after);
      assert.deepEqual(bill, step(loaded));
      assert.deepEqual(bill, step(manual));
      const other = step(original);
      assert.deepEqual(
        other.charges.map((c) => c.received),
        bill.charges.map((c) => c.received),
      );
      assert.equal(one(original, "runner").x, one(after, "guest").x);
      assert.equal(one(original, "basket").data.fresh, one(after, "keeper").data.fresh);
      assert.equal(one(after, "sunhat").port.profile.stock[0].amount, Math.max(0, 89 - i));
      if (i === 29) {
        assert.equal(one(after, "keeper").data.fresh, 73);
        assert.equal(one(after, "keeper").fx.chilled, true);
        assert.equal(one(after, "firefly").fx.lit, false);
      }
    }
    assert.deepEqual(plain(loaded), plain(after));
    assert.deepEqual(manual, after);
    assert.deepEqual(forkSnapshot(pin).world, before);
    const variant = cp(pack);
    variant.rules[0].when = "home";
    const changed = commit(w, previewPlayset(w, native, variant, ids(w)));
    for (let i = 0; i < 30; i++) step(changed);
    assert.equal(one(changed, "keeper").data.fresh, 100);
    assert(one(changed, "guest").x < one(after, "guest").x);
    assert.deepEqual(w, before);
    console.log("Two islands, different bindings, preview, undo, power and offline replay agree.");
  }
  {
    const w = relayWorld(false);
    for (const [n, duration] of [
      { kind: "minutes", count: 11 },
      { kind: "nights", count: 2 },
    ].entries()) {
      const p = previewRelation(w, {
        op: "patch",
        version: 1,
        id: w.programs[n].id,
        patch: { duration },
      });
      assert.equal(p.status, "ready");
      act(w, [p.operation]);
    }
    step(w);
    const timed = all(w);
    assert.equal(timed.rules[0].remaining, 10);
    assert.equal(timed.rules[1].nights, 2);
    const target = relayWorld(true);
    target.minute += 1440;
    const result = commit(target, previewPlayset(target, native, timed, ids(target)));
    assert.deepEqual(all(result), timed);
    for (let j = 0; j < 10; j++) step(w);
    assert.equal(portableChoices(w).length, 1);
  }
  {
    const orchard = orchardWorld("Field");
    const p = all(orchard);
    assert.deepEqual(p.permissions, ["crop"]);
    assert.deepEqual(p.slots, ["plant", "supply", "plant", "plant"]);
    assert(!JSON.stringify(p).includes("wellWater"));
    const w = start("Garden", "blank", 65);
    const input = make(w, native.rock, 1, -2, { id: "feed" });
    install(w, input, supply("dew", "drop", 3, 0, "always"));
    for (const x of [-3, 0, 3]) make(w, native.petals, x, 1, { data: { growth: 1, fruit: 0 } });
    const list = choicesFor(w, "plant").map((o) => o.value);
    const map = [list[0], choice(w, "supply", "feed"), list[1], list[2]];
    const before = cp(w);
    assert.throws(() => previewPlayset(w, native, p, [...map.slice(0, 3), list[0]]));
    const bad = cp(p);
    bad.rules[2].cost = 0;
    assert.throws(() => previewPlayset(w, native, bad, map));
    assert.deepEqual(w, before);
    const plan = previewPlayset(w, native, p, map);
    assert.deepEqual(w, before);
    const changed = commit(w, plan);
    assert.equal(one(changed, "feed").port.profile.stock[0].amount, 3);
    assert.deepEqual(all(changed), p);
    for (let i = 0; i < 240; i++) step(changed);
    assert.equal(one(changed, "feed").port.profile.stock[0].amount, 0);
    assert.equal(changed.entities.filter((e) => e.data.fruit === 2).length, 3);
    assert.deepEqual(plain(await restore(changed)), plain(changed));
    console.log("Portable crop, shared substituted input, capacity and rejection paths passed.");
  }
} finally {
  globalThis.fetch = original;
  await server.close();
}
