import { createServer } from "vite";
import assert from "node:assert/strict";
const server = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
try {
  const use = (p) => server.ssrLoadModule("/" + p + ".ts");
  const { cell, put, inspect, empty, meadow, where, tick } = await use("examples/habitat/scenes");
  const { one, distance } = await use("src/engine/types");
  const { native, start } = await use("src/engine/library");
  const { applyOp, edit, inspectWork } = await use("src/engine/changes");
  const { advance } = await use("src/engine/rules");
  const totals = {};
  const checks = [];
  function check(group, name, fn) {
    try {
      fn();
    } catch (err) {
      console.error(name);
      throw err;
    }
    checks.push({ group, name, passed: true });
    totals[group] = (totals[group] || 0) + 1;
  }
  const run = (w, n) => {
    for (let i = 0; i < n; i++) tick(w);
  };
  const test = (name, fn) => check("brain", name, fn);
  test("species", () => {
    const w = meadow();
    const goals = ["cub", "bunny", "nutkin"].map((id) => inspect(w, id).goal?.kind);
    assert.deepEqual(goals, ["fish", "carrot", "nut"]);
    run(w, 20);
    for (const id of ["cub", "bunny", "nutkin"]) assert(one(w, id).data.lastMeal);
  });
  test("demand", () => {
    const w = empty(),
      b = put(w, "bear", 54, "cub", { hunger: 39, thirst: 100 });
    put(w, "water", 56);
    put(w, "fish", 53);
    assert.equal(inspect(w, b.id).intent, "drink");
    run(w, 2);
    assert.equal(b.data.thirst, 0);
  });
  test("danger", () => {
    const w = empty(),
      b = put(w, "rabbit", 54),
      f = put(w, "fox", 55);
    put(w, "carrot", 56);
    assert.equal(inspect(w, b.id).intent, "flee");
    const d = distance(b, f);
    tick(w);
    assert(distance(b, f) > d);
  });
  test("only one portion", () => {
    const w = empty(),
      b = put(w, "bear", 54),
      a = put(w, "bear", 56);
    put(w, "fish", 55);
    run(w, 3);
    assert.equal([a, b].filter((e) => e.data.lastMeal).length, 1);
  });
  test("memory is local", () => {
    const w = empty(),
      b = put(w, "rabbit", 54),
      a = put(w, "rabbit", 159);
    put(w, "carrot", 55);
    assert.equal(inspect(w, a.id).choices.length, 0);
    assert.equal(inspect(w, b.id).choices.length, 1);
  });
  test("rest", () => {
    const w = empty(),
      a = put(w, "bear", 54, "cub", { hunger: 12, energy: 5 });
    assert.equal(inspect(w, a.id).intent, "rest");
    tick(w);
    assert(a.data.energy > 5);
  });
  test("production", () => {
    const w = start("test", "blank", 43);
    applyOp(w, native, { op: "create", kind: "puff", id: "rabbit", x: 1, z: 1, data: { hunger: 84 } });
    applyOp(w, native, { op: "create", kind: "grove", id: "tree", x: 1, z: 2 });
    const e = one(w, "rabbit");
    for (let i = 0; i < 15; i++) advance(w, native, []);
    assert(e.data.lastMeal);
  });

  const { sky, attr } = await use("src/engine/types");
  const { quick } = await use("src/bridge/fast");
  const { validatePrograms } = await use("src/engine/living/programs");
  const ops = (w, ...ops) =>
    edit(w, native, { ops, species: [], laws: [], origin: "control", en: "test", cn: "测试" }, "test");
  const wind = (mode = "once", minutes = 3) => ({
    op: "task",
    name: "吹风",
    id: "gust",
    control: { to: "sky.wind", value: 1, mode, minutes },
  });
  const link = (id, from, to, value = 1, extra = {}) => ({
    op: "relate",
    id,
    name: id,
    control: { when: [{ read: from, op: "gte", value: 0.5 }], to, value, ...extra },
  });
  const command = (name, fn) => check("commands", name, fn);
  command("one shot", () => {
    const w = empty();
    w.env.wind = 0;
    ops(w, wind());
    const states = [];
    for (let i = 0; i < 6; i++) {
      tick(w);
      states.push(sky(w).wind);
    }
    assert.deepEqual(states, [1, 1, 1, 0, 0, 0]);
    assert.equal(w.laws.length, 0);
    assert.equal(w.programs.length, 0);
  });
  command("persist, stop", () => {
    const w = empty();
    w.env.wind = 0;
    ops(w, wind());
    tick(w);
    ops(w, { op: "persist", id: "gust" });
    run(w, 6);
    assert.equal(sky(w).wind, 1);
    w.env.wind = 0.2;
    ops(w, { op: "cancel", id: "gust" });
    assert.equal(sky(w).wind, 0.2);
  });
  command("repeated", () => {
    const w = empty();
    ops(w, {
      op: "task",
      id: "repeat",
      control: { mode: "every", effect: "add", to: "guji.joy", value: 2, interval: 3, limit: 3 },
    });
    w.traits.life = false;
    const before = one(w, "guji").data.joy;
    run(w, 15);
    assert.equal(one(w, "guji").data.joy, before + 6);
    assert.equal(w.programs.length, 0);
  });
  command("resume", () => {
    const w = empty();
    w.env.wind = 0;
    ops(w, wind());
    tick(w);
    const copy = JSON.parse(JSON.stringify(w));
    validatePrograms(copy);
    for (let i = 0; i < 4; i++) {
      tick(w);
      tick(copy);
      assert.equal(sky(w).wind, sky(copy).wind);
    }
  });
  command("typed", () => {
    const w = empty();
    assert.equal(quick(w, native, "Make it windy forever.").ops[0].control.mode, "hold");
    assert.equal(quick(w, native, "Make it windy for 8 minutes.").ops[0].control.minutes, 8);
  });
  command("cancel when removed", () => {
    const w = empty();
    put(w, "lamp", 55, "lamp");
    ops(w, { op: "task", control: { to: "lamp.glow", value: 3, mode: "hold" } });
    tick(w);
    ops(w, { op: "remove", id: "lamp" });
    assert.equal(w.programs.length, 0);
  });

  const { parse } = await use("src/bridge/protocol");
  const { program } = await use("src/bridge/factory");
  const { openScene } = await use("src/bridge/art-vm");
  const { Shape } = await use("src/bridge/shape");
  const { blueprint } = await use("src/engine/living/blueprint");
  const { newQuickJSWASMModuleFromVariant } = await import("quickjs-emscripten-core");
  const variant = (await import("@jitl/quickjs-wasmfile-release-sync")).default;
  const vm = await newQuickJSWASMModuleFromVariant(variant);
  for (const template of ["animal", "windmill", "food", "lamp", "custom"]) {
    check("blueprint", template, () => {
      const spec =
        template === "custom"
          ? {
              kind: "unusual",
              parts: [
                {
                  id: "head",
                  form: "custom",
                  at: [0, 0.3, 0],
                  script:
                    "root.add(new THREE.Mesh(new THREE.BoxGeometry(.25,.25,.25),new THREE.MeshStandardMaterial()))",
                },
              ],
            }
          : { kind: "unusual", template };
      const work = parse(
        '@@reply {"en":"Hello","cn":"好"}\n@@blueprint ' +
          JSON.stringify(spec) +
          '\n@@world\n[{"op":"create","kind":"unusual","id":"newOne"}]',
      );
      const w = empty(),
        lib = inspectWork(work, native);
      edit(w, lib, work, "test");
      const e = one(w, "newOne");
      const scene = openScene(vm, program(lib.unusual, e)),
        shape = new Shape();
      try {
        shape.unpack(scene.render({ t: 0, dt: 0 }, true));
        shape.first = false;
        const matrices = shape.nodes.map((n) => n.matrix.clone());
        shape.unpack(scene.render({ t: 1, dt: { d: { ...e.data, moving: 1 } } }));
        assert(shape.nodes.length > 0);
        const changed = matrices.filter((m, i) => !m.equals(shape.nodes[i].matrix));
        if (template === "windmill") {
          assert.equal(changed.length, 9);
          assert.equal(shape.nodes.length, 13);
        }
        if (template === "animal") {
          assert(e.data.autonomy);
          assert(changed.length >= 8, "articulated limbs and head should move");
        }
      } finally {
        scene.close();
        shape.dispose();
      }
    });
  }
  check("blueprint", "limits", () => {
    assert.throws(() => blueprint({ kind: "test", template: "windmill", blades: 300 }));
    assert.throws(() => blueprint({ kind: "test", parts: [{ id: "a", form: "group", parent: "a" }] }));
  });
  check("blueprint", "avoid", () => {
    const w = empty(),
      spec = blueprint({ kind: "clock", template: "lamp" }),
      lib = { ...native, clock: spec };
    put(w, "rock", 70);
    assert.throws(
      () => applyOp(w, lib, { op: "create", kind: "clock", x: w.entities[1].x, z: w.entities[1].z }),
      /空地/,
    );
  });

  const cause = (name, fn) => check("causality", name, fn);
  function circuit(w) {
    w.env.wind = 0;
    put(w, "mill", 22, "mill", { rotorSpeed: 0, power: 0 });
    put(w, "lamp", 25, "lamp", { lit: false });
    ops(
      w,
      wind(),
      link("turn", "sky.wind", "mill.rotorSpeed"),
      link("generate", "mill.rotorSpeed", "mill.power"),
      link("light", "mill.power", "lamp.lit", true),
    );
  }
  cause("propagate and trace", () => {
    const w = empty();
    circuit(w);
    const state = [];
    for (let i = 0; i < 7; i++) {
      tick(w);
      state.push(
        [
          sky(w).wind,
          attr(one(w, "mill"), "rotorSpeed"),
          attr(one(w, "mill"), "power"),
          Number(attr(one(w, "lamp"), "lit")),
        ].join(""),
      );
    }
    assert.deepEqual(state, ["1000", "1100", "1110", "0111", "0011", "0001", "0000"]);
    const path = [];
    let event = w.history.find((t) => t.rule === "light");
    while (event) {
      path.push(event.rule || event.title);
      event = w.history.find((t) => t.no === event.parents[0]);
    }
    assert.deepEqual(path, ["light", "generate", "turn", "吹风"]);
  });
  cause("counterfactual", () => {
    const w = empty();
    circuit(w);
    ops(w, { op: "toggle", id: "light", on: false });
    run(w, 4);
    assert.equal(attr(one(w, "mill"), "power"), 1);
    assert.equal(attr(one(w, "lamp"), "lit"), false);
  });
  cause("owner and release", () => {
    const w = empty();
    circuit(w);
    ops(w, { op: "task", id: "manual", control: { mode: "hold", to: "lamp.lit", value: false } });
    run(w, 4);
    assert.equal(attr(one(w, "lamp"), "lit"), false);
    ops(w, { op: "cancel", id: "manual" });
    tick(w);
    assert.equal(attr(one(w, "lamp"), "lit"), true);
    ops(w, { op: "toggle", id: "light", on: false });
    assert.equal(attr(one(w, "lamp"), "lit"), false);
  });
  cause("edge, delay and count", () => {
    const w = empty();
    w.env.wind = 0;
    const lamp = put(w, "lamp", 25, "lamp", { lit: false });
    ops(w, link("once", "sky.wind", "lamp.lit", true, { mode: "enter", delay: 2, minutes: 2 }));
    w.env.wind = 1;
    const result = [];
    for (let i = 0; i < 6; i++) {
      tick(w);
      result.push(attr(lamp, "lit"));
    }
    assert.deepEqual(result, [false, false, true, true, false, false]);
    assert.equal(w.programs[0].count, 1);
  });
  cause("reject untrusted path", () => {
    const w = empty();
    for (const to of [
      "sky.__proto__",
      "guji.x",
      "guji.movable",
      "guji.constructor",
      "guji.unknown",
      "guji.data.y",
    ])
      assert.throws(() => ops(w, { op: "task", control: { to, value: 1 } }));
  });

  const phys = (name, fn) => check("physics", name, fn);
  function impact() {
    const w = empty();
    const ball = put(w, "ball", cell(5, 5), "ball", {
      size: 0.3,
      body: "dynamic",
      vx: 4,
      elasticity: 1,
      friction: 0,
    });
    const wall = put(w, "rock", cell(7, 5), "wall", { elasticity: 1 });
    return { w, ball, wall };
  }
  phys("sweep", () => {
    const { w, ball, wall } = impact();
    tick(w);
    assert(ball.x < wall.x);
    assert(ball.data.vx < 0);
    assert.equal(w.contacts.length, 1);
    tick(w);
    assert.equal(w.contacts.length, 0);
    assert(w.history.some((q) => q.title === "结束接触"));
  });
  phys("event and replay", () => {
    const { w } = impact();
    const lamp = put(w, "lamp", 44, "lamp", { lit: false });
    ops(w, {
      op: "relate",
      id: "hitLamp",
      control: {
        mode: "event",
        when: [{ read: "ball.hit", op: "eq", value: true }],
        to: "lamp.lit",
        value: true,
        minutes: 2,
      },
    });
    tick(w);
    assert(!attr(lamp, "lit"));
    const clone = JSON.parse(JSON.stringify(w));
    tick(w);
    assert(attr(lamp, "lit"));
    run(w, 4);
    run(clone, 5);
    assert.deepEqual(JSON.parse(JSON.stringify(w)), JSON.parse(JSON.stringify(clone)));
  });
  phys("gravity", () => {
    const { w, ball } = impact();
    Object.assign(ball.data, { vx: 0, y: 1, vy: 0, elasticity: 0 });
    tick(w);
    assert(ball.data.altitude < 1.57);
    run(w, 9);
    assert.equal(ball.data.altitude, 0.57);
  });
  phys("position lock", () => {
    const { w, ball } = impact();
    ball.movable = false;
    const x = ball.x;
    run(w, 5);
    assert.equal(ball.x, x);
  });
  phys("momentum", () => {
    const { w, ball, wall } = impact();
    Object.assign(wall.data, { body: "dynamic", friction: 0 });
    tick(w);
    assert.equal(wall.data.vx, 4);
    assert.equal(ball.data.vx, 0);
  });
  const { forageTrial, chainTrial } = await use("examples/habitat/scenes");
  assert.deepEqual(chainTrial(true), ["1000", "1100", "1110", "0111", "0011", "0001", "0000"]);
  assert(chainTrial(false).every((s) => s.endsWith("0")));

  const { compare } = await use("examples/habitat/scenes");
  const cases = compare();
  assert.deepEqual(
    cases.slice(2, 5).map((c) => c.events.find((t) => t.title.includes("进食"))?.step),
    [17, 14, 17],
  );
  assert(cases[3].events.some((t) => t.title.endsWith("鲜鱼")));
  assert(cases[4].events.some((t) => t.title.endsWith("苹果")));
  assert(!cases[4].frames.some((t) => t.chilled));
  assert(cases[5].frames[7].contacts && cases[5].frames[8].lit);
  const { prepare } = await use("src/engine/revisions");
  let placed = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const w = start("Island", "island", seed);
    let lib = native;
    for (const request of ["Add a forager.", "Add a snack.", "Build a windmill."]) {
      const item = quick(w, lib, request);
      prepare(w, lib, item, undefined, request);
      lib = inspectWork(item, lib);
      edit(w, lib, item, request);
    }
    placed++;
  }
  console.log({ placed });
  cause("sum before clamp", () => {
    const w = empty();
    w.traits.life = false;
    one(w, "guji").data.joy = 98;
    ops(
      w,
      ...[15, -15].map((value) => ({ op: "task", control: { to: "guji.joy", value, effect: "add" } })),
    );
    tick(w);
    assert.equal(one(w, "guji").data.joy, 98);
  });
  cause("removed source cannot silently rebind", () => {
    const w = empty();
    circuit(w);
    run(w, 4);
    ops(w, { op: "remove", id: "mill" });
    put(w, "mill", 42, "mill", { power: 1 });
    tick(w);
    assert.equal(attr(one(w, "lamp"), "lit"), false);
  });
  test("blind memory", () => {
    const w = empty(),
      b = put(w, "bear", 42),
      f = put(w, "fish", 41);
    f.data.scent = 0;
    b.mind = inspect(w, b.id).mind;
    b.x = -3.75;
    b.z = 2.25;
    f.x = 3.75;
    f.z = -2.25;
    assert.equal(inspect(w, b.id).goal.via, "记忆");
    assert.equal(where(inspect(w, b.id).goal), 41);
  });
  test("locked", () => {
    const w = meadow();
    const b = one(w, "cub");
    b.movable = false;
    const at = where(b);
    run(w, 20);
    assert.equal(where(b), at);
  });
  const { restoreCopy } = await use("src/engine/backup");
  for (const version of [1, 2]) {
    const world = start("copy", "blank", 77);
    if (version === 2) {
      applyOp(world, native, { op: "create", id: "animal", kind: "puff", data: { hunger: 62 } });
      ops(world, wind());
      advance(world, native, []);
    }
    const bytes = JSON.stringify({ app: "guji-island", version, book: { world }, library: [] });
    const copy = await restoreCopy(new Blob([bytes]), native, new AbortController().signal);
    assert.equal(copy.world.programs?.length, world.programs?.length);
    if (version === 2) {
      assert.deepEqual(copy.world.entities[1].mind, JSON.parse(JSON.stringify(world.entities[1].mind)));
      for (let i = 0; i < 3; i++) {
        advance(world, native, []);
        advance(copy.world, native, []);
      }
      assert.equal(sky(copy.world).wind, sky(world).wind);
      assert.equal(copy.world.entities[1].x, world.entities[1].x);
    }
    checks.push({ group: "backup", name: "restore v" + version, passed: true });
    totals.backup = version;
  }

  cause("feedback circuit fuse", () => {
    const w = empty();
    const lamp = put(w, "lamp", 44, "lamp", { lit: false });
    ops(w, {
      op: "relate",
      id: "blink",
      control: { to: "lamp.lit", value: true, when: [{ read: "lamp.lit", op: "eq", value: false }] },
    });
    run(w, 42);
    assert(!w.programs[0].on);
    assert(!attr(lamp, "lit"));
  });
  test("food consumed once and slot freed", () => {
    const w = empty();
    const b = put(w, "bear", 55);
    const snack = put(w, "apple", 56, "snack", { consumable: true });
    tick(w);
    assert(b.data.lastMeal);
    assert(!one(w, snack.id));
  });
  test("old actors left alone", () => {
    const w = start("demo", "island", 42);
    for (let i = 0; i < 100; i++) advance(w, native, []);
    assert(!w.entities.some((e) => e.mind));
  });
  phys("spring and damping", () => {
    const { w, ball, wall } = impact();
    Object.assign(ball.data, { vx: 0, tether: wall.id, spring: 5 });
    const d = distance(ball, wall);
    tick(w);
    assert(distance(ball, wall) < d);
  });
  const trials = Array.from({ length: 100 }, (_, i) => forageTrial(i + 1));
  assert.equal(
    trials.reduce((n, t) => n + t.collisions, 0),
    0,
  );
  const valid = trials.filter((t) => t.possible),
    times = valid
      .filter((t) => t.ok)
      .map((t) => t.n)
      .sort((a, b) => a - b);
  console.log({
    reachable: valid.length,
    found: times.length,
    impossible: 100 - valid.length,
    falseMeals: trials.filter((t) => !t.possible && t.ok).length,
    median: times[Math.floor(times.length * 0.5)],
    p95: times[Math.ceil(times.length * 0.95) - 1],
  });
  console.log(totals);
  assert(trials.every((t) => t.possible === t.ok));
  if (process.argv.includes("--report")) {
    const { mkdir, writeFile } = await import("node:fs/promises");
    await mkdir("builds/habitat", { recursive: true });
    await writeFile(
      "builds/habitat/results.json",
      JSON.stringify({ totals, checks, placed, maps: trials, cases }, null, 2),
    );
  }
} finally {
  await server.close();
}
