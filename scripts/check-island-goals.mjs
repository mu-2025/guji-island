import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createServer } from "vite";
const server = await createServer({
  mode: "lite",
  appType: "custom",
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
globalThis.indexedDB = indexedDB;
try {
  const get = (n) => server.ssrLoadModule("/src/engine/" + n + ".ts");
  const { relayWorld } = await get("living/relay-world");
  const { liftWorld } = await get("living/lift-world");
  const { orchardWorld } = await get("living/orchard-world");
  const { one } = await get("types");
  const { native } = await get("library");
  const { advance, editSnapshot } = await get("rules");
  const { previewRelation } = await get("relations");
  const { relationPhrase } = await get("phrases");
  const {
    initialGoal,
    goalOptions,
    choice,
    defineGoal,
    afterGoalEdit,
    afterGoalMinute,
    goalMet,
    goalRows,
    observesLift,
    tracking,
    readValue,
    retryGoal,
    shortfall,
    validSavedGoal,
  } = await get("island-goals");
  const { forkSnapshot, capture } = await get("snapshots");

  const store = await get("storage");
  await store.open();
  globalThis.fetch = () => assert.fail("network");
  const copy = structuredClone;

  const makeGoal = (w, draft = initialGoal(w)) => defineGoal(w, draft, "start");
  const alone = (w, find, target, minutes = 1) => {
    const found = goalOptions(w).find(find);
    assert(found, "matching goal");
    return makeGoal(w, { minutes, choices: [{ key: found.key, target }] });
  };
  const assess = (goal, w, ops) => {
    const at = w.minute;
    editSnapshot(
      w,
      native,
      { origin: "control", ops, species: [], laws: [], en: "", cn: "Edit" },
      "Edit",
    );
    afterGoalEdit(goal, w, at, ops);
  };
  const step = (world, goal) => {
    advance(world, native, []);
    return afterGoalMinute(goal, world);
  };
  const run = (world, goal) => {
    const expected = copy(world);
    while (tracking(goal)) {
      advance(expected, native, []);
      const stop = step(world, goal);
      assert.equal(stop, world.minute === goal.due);
    }
    assert.deepEqual(world, expected, "observation changed the world");
  };
  {
    const w = relayWorld(false),
      initial = copy(w);
    const goal = makeGoal(w);
    assert.deepEqual(w, initial);
    const start = initialGoal(w);
    const home = start.choices[0],
      fresh = start.choices[1];
    for (const draft of [
      { ...start, minutes: 0 },
      { ...start, minutes: 2881 },
      { ...start, minutes: 1.1 },
      { ...start, minutes: Infinity },
      { ...start, choices: [] },
      { ...start, choices: [home, home] },
      { ...start, choices: goalOptions(w).slice(0, 4).map(choice) },
      { ...start, choices: [{ key: "bad", target: 1 }] },
      { ...start, choices: [{ ...home, target: 0 }] },
      ...[-1, 0, NaN, Infinity, 101, 50.1, "74"].map((target) => ({
        ...start,
        choices: [{ ...fresh, target }],
      })),
    ])
      assert.throws(() => makeGoal(w, draft));
    assert.deepEqual(initial, w);
    assert.equal(goalMet(goal), false);
    assert.deepEqual(
      goalRows(w, goal).map((r) => r.met),
      [false, true],
    );
    run(w, goal);
    assert.equal(w.minute, 1170);
    assert.deepEqual(goal.result, [{ since: 1167 }, 73]);
    assert(!goalMet(goal));
    const record = goalRows(w, goal)[1];
    assert.equal(shortfall(record.item, record.value), "还差 1 个百分点");
    assert(record.event?.parents.length);
    const no = record.event.no;
    const clipped = copy(w);
    clipped.history = clipped.history.filter((t) => t.no !== no);
    clipped.evidence["basket.fresh"] = clipped.serial;
    assert.equal(goalRows(clipped, goal)[1].event, undefined);
    assert.deepEqual(goalRows(w, goal)[1].event, record.event);
    const end = copy(goal);
    for (let i = 0; i < 3; i++) assert(!step(w, goal));
    assert.deepEqual(end, goal);
    const pin = capture({ id: "first", world: initial }, "Start");
    const first = { ...end, origin: pin.key };
    const next = retryGoal(first, pin, "first");
    assert(validSavedGoal(first, "first", first.due, [pin]));
    assert(!validSavedGoal(first, "first", first.due, []));
    for (const broken of [
      { ...first, version: 2 },
      { ...first, result: [0] },
      { ...first, homeSince: [-1, null] },
      { ...first, result: [{ since: first.due + 1 }, 74] },
      { ...first, criteria: first.criteria.map((c) => ({ ...c, unit: "wrong" })) },
    ])
      assert.equal(validSavedGoal(broken, "first", first.due, [pin]), false);
    assert.throws(() => retryGoal(first, pin, "other"));
    assert.throws(() => retryGoal(first, { ...pin, time: 0 }, "first"));
    const branch = forkSnapshot(pin);
    const trial = branch.world;
    assert.deepEqual(trial, initial);
    const plan = previewRelation(trial, relationPhrase("优先冷藏到 19:04，优先级 10"));
    assert.equal(plan.status, "ready");
    assess(next, trial, [plan.operation]);
    run(trial, next);
    assert.deepEqual(next.result, [{ since: 1170 }, 74]);
    assert(goalMet(next));
    assert.deepEqual(next.previous, end.result);
    assert.deepEqual(first.result, end.result);
    assert.deepEqual(pin.world, initial);
  }
  {
    // A visitor has to still be home at the chosen minute.
    const w = relayWorld(false);
    w.traits.life = false;
    const p = one(w, "runner"),
      hut = w.entities.find((e) => e.kind === "cottage");
    const goal = alone(w, (o) => o.kind === "home", 1, 3);
    Object.assign(p, { x: hut.x, z: hut.z });
    step(w, goal);
    assert(goalRows(w, goal)[0].met);
    p.x += 1;
    step(w, goal);
    assert(!goalRows(w, goal)[0].met);
    p.x = hut.x;
    step(w, goal);
    assert.deepEqual(goal.result, [{ since: w.minute }]);
    assert.match(readValue(goal.criteria[0], goal.result[0], goal.start), /19:03/);
    const stay = alone(w, (o) => o.kind === "home", 1);
    p.data.visible = false;
    step(w, stay);
    assert(!goalMet(stay));
    assert.deepEqual(stay.result, ["hidden"]);
  }
  {
    const w = relayWorld(false);
    const h = alone(w, (o) => o.kind === "home", 1);
    const old = one(w, "runner");
    const same = copy(old);
    assert.equal(same.born, w.minute);
    assess(h, w, [{ op: "remove", id: "runner" }]);
    const hut = w.entities.find((e) => e.kind === "cottage");
    w.entities.push({ ...same, x: hut.x, z: hut.z });
    step(w, h);
    assert.equal(h.result[0], "removed");
    assert(!goalMet(h));
  }
  {
    const w = relayWorld(false);
    const g = alone(w, (o) => o.kind === "fresh", 74);
    assess(g, w, [{ op: "change", id: "basket", name: "New" }]);
    assert.match(g.criteria[0].label, /New/);
    one(w, "basket").data.servings = 0;
    step(w, g);
    assert.deepEqual(g.result, ["empty"]);
    assert(!goalMet(g));
    const z = relayWorld(false),
      q = makeGoal(z);
    const newFood = one(z, "basket");
    newFood.data.fresh = 65;
    newFood.fx.fresh = 100;
    assert.equal(goalRows(z, q)[1].value, 65, "a temporary effect is not stored freshness");
    assess(q, z, [{ op: "env", data: { hour: 20 } }]);
    assert.equal(q.stopped, "clock");
    assert(!tracking(q));
    assert.equal(q.result, undefined);
  }
  {
    const w = liftWorld("Lifts");
    const { rigSetup } = await get("living/hoist");
    const { driveCommand } = await get("lift-edit");
    const o = one(w, "ore");
    const g = makeGoal(w);
    assert.deepEqual(
      g.criteria.map((c) => c.kind),
      ["height", "stock"],
    );
    assert.deepEqual(
      g.criteria.map((c) => c.target),
      [2, 5],
    );
    assess(g, w, [driveCommand(o, { ...rigSetup(o), gear: 2 })]);
    run(w, g);
    assert.deepEqual(g.result, [2, 5]);
    assert(goalMet(g));
    assert.equal(goalRows(w, g)[0].event.no, o.hoist.last.event);
    const a = alone(w, (q) => q.kind === "stock" && q.id === "cell", 1);
    const { applyAbility } = await get("living/abilities");
    const provider = one(w, "cell"),
      old = copy(provider.port.profile);
    applyAbility(w, provider, { kind: "detach", binding: provider.port.binding });
    applyAbility(w, provider, { kind: "install", profile: old });
    step(w, a);
    assert.deepEqual(a.result, ["changed"]);
    assert(!goalMet(a));
  }
  {
    const w = orchardWorld("Orchard");
    const goal = makeGoal(w);
    assert.deepEqual(
      goal.criteria.map((c) => c.key),
      ["fruit", "maxHunger"],
    );
    assert.equal(goal.due, 1440 + 480);
    run(w, goal);
    assert.deepEqual(goal.result, [2, 47]);
    assert(goalMet(goal));
  }
  console.log(
    "Island goals: deadlines, stays, identity, shared stock, crop cycles and rule-only retries passed.",
  );

  globalThis.BroadcastChannel = undefined;
  globalThis.window = {
    setTimeout: (f, ms) => {
      const t = setTimeout(f, ms);
      t.unref();
      return t;
    },
    clearTimeout,
  };
  globalThis.document = { hidden: false, addEventListener() {} };
  globalThis.window.addEventListener = () => {};
  globalThis.sessionStorage = { getItem: () => null, removeItem: () => {}, setItem: () => {} };
  const { Game } = await get("game");

  const game = async () => {
    const g = new Game();
    g.status = "ready";
    await g.createRelay(false);
    await g.persist();
    return g;
  };
  {
    const { previewLift } = await get("lift-edit");
    const { rigSetup, motors } = await get("living/hoist");
    const g = await game();
    await g.createGarden("Shared", "charge");
    await g.persist();
    const source = g.book.id,
      goal = g.book.goal;
    assert.equal(g.selected, "ore");
    assert.equal(g.speed, 0);
    assert.equal(g.w.minute, 779);
    assert.equal(goal.due, 806);
    assert.deepEqual(
      goal.criteria.map((c) => [c.kind, c.id, c.target]),
      [
        ["height", "ore", 2],
        ["fruit", undefined, 2],
        ["stock", "guest", 1],
      ],
    );
    assert(validSavedGoal(goal, source, g.w.minute, g.snapshots));
    assert.equal(g.snapshots.find((s) => s.key === goal.origin).label, "世界诞生");
    const origin = copy(g.w);
    const ore = one(g.w, "ore");
    assert(observesLift(goal, ore));
    const replacement = copy(ore);
    replacement.hoist.binding = "h999";
    assert(!observesLift(goal, replacement));
    g.play(20);
    await g.step(32);
    await g.persist();
    assert.deepEqual(goal.result, [0.14, 2, 0]);
    assert.equal(g.speed, 0);
    const end = copy(g.book);
    await g.retryIslandGoal(goal);
    assert.deepEqual({ ...g.w, name: origin.name }, origin);
    assert.deepEqual(g.book.goal.previous, goal.result);
    const branch = g.book.id,
      item = one(g.w, "ore");
    const preview = previewLift(
      g.w,
      native,
      item,
      {
        ...rigSetup(item),
        source: motors(g.w).find((m) => m.kind === "wheel"),
        gear: 2,
      },
      () => g.book.goal,
    );
    const before = copy(g.book);
    let step = preview.later.next();
    while (!step.done) step = preview.later.next();
    assert(step.value.goals.every((row) => row.afterMet));
    assert.deepEqual(g.book, before);
    g.apply(preview.label, [preview.confirm(g.w)]);
    g.play(20);
    await g.step(8);
    g.pause();
    await g.persist();
    const resumed = new Game();
    resumed.status = "ready";
    await resumed.switchWorld(branch);
    assert.deepEqual(resumed.book.goal, g.book.goal);
    resumed.play(20);
    await resumed.step(32);
    assert.equal(resumed.w.minute, 806);
    assert.equal(resumed.speed, 0);
    assert.deepEqual(resumed.book.goal.result, [2, 2, 1]);
    assert(goalMet(resumed.book.goal));
    assert.deepEqual(await store.getWorld(source), end);
    await resumed.createGarden("Legacy", "lift");
    assert.equal(resumed.book.goal, undefined);
  }
  {
    const g = await game();
    const original = g.book.id;
    const startWorld = copy(g.w);
    const draft = initialGoal(g.w);
    assert(!g.book.goal);
    assert.throws(() => g.setIslandGoal(draft, copy(g.w)));
    g.play(5);
    assert.throws(() => g.setIslandGoal(draft, g.w));
    g.pause();
    g.setIslandGoal(draft, g.w);
    const run = g.book.goal;
    assert.throws(() => g.setIslandGoal(draft, g.w));
    assert.deepEqual(g.w, startWorld);
    await g.persist();
    const snapshot = () => g.snapshots.find((s) => s.key === g.book.goal.origin);
    assert.deepEqual(snapshot().world, startWorld);
    const wrongId = copy(run);
    await assert.rejects(g.retryIslandGoal(wrongId));
    assert.equal(g.book.id, original);
    g.watchIslandGoal(run);
    await g.step(11);
    g.pause();
    await g.persist();
    assert.equal(g.w.minute, 1151);
    const session = new Game();
    session.status = "ready";
    await session.switchWorld(original);
    assert.deepEqual(session.book.goal, g.book.goal);
    assert.equal(session.w.minute, 1151);
    assert.equal(session.speed, 0);
    session.play(20);
    await session.step(32);
    assert.equal(session.w.minute, 1170);
    assert.equal(session.speed, 0);
    assert.equal(session.stepTo, 0);
    assert.deepEqual(session.book.goal.result, [{ since: 1167 }, 73]);
    await session.persist();
    const completed = copy(session.book);
    const pending = session.retryIslandGoal(session.book.goal);
    await assert.rejects(session.retryIslandGoal(session.book.goal));
    await pending;
    assert.notEqual(session.book.id, original);
    const second = session.book.id;
    assert.equal(session.w.minute, 1140);
    assert.equal(session.speed, 0);
    assert.deepEqual({ ...session.w, name: startWorld.name }, startWorld);
    assert.deepEqual(session.book.goal.previous, completed.goal.result);
    assert.deepEqual(await store.getWorld(original), completed);
    const plan = previewRelation(session.w, relationPhrase("优先冷藏到 19:04，优先级 10"));
    session.apply("法则 · " + plan.name, [plan.operation]);
    session.play(20);
    await session.step(5);
    session.pause();
    assert.notDeepEqual(session.w.programs, startWorld.programs);
    session.undo();
    assert.equal(session.w.minute, 1140);
    assert.equal(session.book.goal.stopped, undefined);
    session.redo();
    assert.equal(session.w.minute, 1145);
    assert.equal(session.book.goal.stopped, undefined);
    session.play(20);
    await session.step(40);
    assert.deepEqual(session.book.goal.result, [{ since: 1170 }, 74]);
    assert(goalMet(session.book.goal));
    assert.equal(session.w.minute, 1170);
    assert.equal(session.speed, 0);
    const record = copy(session.book.goal);
    session.play();
    await session.step(3);
    session.pause();
    assert.deepEqual(session.book.goal, record, "observations are not recomputed after the deadline");
    await session.switchWorld(original);
    assert.deepEqual(session.book.goal, completed.goal);
    await session.switchWorld(second);
    assert.deepEqual(session.book.goal, record);
    const previousWorld = copy(session.w);
    session.clearIslandGoal(session.book.goal);
    await session.persist();
    assert.deepEqual(previousWorld, session.w);
    assert.equal((await store.getWorld(second)).goal, undefined);
    session.undo();
    assert(!session.book.goal, "removing the goal cannot be undone through a world edit");
  }
  {
    const g = await game();
    const start = copy(g.w);
    g.setIslandGoal(initialGoal(g.w), g.w);
    const run = g.book.goal;
    for (let i = 0; i < 44; i++)
      g.apply("Paint", [{ op: "change", id: "guide", data: { color: i % 2 ? "#efa534" : "#287fc0" } }]);
    await g.persist();
    const pins = await store.getSnapshots(g.book.id);
    assert(pins.length <= 37);
    assert.deepEqual(pins.find((p) => p.key === run.origin).world, start);
    g.apply("Jump", [{ op: "env", data: { hour: 20 } }]);
    assert.equal(run.stopped, "clock");
    assert(!run.result);
    await g.retryIslandGoal(run);
    assert.equal(g.w.minute, 1140);
    assert(!g.book.goal.previous);
    const first = g.book.id;
    await g.persist();
    const racing = g.retryIslandGoal(g.book.goal);
    g.apply("Rename", [{ op: "change", id: "basket", name: "New" }]);
    await assert.rejects(racing);
    assert.equal(g.book.id, first);
    const restore = g.persist.bind(g);
    g.persist = async () => {
      g.unsaved = true;
    };
    await assert.rejects(g.retryIslandGoal(g.book.goal));
    assert.equal(g.book.id, first);
    g.persist = restore;
    await g.persist();
    assert(!g.unsaved);
  }
  {
    const g = await game();
    g.apply("First", [{ op: "change", id: "basket", name: "Box" }]);
    g.setIslandGoal(initialGoal(g.w), g.w);
    g.undo();
    assert.equal(g.book.goal.stopped, "restore");
    assert(!goalMet(g.book.goal));
    g.redo();
    assert(tracking(g.book.goal));
    const correct = copy(g.book.goal);
    g.tomorrow();
    await g.step(32);
    assert.equal(g.w.minute, correct.due);
    assert.equal(g.stepTo, 0);
    assert.equal(g.speed, 0);
    await g.persist();
    await g.createGarden("", "orchard");
    const goal = initialGoal(g.w);
    g.setIslandGoal(goal, g.w);
    g.watchIslandGoal(g.book.goal);
    assert.equal(g.stepTo, g.book.goal.due);
    await g.step(1500);
    assert.equal(g.w.minute, 1920);
    assert.equal(g.stepTo, 0);
    assert.equal(g.speed, 0);
    assert.deepEqual(g.book.goal.result, [2, 47]);
    assert(g.w.mornings.some((m) => m.time === g.w.minute));
    await g.persist();
  }
  console.log(
    "Goal lifecycle: reload, exact batch stop, branch, undo, same-minute edits, snapshot retention and failure recovery passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
