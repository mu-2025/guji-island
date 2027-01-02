// Verify verified L2 memory projection into continuous dialogue, L1 > L2 conflict
// priority, non-intrusive update suggestions, pause/site/repair isolation and offline fallback.
import assert from "node:assert/strict";

const reply = (ops, en = "Okay.", cn = "好。") =>
  "@@reply " + JSON.stringify({ en, cn }) + "\n@@world\n" + JSON.stringify(ops);

export async function checkMemoryDialogue({ load, connectionId, scenes, setRespond, lite, site, ai }) {
  const { start, native } = await load("engine/library");
  const { edit } = await load("engine/changes");
  const { blank } = await load("engine/proposal");
  const { CreationQueue } = await load("engine/queue");
  const { IslandMemories, projectMemories } = await load("engine/memories");

  // 1. Pure projection checks: verified entities only, respects paused, never leaks internals.
  const base = start("synthetic-island", "island", 71);
  const house = base.entities.find((e) => e.name === "Nest");
  assert(house);
  const paintWork = blank("", "", [{ op: "change", id: house.id, data: { color: "#77c745" } }]);
  paintWork.origin = "typed";
  paintWork.paint = true;
  edit(base, native, paintWork, "Paint Nest green.");
  const paintEntry = base.archive.at(-1);
  const pref = { kind: "color", word: "purple", source: "picker", time: 540 };
  const visit = {
    kind: "visit",
    id: "v-1",
    house: house.id,
    born: house.born,
    since: base.serial,
    time: base.minute,
    done: false,
  };
  const shared = {
    kind: "paint",
    take: paintEntry.take || "00000000-0000-4000-8000-000000000001",
    house: house.id,
    born: house.born,
    time: paintEntry.time,
    turn: paintEntry.turn,
    word: "green",
  };
  paintEntry.take = shared.take;

  const page = { version: 1, revision: 1, paused: false, items: [pref, visit, shared] };
  assert.equal(projectMemories(base, undefined), undefined);
  assert.equal(projectMemories(base, { ...page, paused: true }), undefined);
  assert.equal(projectMemories(base, { ...page, items: [] }), undefined);

  const projected = projectMemories(base, page);
  assert.deepEqual(projected, {
    favoriteColor: "purple",
    visits: [{ id: house.id, house: "Nest", done: false }],
    shared: [{ id: house.id, house: "Nest", painted: "green", now: "green" }],
  });
  assert.doesNotMatch(JSON.stringify(projected), /take|source|born|since|revision/);

  // Repainting updates `now`, fx overlay hides uncertain `now`, removing the house drops stale items.
  const repainted = structuredClone(base);
  repainted.entities.find((e) => e.id === house.id).data.color = "#508bef";
  assert.equal(projectMemories(repainted, page).shared[0].now, "blue");
  repainted.entities.find((e) => e.id === house.id).fx.color = "#ff0000";
  assert.equal(projectMemories(repainted, page).shared[0].now, undefined);
  const removed = structuredClone(base);
  removed.entities = removed.entities.filter((e) => e.id !== house.id);
  assert.deepEqual(projectMemories(removed, page), { favoriteColor: "purple" });

  // Helper to build a live game + queue + memory fixture.
  function makeFixture(initialPaused = false) {
    const w = structuredClone(base);
    w.entities.find((e) => e.id === house.id).data.color = "#ef7846";
    const notices = [];
    const said = [];
    const g = {
      book: { id: "book-mem" },
      w,
      library: native,
      recipes: [],
      queue: [],
      selected: house.id,
      selectionVersion: 0,
      speed: 1,
      playing: 1,
      draft: "",
      repair: { resolveMatching() {} },
      notify() {},
      panel() {},
      leaveReplies() {},
      toast(msg) {
        notices.push(msg);
      },
      warn(msg) {
        this.error = msg;
        notices.push(msg);
      },
      say(en, cn, _no, localOnly) {
        said.push({ en, cn, localOnly });
      },
      draftText(v) {
        this.draft = v;
      },
      cancelReply() {
        this.replyTo = undefined;
      },
      retain() {},
      commit(work, title) {
        return edit(w, native, work, title);
      },
    };
    const notes = new IslandMemories(g);
    notes.page = {
      version: 1,
      revision: 2,
      paused: initialPaused,
      items: structuredClone([pref, visit, shared]),
    };
    // Simulate held write lock + loaded book so notes.enabled reflects !paused.
    Object.defineProperty(notes, "editable", { get: () => true });
    g.notes = notes;
    const queue = new CreationQueue(g);
    async function send(text, output, id = connectionId, during) {
      const before = scenes.length;
      setRespond(() => {
        during?.();
        return output;
      });
      queue.enqueue(text, undefined, false, undefined, g.replyTo, { connectionId: id });
      for (let i = 0; g.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(!g.active);
      return scenes.length - before;
    }
    return { g, w, notes, queue, notices, said, send };
  }

  // 2. Default OFF: unpaused memories are NEVER sent to AI until explicitly enabled.
  {
    const { g, w, notes, queue, send } = makeFixture();
    assert.equal(notes.shareWithAI, false);
    await send("Tell me about the island.", reply([], "It is peaceful.", "小岛很安静。"));
    assert.equal(scenes.at(-1).memories, undefined, "memories must not be sent by default");
    // Without opt-in, L2 favorite color must not authorize roof painting through AI.
    assert.equal(
      await send(
        "Use my favorite color for the roof.",
        reply([{ op: "change", id: house.id, data: { color: "#b288ef" } }]),
      ),
      0,
    );
    assert.equal(w.entities.find((e) => e.id === house.id).data.color, "#ef7846");

    // 2b. Explicit opt-in: wire transport, L2 recall & roof painting with empty L1.
    notes.setShareWithAI(true, connectionId);
    assert.equal(notes.shareWithAI, true);
    await send("What color do I like?", reply([], "You like red.", "你喜欢红色。"));
    const sentScene = scenes.at(-1);
    if (site) {
      assert.equal(sentScene.memories, undefined, "hosted site v1 must not receive memories");
    } else {
      assert.deepEqual(sentScene.memories, {
        favoriteColor: "purple",
        visits: [{ id: house.id, house: "Nest", done: false }],
        shared: [{ id: house.id, house: "Nest", painted: "green" }],
      });
    }
    assert.equal(w.archive.at(-1).answer, "You like purple.");
    assert.equal(w.archive.at(-1).cn, "你喜欢的颜色是紫色。");

    // New topic clears L1 sliding window, while opted-in unpaused L2 memories remain available.
    queue.newTopic();
    assert.equal(queue.session.turns.length, 0);
    await send(
      "Use my favorite color for the roof.",
      reply([{ op: "change", id: house.id, data: { color: "#b288ef" } }], "Painted purple!"),
    );
    assert.equal(w.entities.find((e) => e.id === house.id).data.color, "#b288ef");
    assert.equal(w.archive.at(-1).answer, "Nest's roof is now purple.");

    // Pausing stops memories from being sent on the wire immediately.
    notes.page.paused = true;
    await send("Tell me about the island.", reply([], "It is peaceful.", "小岛很安静。"));
    assert.equal(scenes.at(-1).memories, undefined);

    // Unsolicited writes from a read-only memory question are refused even with live visits.
    notes.page.paused = false;
    const beforeMove = structuredClone(w);
    const countBefore = w.archive.length;
    await send(
      "What did we plan?",
      reply([{ op: "move", id: "guji", x: -2, z: 1 }], "Let's go to Nest!"),
    );
    assert.equal(w.archive.length, countBefore);
    assert.deepEqual(w.entities, beforeMove.entities);
    assert.equal(g.error.length > 0, true);

    // Switching AI connection or leaving the island automatically turns shareWithAI off.
    queue.syncConnection((connectionId ?? 0) + 17);
    assert.equal(notes.shareWithAI, false);
    notes.setShareWithAI(true, (connectionId ?? 0) + 17);
    assert.equal(notes.shareWithAI, true);
    queue.leaveReplies();
    assert.equal(notes.shareWithAI, false);
  }

  // 3. Priority: L1 override beats L2, sets pendingColor without auto-writing L2;
  //    L1 withdrawal suppresses L2 completely; mid-flight pause or opt-out blocks pending paint.
  {
    const { w, notes, queue, send } = makeFixture();
    notes.setShareWithAI(true, connectionId);
    queue.toggleContinue(connectionId);
    await send("Actually, green instead.", reply([], "Got it, green!", "好的，绿色。"));
    assert.equal(notes.pendingColor, "green");
    assert.equal(notes.preference.word, "purple", "must never auto-write saved preference");

    await send("What color do I like?", reply([], "You like purple.", "你喜欢紫色。"));
    assert.equal(w.archive.at(-1).answer, "You said green.");

    // Stale L2 purple proposal is refused when L1 overrode to green.
    const countBefore = w.archive.length;
    await send(
      "Use that color for the roof.",
      reply([{ op: "change", id: house.id, data: { color: "#b288ef" } }]),
    );
    assert.equal(w.archive.length, countBefore);
    assert.equal(w.entities.find((e) => e.id === house.id).data.color, "#ef7846");

    // Matching L1 green proposal succeeds.
    await send(
      "Use that color for the roof.",
      reply([{ op: "change", id: house.id, data: { color: "#77c745" } }]),
    );
    assert.equal(w.entities.find((e) => e.id === house.id).data.color, "#77c745");

    // Dismissing suggestion clears pendingColor without changing L2.
    notes.dismissSuggestion();
    assert.equal(notes.pendingColor, undefined);
    assert.equal(notes.preference.word, "purple");

    // L1 withdrawal suppresses L2 fallback completely.
    await send("Actually, blue instead.", reply([], "Blue.", "蓝色。"));
    assert.equal(notes.pendingColor, "blue");
    await send("Not blue.", reply([], "Okay.", "好。"));
    assert.equal(notes.pendingColor, undefined);
    await send("What color do I like?", reply([], "Purple.", "紫色。"));
    assert.equal(w.archive.at(-1).answer, "Which color do you mean?");
    assert.equal(
      await send(
        "Use my favorite color for the roof.",
        reply([{ op: "change", id: house.id, data: { color: "#b288ef" } }]),
      ),
      0,
    );
  }

  // Mid-flight pause OR turning off shareWithAI must block an in-flight memory-backed roof paint.
  for (const mode of ["pause", "optout"]) {
    const { w, notes, send } = makeFixture();
    notes.setShareWithAI(true, connectionId);
    const calls = await send(
      "Use my favorite color for the roof.",
      reply([{ op: "change", id: house.id, data: { color: "#b288ef" } }]),
      connectionId,
      () => {
        if (mode === "pause") notes.page.paused = true;
        else notes.setShareWithAI(false);
      },
    );
    assert.equal(calls, 1, mode);
    assert.equal(w.entities.find((e) => e.id === house.id).data.color, "#ef7846", mode);
  }

  // 4. Offline / no-AI fallback works locally WITHOUT enabling shareWithAI (zero network!).
  if (lite && !site) {
    const { w, notes, said, notices, send } = makeFixture();
    assert.equal(notes.shareWithAI, false);
    const offlineId = (connectionId ?? 0) + 99;
    const beforeArchive = w.archive.length;

    assert.equal(await send("What color do I like?", reply([]), offlineId), 0);
    assert.equal(said.at(-1).en, "You like purple.");
    assert.equal(said.at(-1).localOnly, true);

    assert.equal(await send("What did we plan?", reply([]), offlineId), 0);
    assert.equal(said.at(-1).en, "We planned to visit Nest.");
    assert.equal(said.at(-1).localOnly, true);

    assert.equal(await send("What did we do together?", reply([]), offlineId), 0);
    assert.match(said.at(-1).en, /green/i);
    assert.equal(said.at(-1).localOnly, true);

    // Offline roof paint from memory must NOT mutate the world automatically.
    assert.equal(await send("Use my favorite color for the roof.", reply([]), offlineId), 0);
    assert.equal(w.entities.find((e) => e.id === house.id).data.color, "#ef7846");
    assert.equal(w.archive.length, beforeArchive);

    // Paused memory must not answer offline either.
    notes.page.paused = true;
    const beforeSaid = said.length;
    assert.equal(await send("What color do I like?", reply([]), offlineId), 0);
    assert.equal(said.length, beforeSaid);
    assert(notices.length > 0);
  }

  // 5. Repair mode must never receive memories (tested in full mode via requestRaw).
  if (!lite) {
    const { requestRaw } = await load("bridge/protocol");
    const prevFetch = globalThis.fetch;
    let repairBody = "";
    globalThis.fetch = async (url, init) => {
      if (url === "/status") return Response.json({});
      repairBody = init.body;
      return new Response(JSON.stringify({ done: true, final: reply([]) }) + "\n");
    };
    try {
      await requestRaw(
        base,
        native,
        "Fix",
        house.id,
        undefined,
        new AbortController().signal,
        () => {},
        [],
        { kind: "art", original: "Fix" },
        undefined,
        [],
        false,
        projected,
      );
      const parsed = JSON.parse(repairBody);
      assert.equal(parsed.world.memories, undefined, "repair must omit memories");
    } finally {
      globalThis.fetch = prevFetch;
    }
  }
  void ai;
}
