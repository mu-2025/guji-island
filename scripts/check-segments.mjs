// Verify 6-turn sliding eviction, 2,500-char budget, selection continuity,
// undo clearing and connection isolation across all transports.
import assert from "node:assert/strict";

export async function checkSegments({ fixture, reply, scenes, connectionId, site }) {
  const { conversationLimit, conversationChars } = await fixture().load("engine/dialogue");

  // 1. Sliding window keeps at most 6 turns and evicts oldest without hard cutoff.
  {
    const f = fixture("ordinary");
    const send = (t) => f.send(t, reply([], "Answer to " + t, "回答。"));
    for (let i = 1; i <= 8; i++) {
      assert.equal(await send("Question number " + i + "?"), 1);
      assert.equal(f.g.replyTo, undefined);
      assert(f.queue.session.turns.length <= conversationLimit);
    }
    assert.equal(f.queue.session.turns.length, conversationLimit);
    assert.equal(f.queue.session.turns[0].request, "Question number 3?");
    assert.equal(f.queue.session.turns.at(-1).request, "Question number 8?");
    if (!site) {
      assert.equal(scenes.at(-1).conversation.length, conversationLimit);
      assert.equal(scenes.at(-1).conversation[0].request, "Question number 2?");
    }
  }

  // 2. Character budget trims oldest turns while keeping at least the latest exchange.
  {
    const f = fixture("ordinary");
    const longAnswer = "A".repeat(700);
    for (let i = 1; i <= 5; i++) {
      await f.send("Long prompt " + i + " " + "x".repeat(200) + "?", reply([], longAnswer, "长回答。"));
    }
    const chars = f.queue.session.turns.reduce((n, q) => n + q.request.length + q.answer.length, 0);
    assert(f.queue.session.turns.length >= 1 && f.queue.session.turns.length < 5);
    assert(chars <= conversationChars);
    assert.match(f.queue.session.turns.at(-1).request, /^Long prompt 5/);
  }

  // 3. Selecting different island objects keeps continuous dialogue alive:
  // talk to Guji -> select Nest -> paint roof -> select Pip -> still remember color.
  {
    const f = fixture("ordinary");
    f.g.selected = undefined;
    await f.send("My favorite color is green.", reply([], "Green is nice.", "绿色很好看。"));
    f.g.selected = "house";
    f.g.selectionVersion++;
    assert.equal(
      await f.send("Use that color for the roof.", reply([{ op: "change", id: "house", data: { color: "#77c745" } }])),
      1,
    );
    assert.equal(f.g.w.entities.find((e) => e.id === "house").data.color, "#77c745");
    f.g.selected = "tree";
    f.g.selectionVersion++;
    await f.send("What color did I choose?", reply([], "Purple.", "紫色。"));
    assert.equal(f.g.w.archive.at(-1).answer, "You said green.");
  }

  // 4. Color preference naturally expires once evicted past the 6-turn sliding window.
  {
    const f = fixture("dialogue");
    for (let i = 1; i <= conversationLimit; i++) {
      await f.send("Why is cloud " + i + " fluffy?", reply([], "Water droplets.", "水滴。"));
    }
    assert.equal(f.queue.session.turns.length, conversationLimit);
    assert.equal(await f.send("Use that color for the roof.", reply([{ op: "change", id: "house", data: { color: "#b288ef" } }])), 0);
  }

  // 5. Undo, leaveReplies, connection switches and topic resets all reset the sliding session cleanly.
  for (const kind of ["undo", "leave", "switch", "topic"]) {
    const f = fixture("dialogue");
    assert(f.queue.session.active);
    if (kind === "undo") await f.send("Undo.", reply());
    if (kind === "leave") f.queue.leaveReplies();
    if (kind === "switch") f.queue.syncConnection((connectionId ?? 0) + 99);
    if (kind === "topic") f.queue.newTopic();
    assert.equal(f.queue.session.turns.length, 0, kind);
    assert.equal(
      await f.send("Use that color for the roof.", reply([{ op: "change", id: "house", data: { color: "#b288ef" } }])),
      0,
      kind,
    );
  }
}
