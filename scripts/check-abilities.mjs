import assert from "node:assert/strict";
import { createServer } from "vite";
import { example } from "./protocol-examples.mjs";

const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, watch: null, ws: false, hmr: false },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const load = (p) => server.ssrLoadModule("/src/engine/" + p + ".ts");
  const { start, native, make } = await load("library");
  const { one } = await load("types");
  const { edit } = await load("changes");
  const { advance } = await load("rules");
  const { restoreCopy } = await load("backup");
  const { allocatePower } = await load("living/electricity");
  const { validateAbility, inheritAbility } = await load("living/abilities");
  const { appliance, generator, supply } = await load("living/equipment");
  const { inspectPorts, identity, nominate, usePort } = await load("living/ports");
  const { terrain, island } = await load("living/perception");
  const { endpoints } = await load("relations");
  globalThis.fetch = () => assert.fail("no service required");
  const backup = async (world) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, book: { world }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const act = (world, ops, overrides = {}) =>
    edit(
      world,
      native,
      { origin: "control", cn: "连接", en: "Attach", laws: [], species: [], ops, ...overrides },
      "连接",
    );
  const attach = (id, profile) => ({ op: "ability", id, ability: { kind: "install", profile } });
  const tick = (w) => {
    const bills = [];
    advance(w, native, [], undefined, undefined, undefined, bills);
    return bills[0];
  };
  const inventory = (w, id) => one(w, id).port.profile.stock[0].amount;
  const bare = () => {
    const w = start("Local", "blank", 620);
    w.traits.life = false;
    return w;
  };
  const build = () => {
    const w = bare();
    act(w, [
      { op: "create", kind: "petals", id: "bloom", x: 1, z: 0 },
      { op: "create", kind: "sprite", id: "swarm", x: -1, z: 0 },
      { op: "create", kind: "gem", id: "lamp", x: 0, z: 1 },
      {
        op: "create",
        kind: "rock",
        id: "box",
        x: 0,
        z: -1,
        data: { food: "fruit", servings: 1, decay: 2, fresh: 100 },
      },
    ]);
    act(w, [
      attach("bloom", generator("day", 2, 0)),
      attach("swarm", generator("night", 3, 0)),
      attach("box", appliance("chilled", 4)),
      attach("lamp", appliance("lit", 2)),
    ]);
    return w;
  };
  const spec = example("造物能力与库存");
  for (const field of ["lit", "chilled"]) {
    const w = bare();
    w.minute = 1140;
    const device = make(w, native.rock, 1, 1, {
      id: "device",
      data: { food: "fruit", servings: 1, decay: 1, fresh: 100 },
    });
    act(w, [
      {
        op: "relate",
        id: "run",
        control: {
          mode: "while",
          when: [{ read: "sky.night", op: "eq", value: true }],
          value: true,
          to: "device." + field,
        },
      },
    ]);
    tick(w);
    assert.equal(device.fx[field], true);
    act(w, [attach("device", appliance(field, 3))]);
    assert.equal(allocatePower(w, w.circuit).charges[0].reason, "outage");
    assert.equal(device.fx[field], false, "First metered connection must start unpowered: " + field);
    act(w, [{ op: "create", kind: "gem", id: "bank" }, attach("bank", generator("always", 3, 0))]);
    assert.equal(device.fx[field], false);
    tick(w);
    assert.equal(device.fx[field], true);
    act(w, [{ op: "change", id: "device", data: { color: "#ffaa00" } }]);
    assert.equal(device.fx[field], true);
    assert.equal(inventory(w, "bank"), 2);
  }
  assert.deepEqual(spec, attach("bloom", generator("day", 2, 0)));
  validateAbility(spec.ability.profile);
  {
    const w = build();
    const before = structuredClone(w);
    const peek = allocatePower(w, w.circuit);
    assert.deepEqual(
      peek.sources.map((s) => s.status),
      ["measured", "closed"],
    );
    assert.deepEqual(before, w);
    assert.equal(tick(w).supply, 1);
    assert.equal(one(w, "lamp").fx.lit, false);
    assert.equal(one(w, "box").fx.chilled, true);
    assert.equal(one(w, "box").data.fresh, 100);
    assert.equal(inventory(w, "bloom"), 1);
    assert.equal(inventory(w, "swarm"), 3);
    const copy = await backup(w);
    assert.deepEqual(tick(copy), tick(w));
    assert.equal(inventory(w, "bloom"), 0);
    // Overlays, arbitrary flat fields, a new name and a matching label do not mint inventory.
    act(w, [
      {
        op: "change",
        id: "bloom",
        name: "Firefly",
        data: { power: 1, stock_light: 99, provides: "supply", color: "#aabbcc" },
      },
    ]);
    assert.equal(tick(w).sources[0].status, "empty");
    assert.equal(one(w, "box").data.fresh, 98);
    w.minute = 1140;
    act(w, [
      {
        op: "relate",
        id: "nightLight",
        control: {
          mode: "while",
          when: [{ read: "sky.night", op: "eq", value: true }],
          value: true,
          priority: 9,
          to: "lamp.lit",
        },
      },
    ]);
    assert.equal(tick(w).charges.find((r) => r.port === "lamp.lit").received, 1);
    assert.equal(inventory(w, "swarm"), 2);
    assert.equal(one(w, "box").data.fresh, 96);
    act(w, [
      { op: "remove", id: "swarm" },
      { op: "create", kind: "petals", id: "swarm", data: { power: 1, provides: "supply" } },
    ]);
    assert.equal(tick(w).supply, 0);
    act(w, [attach("swarm", generator("night", 1, 0))]);
    assert.equal(tick(w).charges.find((r) => r.port === "lamp.lit").received, 1);
    assert.equal(inventory(w, "swarm"), 0);
    const live = one(w, "swarm").port.binding;
    act(w, [{ op: "ability", id: "swarm", ability: { kind: "detach", binding: live } }]);
    act(w, [attach("swarm", generator("night", 1, 0))]);
    assert.throws(() =>
      act(w, [
        {
          op: "ability",
          id: "swarm",
          ability: { kind: "supply", binding: live, key: "light", amount: 90 },
        },
      ]),
    );
    assert.equal(inventory(w, "swarm"), 1);
    await backup(w);
  }
  {
    const w = build();
    for (const s of w.circuit.loads) s.connected = false;
    assert.equal(tick(w).remaining, 1);
    assert.equal(inventory(w, "bloom"), 2);
    w.circuit.loads[0].connected = true;
    make(w, native.gem, 2, 2, { id: "rotor", data: { power: 1 } });
    w.circuit.sources.push({ id: "rotor", capacity: 1, connected: true });
    assert.equal(tick(w).remaining, 1);
    assert.equal(inventory(w, "bloom"), 2);
    w.circuit.loads[1].connected = true;
    assert.equal(tick(w).remaining, 0);
    assert.equal(inventory(w, "bloom"), 1);
    assert.deepEqual(
      endpoints(w, "lit").map((e) => e.id),
      ["lamp"],
    );
    one(w, "rotor").data.lit = false;
    assert.deepEqual(
      endpoints(w, "lit").map((e) => e.id),
      ["lamp", "rotor"],
    );
  }
  {
    const w = bare();
    const newer = make(w, native.petals, 0.6, 0, { id: "bloom" });
    for (const role of [{ origin: "voice" }, { origin: "typed" }, { proposal: {} }])
      assert.throws(() => act(w, [spec], role));
    assert(!newer.port);
    const p = { ...generator("day", 1, 3), descendants: true };
    act(w, [attach("bloom", p)]);
    p.stock[0].amount = 88;
    const bud = make(w, native.petals, 1, 1, { id: "bud" });
    inheritAbility(w, newer, bud);
    assert.notEqual(newer.port.binding, bud.port.binding);
    assert.equal(inventory(w, "bud"), 0);
    for (let i = 0; i < 4; i++) tick(w);
    assert.equal(inventory(w, "bud"), 1);
    assert.equal(inventory(w, "bloom"), 2);
    w.minute = 1140;
    tick(w);
    assert.equal(inventory(w, "bud"), 1);
    for (const bad of [
      (w) => (one(w, "bud").port.profile.stock[0].amount = -1),
      (w) => (one(w, "bud").port.profile.stock[0].unit = "charge"),
      (w) => (one(w, "bud").port.profile.renew.every = 0),
      (w) => (one(w, "bud").port.profile.code = "ignored"),
      (w) => (one(w, "bud").port.binding = one(w, "bloom").port.binding),
      (w) => (w.circuit.sources[1].capacity = 10),
      (w) => delete w.circuit.sources[0].stockBinding,
      (w) => (one(w, "bud").port.portElapsed = 2),
    ]) {
      const broken = structuredClone(w);
      bad(broken);
      await assert.rejects(backup(broken));
    }
  }
  {
    const w = bare();
    const actor = make(w, native.puff, -0.6, 0, { id: "user", data: { sight: 4 } });
    make(w, native.gem, 0.3, 0, { id: "station" });
    make(w, native.gem, 0, 0.6, {
      id: "pretend",
      data: {
        stock_crystal: 100,
        portBinding: "b99",
        portGroup: "stations",
        unit_crystal: "piece",
        provides: "transfer",
      },
    });
    act(w, [
      attach("user", supply("reserve", "charge", 0, 0, "always")),
      attach("station", supply("crystal", "piece", 1, 0, "always")),
    ]);
    const catalog = {
      version: 1,
      resources: [
        { key: "crystal", unit: "piece", capacity: 100 },
        { key: "reserve", unit: "charge", capacity: 100 },
      ],
      recipes: [
        {
          id: "store",
          capability: "transfer",
          target: { group: "stations" },
          when: "always",
          duration: 2,
          range: 1,
          spend: [{ owner: "provider", key: "crystal", unit: "piece", amount: 1 }],
          give: [{ owner: "actor", key: "reserve", unit: "charge", amount: 2 }],
        },
      ],
    };
    const inspect = () => inspectPorts(w, actor, catalog, terrain(w, native, island));
    const { view } = inspect();
    assert.equal(view.actions.length, 1);
    const action = view.actions[0].id,
      selected = nominate(view, action);
    const use = (world, request) => usePort(world, one(world, "user"), catalog, native, island, request);
    assert.equal(use(w, selected).status, "working");
    tick(w);
    const copy = await backup(w);
    const next = nominate(inspect().view, action);
    const result = use(w, next);
    assert.equal(result.status, "completed");
    assert.deepEqual(use(copy, next), result);
    assert.equal(inventory(w, "station"), 0);
    assert.equal(inventory(w, "user"), 2);
    assert.equal(use(w, next).status, "duplicate");
    catalog.recipes[0].target = identity(one(w, "station"));
    act(w, [{ op: "remove", id: "station" }]);
    assert.equal(inspect().rejected[0].reason, "missing");
  }
  {
    const old = start("Old", "island", 990);
    const resumed = await backup(old);
    for (let i = 0; i < 30; i++) {
      tick(old);
      tick(resumed);
    }
    assert.equal(resumed.circuit, undefined);
    assert.equal(
      resumed.entities.some((e) => e.port),
      false,
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(resumed.entities)),
      JSON.parse(JSON.stringify(old.entities)),
    );
  }
  console.log(
    "Abilities: production profiles, supply, rule activation, phased recovery, inheritance, controls, atomic debit, typed backup and legacy worlds passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
