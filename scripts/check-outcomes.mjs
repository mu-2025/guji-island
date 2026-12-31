// Synthetic provider responses, no network or player data.
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createServer } from "vite";

globalThis.indexedDB = indexedDB;
const fetchBefore = globalThis.fetch;
const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
try {
  const load = (name) => server.ssrLoadModule("/src/" + name + ".ts");
  const { start, make, native } = await load("engine/library");
  const { edit, previewPlace } = await load("engine/changes");
  const { context, parse } = await load("bridge/protocol");
  const { configure } = await load("bridge/browserAI");
  const { CreationQueue } = await load("engine/queue");
  const request = "Walk over to the lamp.";
  const lie = "The rabbit has reached the lamp.";
  const raw = (ops = [], en = lie, cn = "兔子已经到灯旁了。") =>
    "@@reply " + JSON.stringify({ en, cn }) + "\n@@world\n" + JSON.stringify(ops);
  function fixture() {
    const w = start("test", "blank", 75);
    const actor = make(w, native.puff, -2, 1, { id: "bun", name: "Rabbit", data: { speed: 0.2 } });
    const goal = make(w, native.rock, 2, 1, { id: "light", name: "Lamp" });
    return { w, actor, goal };
  }
  await configure("https://example.invalid/v1", "mock", "", false);
  let output = raw();
  globalThis.fetch = async () =>
    Response.json({ choices: [{ finish_reason: "stop", message: { content: output } }] });
  {
    const { w, actor } = fixture();
    const g = {
      w,
      library: native,
      selected: actor.id,
      queue: [],
      recipes: [],
      repair: { resolveMatching() {} },
      retain() {},
      notify() {},
      draftText() {},
      toast() {},
      warn(s) {
        throw Error(s);
      },
      commit(work, label) {
        edit(w, native, work, label);
      },
    };
    const queue = new CreationQueue(g);
    async function send(text, direct, dictated, reply) {
      queue.enqueue(text, undefined, direct, undefined, reply, { connectionId: 1, dictated });
      for (let i = 0; g.active && i < 100; i++) await new Promise((r) => setTimeout(r, 3));
      assert(!g.active && !g.failed);
      return w.archive.at(-1);
    }
    for (const direct of [false, true])
      for (const dictated of [false, true]) {
        const item = await send(request, direct, dictated);
        assert.notEqual(item.answer, lie);
        assert.equal(item.status, "failed");
        assert.equal(actor.x, -2);
        assert(!actor.dest);
        assert.equal(w.history.at(-1).en, item.answer);
        assert(!JSON.stringify(context(w, native)).includes(lie));
      }
    const quote = { original: request, request, answer: w.archive.at(-1).answer, selected: actor.id };
    output = raw([{ op: "move", id: actor.id, x: 2, z: 1 }]);
    await send("Yes.", true, false, quote);
    assert(!actor.dest);
    output = raw();
    assert.equal((await send(request, true, false, quote)).status, "failed");
    output = raw([], "Hi there!", "你好！");
    assert.equal((await send("Hello!", true)).answer, "Hi there!");
    output = raw([], "Yes, it can.", "可以。");
    assert.equal((await send("Can the rabbit walk?", true)).answer, "Yes, it can.");
    output = raw([], "Which lamp?", "哪一盏灯？");
    assert.equal((await send(request, true)).answer, "Which lamp?");
  }

  const { advance } = await load("engine/rules");
  const { applyOp } = await load("engine/changes");
  const { restoreCopy } = await load("engine/backup");
  const { remember } = await load("cinema/memory");
  const step = (w, effects) => advance(w, native, effects ? [{ id: "test", effects, memory: {} }] : []);
  const move = (x = 1.5) => ({ op: "move", id: "bun", x, z: 1 });
  const go = (id = "bun", speed = 1) => ({ op: "go", id, x: 2, z: 1, data: { speed }, reason: lie });
  const set = (id, fruit) => ({ op: "set", id, data: { fruit }, reason: lie });
  function issue(w, ops = [], text = request, cues) {
    const work = parse(raw(ops));
    work.proposal.selected = "bun";
    work.origin = "typed";
    if (cues) work.laws.push({ id: "test", title: lie, en: lie, cues, code: "if(called)return;" });
    edit(w, native, work, text);
    const item = w.archive.at(-1);
    assert.notEqual(item.answer, lie);
    assert.equal(w.history.at(-1).en, item.answer);
    return item;
  }
  const restore = (world, version = 2) =>
    restoreCopy(
      new Blob([JSON.stringify({ app: "guji-island", version, library: [], book: { world } })]),
      native,
      new AbortController().signal,
    );
  {
    const { w, actor } = fixture();
    const before = structuredClone(w);
    const work = parse(raw([move()]));
    work.origin = "voice";
    work.proposal.selected = actor.id;
    const ids = edit(w, native, work, request);
    const take = structuredClone(remember(before, w, work, ids));
    assert(!take.before.orders && !take.after.archive.length);
    assert.equal(w.archive.at(-1).status, "queued");
    const paused = structuredClone(w);
    previewPlace(w, native, { op: "place", id: actor.id, x: 0, z: 0 });
    assert.deepEqual(w, paused);
    assert.equal(w.orders[0].age, 0);
    assert.equal(step(w).status, "running");
    const copy = (await restore(w)).world;
    for (const island of [w, copy, take.after]) {
      for (let i = 0; i < 40; i++) step(island);
      assert.equal(island.history.filter((e) => e.status === "completed").length, 1);
      assert(!island.orders.length);
    }
    assert.equal(w.archive.at(-1).status, "completed");
    assert.deepEqual(context(w, native).conversation, context(copy, native).conversation);
    assert.equal(w.archive.at(-1).answer, w.history.find((e) => e.status === "completed").en);
    assert.equal((await restore(before, 1)).world.orders, undefined);
    await assert.rejects(restore({ ...before, orders: [{ actor: "missing" }] }));
  }
  for (const kind of ["locked", "removed", "cancelled", "target moved", "high", "stuck", "one step"]) {
    const { w, actor, goal } = fixture();
    const line = issue(w, [move(kind === "one step" ? -1.9 : 1.5)]);
    if (kind === "locked") applyOp(w, native, { op: "mobility", id: actor.id, movable: false });
    if (kind === "removed") {
      applyOp(w, native, { op: "remove", id: goal.id });
      make(w, native.rock, 2, 1, { id: goal.id, name: goal.name });
    }
    if (kind === "cancelled") applyOp(w, native, { op: "touch", id: actor.id });
    if (kind === "target moved") goal.z = 4;
    if (kind === "high") goal.data.y = 5;
    if (kind === "stuck") actor.data.speed = 0;
    for (let i = 0; i < 35; i++) step(w);
    assert.equal(line.status, "failed", kind);
    assert(!w.history.some((e) => e.status === "completed"));
  }
  {
    const { w } = fixture();
    make(w, native.rock, 2, 2, { name: "Lamp" });
    assert.match(issue(w).cn, /同名/);
    assert.throws(() => issue(w, [move()]), /同名/);
  }
  {
    const { w, actor } = fixture();
    assert.equal(issue(w, [{ op: "change", id: actor.id, data: { action: "walk" } }]).status, "partial");
    assert(!actor.dest);
    assert.throws(() => issue(w, [{ ...move(), id: "guji" }]), /行动者/);
    const item = issue(w, [], request, ["start now"]);
    assert.equal(item.status, "waiting");
    assert.match(item.answer, /start now/);
    for (let i = 0; i < 40; i++) step(w, []);
    assert.equal(w.orders[0].age, 0);
    applyOp(w, native, { op: "signal", id: "test", name: "start now" });
    step(w, [{ op: "say", en: lie, reason: lie }]);
    assert.match(w.history.findLast((t) => t.source === "law").en, /Dialogue/);
    assert.equal(item.status, "queued");
    assert.notEqual(w.history.at(-1).title, lie);
    step(w, [go("guji")]);
    assert.notEqual(item.status, "completed");
    for (let i = 0; i < 35; i++) step(w, [{ op: "show", id: actor.id, data: { action: "done" } }]);
    assert.equal(item.status, "failed");
    assert(!w.history.some((e) => e.en === lie || e.why === lie));
  }
  {
    const { w } = fixture();
    issue(w, [{ op: "task", name: lie, control: { to: "bun.action", value: "walk" } }]);
    step(w);
    assert(!JSON.stringify(w.history).includes(lie));
    assert.match(w.history.at(-1).facts[0], /bun.action/);
  }
  {
    const { w } = fixture();
    const item = issue(w, [
      { op: "task", name: lie, control: { to: "bun.follow", value: "light", minutes: 40 } },
    ]);
    for (let i = 0; i < 40; i++) step(w);
    assert.equal(item.status, "completed");
  }
  for (const kind of ["arrive only", "transfer", "unrelated", "overlay", "empty", "too far"]) {
    const { w, actor, goal } = fixture();
    actor.name = "Collector";
    actor.role = "object";
    actor.data.fruit = kind === "empty" ? 0 : 1;
    goal.name = "Warehouse";
    goal.data.fruit = 0;
    const line = issue(w, [], "Have the collector deliver one fruit to the warehouse.", []);
    if (kind !== "too far") for (let i = 0; i < 4; i++) step(w, [go()]);
    if (kind === "empty") {
      assert.equal(line.status, "failed");
      assert.match(line.cn, /库存/);
      continue;
    }
    if (kind !== "too far") assert.equal(line.status, "partial");
    if (kind === "transfer" || kind === "too far") step(w, [set(actor.id, 0), set(goal.id, 1)]);
    if (kind === "unrelated") step(w, [set("guji", 0), set(goal.id, 1)]);
    if (kind === "overlay")
      step(w, [
        { ...set(actor.id, 0), op: "show" },
        { ...set(goal.id, 1), op: "show" },
      ]);
    for (let i = 0; i < 35; i++) step(w, []);
    assert.equal(line.status, kind === "transfer" ? "completed" : "failed", kind);
  }
  console.log(
    "Outcomes: replies, cues, identity, movement, delivery, timeouts and offline restore passed",
  );
} finally {
  globalThis.fetch = fetchBefore;
  await server.close();
}
