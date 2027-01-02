import assert from "node:assert/strict";

export async function checkProgress({ fixture, make, native, load, reply }) {
  const { advance } = await load("engine/rules");
  const move = { op: "move", id: "tofu", x: -2, z: 1 };
  const request = "Walk over to Nest.";
  const lie = "Tofu has reached Nest.";
  const job = () => {
    const f = fixture();
    make(f.g.w, native.puff, 2, -1, { name: "Tofu", id: "tofu", data: { speed: 0.18, fruit: 1 } });
    f.g.selected = "tofu";
    return f;
  };
  const read = async (h, pattern, text = "Are we there yet?") => {
    const before = structuredClone(h.g.w);
    const commits = h.commits.length;
    assert.equal(await h.send(text, reply([move], lie)), 0, "status must not place another order");
    assert.deepEqual(h.g.w, before);
    assert.match(h.g.words.en, pattern);
    assert.equal(h.commits.length, commits);
  };
  for (const text of ["Walk over to Nowhere.", "Are we there yet?", "Did we deliver it?"]) {
    const absent = job();
    assert.equal(await absent.send(text, reply([move], lie)), 0, "No known goal to observe");
    assert(!absent.commits.length);
    assert.equal(absent.g.draft, text);
  }
  const f = job();
  assert.equal(await f.send(request, reply([move], lie)), 1);
  assert.equal(f.g.w.orders.length, 1);
  assert.equal(f.g.w.archive.at(-1).status, "queued");
  // An unrelated read-only question must preserve the ongoing action tracker across commits.
  assert.equal(await f.send("Why is the sky blue?", reply([], "Sunlight scatters.", "阳光散射。")), 1);
  assert(f.queue.follow.action);
  await read(f, /queued|no steps/i);
  advance(f.g.w, native, []);
  await read(f, /moving/i);
  for (let i = 0; i < 50; i++) advance(f.g.w, native, []);
  assert.equal(f.g.w.orders.length, 0);
  await read(f, /Tofu reached Nest/);
  f.g.w.archive = [];
  await read(f, /Tofu reached Nest/, "Continue.");
  // When the world is paused, Continue. must resume time even while tracking an action.
  f.g.pause();
  f.g.words = undefined;
  assert.equal(await f.send("Continue.", reply([move], lie)), 0);
  assert.equal(f.g.paused, false);
  assert.equal(f.g.speed, 1);
  assert.equal(f.g.words, undefined);
  // Once playing again, Continue. resumes reporting the tracked action's status.
  await read(f, /Tofu reached Nest/, "Continue.");
  // Unrelated conversation works naturally and clears the completed action tracker.
  assert.equal(await f.send("Why is the wind warm?", reply([], "Summer breeze.", "夏天的微风。")), 1);
  assert.equal(f.queue.follow.action, undefined);

  for (const ops of [
    [{ ...move, x: 9 }],
    [move, { op: "change", id: "tree", data: { color: "#77c745" } }],
    [{ ...move, id: "guji" }],
    [{ ...move, data: { fruit: 8 } }],
  ]) {
    const h = job(),
      initial = structuredClone(h.g.w);
    await h.send(request, reply(ops, lie));
    assert.equal(h.commits.length, 0);
    assert.deepEqual(h.g.w, initial);
    assert(h.notices.length);
  }
  const missing = job();
  await missing.send(request, reply([move], lie));
  missing.g.w.orders = [];
  await read(missing, /confirm|verify/i);

  for (const kind of ["transfer", "no proof", "unrelated", "interrupted", "same id"]) {
    const h = job();
    await h.send("Deliver one fruit to Nest.", reply([move], "Tofu delivered the fruit."));
    const w = h.g.w,
      actor = w.entities.find((e) => e.id === "tofu");
    if (kind === "same id") {
      w.entities[w.entities.indexOf(actor)] = structuredClone(actor);
      await read(h, /confirm|verify/i);
      continue;
    }
    if (kind === "interrupted") {
      actor.action = "idle";
      actor.dest = undefined;
      advance(w, native, []);
      await read(h, /interrupt|stopped|failed/i);
      continue;
    }
    for (let i = 0; i < 28 && w.orders[0]?.stage !== "partial"; i++) advance(w, native, []);
    await read(h, /nearby|no delivery/i, "Did we deliver it?");
    const order = w.orders[0];
    order.rule = "drop";
    w.laws.push({
      id: "drop",
      on: true,
      cues: [],
      code: "",
      title: "Deposit",
      en: "Deposit",
      memory: {},
      count: 0,
      active: [],
      affected: [],
    });
    const set = (id, fruit) => ({ op: "set", id, data: { fruit }, reason: "Test delivery" });
    const moves = [set(kind === "unrelated" ? "guji" : "tofu", 0), set("house", 1)];
    advance(w, native, [{ id: "drop", effects: kind === "no proof" ? [] : moves, memory: {} }]);
    if (kind === "transfer") {
      await read(h, /Tofu delivered one fruit to Nest/);
      w.history = [];
      w.archive = [];
      await read(h, /confirm|verify/i);
    } else {
      await read(h, /nearby|no delivery/i);
      for (let i = 0; i < 40; i++) advance(w, native, []);
      await read(h, /not verified|progress|stopped/i);
    }
  }
}
