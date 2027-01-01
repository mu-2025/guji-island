// Exercise real queue decisions and the projected request on all three transports.
import assert from "node:assert/strict";

const why = "Why that color?";
const moon = "Why is the moon round?";
const roof = "Use that color for the roof.";
const wrong = [{ op: "change", id: "tree", data: { color: "#b288ef" } }];

export async function checkTopics({ load, fixture, reply, scenes, dialogue, setDialogue, connectionId, site }) {
  const text = (en = "Gravity pulls inward.") => reply([], en, "引力向内拉。");
  const answer = text();
  function clean(scene) {
    assert.deepEqual(scene.recent, []);
    assert.equal(scene.selected, null);
    assert.doesNotMatch(JSON.stringify(scene), /previous-sentinel|Actually, green|favorite color is purple|earlier":|connectionId|isolated":/);
  }

  // A possible subject change needs a decision BEFORE the old quote leaves.
  for (const question of [moon, "How do dolphins sleep?", "Tell me about volcanoes."]) {
    for (const decision of ["keep", "new"]) {
      const { g, queue, send, commits } = fixture();
      const old = g.replyTo;
      const count = scenes.length;
      assert.equal(await send(question, answer), 0, question + " sent the old topic");
      assert.equal(g.draft, question);
      assert.equal(g.replyTo, old);
      assert.equal(commits.length, 0);
      assert.equal(await send(question, answer), 0);
      queue.chooseTopic(decision);
      assert.equal(scenes.length, count);
      assert.equal(g.draft, question);
      assert.equal(await send(question, answer), 1);
      if (decision === "keep") {
        assert.deepEqual(scenes.at(-1).replyTo, old);
        assert.equal(g.selected, "house");
      } else {
        clean(scenes.at(-1));
        assert(!scenes.at(-1).replyTo);
        assert.equal(g.selected, undefined);
      }
      assert.equal(dialogue(g.replyTo).used, 1);
    }
  }
  {
    const { g, send, queue } = fixture();
    assert.equal(await send(moon, answer), 0);
    queue.chooseTopic("keep");
    assert.equal(await send("How do dolphins sleep?", answer), 0);
    assert.equal(await send(why, answer), 1);
    assert.equal(scenes.at(-1).replyTo.selected, "house");
    assert.equal(dialogue(g.replyTo).used, 1);
  }

  // Switching topics does not purchase five more turns. A fresh turn has
  // neither an archive fallback nor a synthetic question or answer.
  {
    const { g, send, commits } = fixture();
    g.w.history.push({ title: "previous-sentinel", no: 1, actors: [] });
    await send("Actually, green instead.", text("You chose green."));
    await send(why, text("It looks like grass."));
    const before = structuredClone(g.w);
    for (const words of ["New topic.", "  NEW   TOPIC!  "]) {
      assert.equal(await send(words, answer), 0, "topic switch called the provider");
      assert.equal(g.draft, "");
      assert.equal(g.selected, undefined);
      assert.equal(dialogue(g.replyTo).used, 2);
      assert.deepEqual(dialogue(g.replyTo).earlier, []);
      assert(!dialogue(structuredClone(g.replyTo)));
    }
    for (const dependent of [roof, "What color did I say?", "Continue.", "Yes."]) {
      assert.equal(await send(dependent, reply(wrong)), 0);
      assert.equal(g.draft, dependent);
      assert.equal(dialogue(g.replyTo).used, 2);
    }
    assert.deepEqual(g.w, before);
    assert.equal(commits.length, 2);
    const start = scenes.length;
    assert.equal(await send(moon, answer), 1);
    assert.equal(dialogue(g.replyTo).used, 3);
    assert.deepEqual(dialogue(g.replyTo).earlier, []);
    assert.equal(await send("Why does the moon shine?", text("It reflects sunlight.")), 1);
    assert.equal(dialogue(g.replyTo).used, 4);
    assert.equal(await send("Go on.", text("Look up at night.")), 1);
    assert.equal(g.replyTo, undefined);
    const [a, b, c] = scenes.slice(start);
    for (const scene of [a, b, c]) clean(scene);
    assert(!("replyTo" in a));
    assert.deepEqual(a.conversation, []);
    assert.deepEqual(b.conversation, []);
    assert.equal(b.replyTo.original, moon);
    assert.equal(b.replyTo.request, moon);
    assert.equal(c.replyTo.original, moon);
    assert.deepEqual(c.conversation, site ? [] : [{ request: moon, answer: "Gravity pulls inward." }]);
    assert.equal(await send("What next?", answer), 1);
    assert.equal(scenes.at(-1).conversation.length, connectionId ? 0 : 5);
  }
  {
    const { g, send, commits, queue } = fixture();
    const old = g.replyTo;
    await send("New topic.", answer);
    const fresh = g.replyTo;
    const count = scenes.length;
    queue.enqueue(why, undefined, false, undefined, old, { connectionId });
    assert.equal(scenes.length, count);
    assert.equal(g.replyTo, fresh);
    await send(moon, answer, { during() { throw Error("offline"); } });
    assert.equal(g.failed.replyTo, fresh);
    assert.equal(g.replyTo, fresh);
    assert.equal(g.draft, moon);
    assert.equal(dialogue(fresh).used, 0);
    assert.equal(await send(moon, reply(wrong)), 1);
    assert.equal(await send(moon, text("I changed the tree.")), 1);
    assert.equal(commits.length, 0);
    assert.equal(g.replyTo, fresh);
    assert.equal(await send(moon, answer), 1);
    for (const scene of scenes.slice(count)) {
      clean(scene);
      assert(!scene.replyTo);
    }
    assert.equal(await send(roof, reply(wrong)), 0);
    assert.equal(dialogue(g.replyTo).used, 1);
    assert.equal(await send("I prefer green.", text("Green it is.")), 1);
    assert.equal(await send(roof, reply([{ op: "change", id: "house", data: { color: "#77c745" } }])), 1);
    assert.equal(g.w.entities.find((e) => e.id === "house").data.color, "#77c745");
    assert(!g.replyTo);
  }
  {
    const { g, send } = fixture();
    const { requestProposal } = await load("bridge/creation");
    await send("New topic.", answer);
    // An adapter must not take an incidental UI selection for a fresh turn,
    // even if the caller accidentally supplies the selection from before it.
    const turn = {
      world: g.w, library: g.library, selected: "house", text: moon,
      connectionId, signal: new AbortController().signal, replyTo: g.replyTo, progress() {},
    };
    await requestProposal(turn);
    clean(scenes.at(-1));
    const count = scenes.length;
    await assert.rejects(requestProposal({ ...turn, replyTo: structuredClone(g.replyTo) }), /连聊已结束/);
    assert.equal(scenes.length, count);
  }
  {
    const { g, send } = fixture();
    await send("New topic.", answer);
    const q = g.replyTo;
    setDialogue(q, false);
    assert.equal(await send(moon, answer), 0, "expired fresh turn used ordinary history");
    assert(!g.replyTo);
  }
  {
    const { g, send, commits } = fixture();
    const q = g.replyTo;
    for (const control of ["Pause time.", "Resume time.", "Speed up time.", "Slow down time."]) {
      assert.equal(await send(control, reply(wrong)), 0, control);
      assert.equal(g.replyTo, q);
      assert.equal(dialogue(q).used, 0);
      assert.equal(g.paused, control.startsWith("Pause"));
      if (control.startsWith("Speed")) assert.equal(g.playing, 5);
      if (control.startsWith("Slow")) assert.equal(g.playing, 1);
    }
    assert.equal(commits.length, 0);
    await send("Pause time.", answer);
    for (const line of ["Continue.", "Go on.", "Resume time?", "Please continue the story."]) {
      assert.equal(await send(line, answer), 1, line);
      assert.equal(g.paused, true);
    }
    assert.equal(await send("Undo.", reply(wrong)), 0);
    assert(g.undone);
    assert(!g.replyTo);
  }
  for (const line of [
    "New topic?",
    "New topic. Paint Nest green.",
    "Pause time and paint it green.",
    "Go on with the story.",
    "Stop time and paint Nest green.",
  ]) {
    const { g, send, commits } = fixture();
    const q = g.replyTo;
    await send(line, reply(wrong));
    assert.equal(g.replyTo, q, line);
    assert.equal(g.paused, undefined);
    assert.equal(commits.length, 0);
  }
  {
    const { g, queue, send, commits } = fixture();
    await send(moon, answer);
    g.atHome = true;
    queue.leaveReplies();
    assert(!g.replyTo);
    assert.equal(g.draft, moon);
    assert.equal(commits.length, 0);
  }
  for (const offline of [true, false]) {
    const { g, queue, send, commits } = fixture();
    await send("New topic.", answer);
    await send(moon, answer, {
      during() {
        g.atHome = true;
        queue.leaveReplies();
        g.atHome = false;
        if (offline) throw Error("late failure");
      },
    });
    assert(!g.failed && !g.replyTo && !g.active);
    assert.equal(commits.length, 0);
  }
  {
    const { g, queue, send } = fixture();
    await send("New topic.", answer);
    await send(moon, answer, { during() { throw Error("offline"); } });
    assert(g.failed);
    g.atHome = true;
    queue.leaveReplies();
    g.atHome = false;
    const count = scenes.length;
    queue.retry();
    assert(!g.failed && !g.replyTo);
    assert.equal(scenes.length, count);
  }
  for (const failure of [true, false]) {
    const { g, queue, send, commits } = fixture();
    await send(why, answer, {
      during() {
        g.selected = "tree";
        g.selectionVersion++;
        if (failure) throw Error("unavailable");
      },
    });
    assert.equal(commits.length, 0);
    assert(!g.replyTo && !g.failed, "retained a retry for an old selection");
    assert.equal(g.draft, why);
    const count = scenes.length;
    queue.retry();
    assert(!g.failed && !g.replyTo);
    assert.equal(scenes.length, count);
  }
  {
    const { g, send, commits } = fixture();
    await send("Paint Nest teal.", reply([{ op: "change", id: "house", data: { color: "#309c94" } }]), {
      during() {
        // Deselect and reselect the same Nest before the proposal arrives.
        g.selectionVersion += 2;
      },
    });
    assert.equal(commits.length, 0);
    assert(!g.replyTo && !g.failed);
    assert.equal(g.draft, "Paint Nest teal.");
    assert.match(g.error, /重新确认/, "a stale operation needs a persistent warning");
  }
  {
    const { g, send, commits } = fixture();
    const other = { ...g.replyTo, request: "Another conversation." };
    await send(why, answer, {
      during() {
        g.replyTo = other;
        g.draft = "My next question";
      },
    });
    assert.equal(g.replyTo, other);
    assert.equal(g.draft, "My next question");
    assert(!g.error, "an old warning covered the new conversation");
    assert.equal(commits.length, 0, "a late reply replaced a new conversation");
  }
}
