// Exercise New topic isolation, playback controls, and stale-request protection on all three transports.
import assert from "node:assert/strict";

const why = "Why that color?";
const moon = "Why is the moon round?";
const roof = "Use that color for the roof.";
const wrong = [{ op: "change", id: "tree", data: { color: "#b288ef" } }];

export async function checkTopics({ load, fixture, reply, scenes, connectionId, site }) {
  const text = (en = "Gravity pulls inward.") => reply([], en, "引力向内拉。");
  const answer = text();
  function clean(scene) {
    assert.deepEqual(scene.recent, []);
    assert.doesNotMatch(
      JSON.stringify(scene),
      /previous-sentinel|Actually, green|favorite color is purple|"earlier":|connectionId|"isolated":/,
    );
  }

  // New topic clears the sliding window and isolates old recent history, without
  // deleting archive or blocking the user with an interstitial prompt.
  {
    const { g, queue, send, commits } = fixture();
    g.w.history.push({ title: "previous-sentinel", no: 1, actors: [] });
    await send("Actually, green instead.", text("You chose green."));
    await send(why, text("It looks like grass."));
    const before = structuredClone(g.w);
    for (const words of ["New topic.", "  NEW   TOPIC!  "]) {
      assert.equal(await send(words, answer), 0, "topic switch called the provider");
      assert.equal(g.draft, "");
      assert.equal(g.selected, "house", "pointing at an object stays intact across new topic");
      assert.equal(queue.session.turns.length, 0);
      assert.equal(queue.session.fresh, true);
    }
    assert.equal(await send(roof, reply(wrong)), 0);
    assert.equal(g.draft, roof);
    assert.deepEqual(g.w, before);
    assert.equal(commits.length, 2);

    const start = scenes.length;
    assert.equal(await send(moon, answer), 1);
    assert.equal(queue.session.turns.length, 1);
    assert.equal(await send("Why does the moon shine?", text("It reflects sunlight.")), 1);
    assert.equal(queue.session.turns.length, 2);
    assert.equal(await send("Go on.", text("Look up at night.")), 1);
    assert.equal(queue.session.turns.length, 3);
    const [a, b, c] = scenes.slice(start);
    for (const scene of [a, b, c]) clean(scene);
    assert(!sceneHasReply(a));
    assert.deepEqual(a.conversation, []);
    assert.deepEqual(b.conversation, site ? [] : [{ request: moon, answer: "Gravity pulls inward." }]);
    assert.deepEqual(
      c.conversation,
      site
        ? []
        : [
            { request: moon, answer: "Gravity pulls inward." },
            { request: "Why does the moon shine?", answer: "It reflects sunlight." },
          ],
    );
  }

  // Failed / refused turns after a topic reset leave the session clean;
  // then stating a new color immediately enables roof painting in continuous dialogue.
  {
    const { g, queue, send, commits } = fixture();
    await send("New topic.", answer);
    const count = scenes.length;
    await send(moon, answer, {
      during() {
        throw Error("offline");
      },
    });
    assert(g.failed);
    assert.equal(queue.session.turns.length, 0);
    assert.equal(await send(moon, reply(wrong)), 1);
    assert.equal(await send(moon, text("I changed the tree.")), 1);
    assert.equal(commits.length, 0);
    assert.equal(queue.session.turns.length, 0);
    assert.equal(await send(moon, answer), 1);
    for (const scene of scenes.slice(count)) {
      clean(scene);
      assert(!sceneHasReply(scene));
    }
    assert.equal(await send(roof, reply(wrong)), 0);
    assert.equal(await send("I prefer green.", text("Green it is.")), 1);
    assert.equal(
      await send(roof, reply([{ op: "change", id: "house", data: { color: "#77c745" } }])),
      1,
    );
    assert.equal(g.w.entities.find((e) => e.id === "house").data.color, "#77c745");
  }

  // Playback controls work locally; Continue. resumes when paused, chats when playing.
  {
    const { g, queue, send, commits } = fixture();
    for (const control of ["Pause time.", "Resume time.", "Speed up time.", "Slow down time."]) {
      assert.equal(await send(control, reply(wrong)), 0, control);
      assert.equal(queue.session.turns.length, 1);
      assert.equal(g.paused, control.startsWith("Pause"));
      if (control.startsWith("Speed")) assert.equal(g.playing, 5);
      if (control.startsWith("Slow")) assert.equal(g.playing, 1);
    }
    assert.equal(commits.length, 0);
    // When paused, Continue. resumes time locally (even when replying to a quote).
    await send("Pause time.", answer);
    assert.equal(g.speed, 0);
    assert.equal(await send("Continue.", answer), 0);
    assert.equal(g.paused, false);
    assert.equal(g.speed, 1);
    await send("Pause time.", answer);
    assert.equal(g.speed, 0);
    g.replyTo = { request: "Why?", answer: "Because.", original: "Why?" };
    assert.equal(await send("Continue.", answer), 0);
    assert.equal(g.paused, false);
    assert.equal(g.speed, 1);
    g.replyTo = undefined;
    // When playing with an active conversation, Continue. and Go on. talk to Guji.
    for (const line of ["Continue.", "Go on.", "Resume time?", "Please continue the story."]) {
      assert.equal(await send(line, answer), 1, line);
    }
    assert.equal(await send("Undo.", reply(wrong)), 0);
    assert(g.undone);
    assert.equal(queue.session.turns.length, 0);
  }

  for (const line of [
    "New topic?",
    "New topic. Paint Nest green.",
    "Pause time and paint it green.",
    "Go on with the story.",
    "Stop time and paint Nest green.",
  ]) {
    const { g, queue, send, commits } = fixture();
    const turns = queue.session.turns.length;
    await send(line, reply(wrong));
    assert.equal(queue.session.turns.length, turns, line);
    assert.equal(g.paused, undefined);
    assert.equal(commits.length, 0);
  }

  // Going home or starting a new topic while a request is in flight discards the late response.
  for (const offline of [true, false]) {
    const { g, queue, send, commits } = fixture();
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
    assert.equal(queue.session.turns.length, 0);
  }

  // A targeted write whose selection changes while in flight is rejected with a warning.
  {
    const { g, send, commits } = fixture();
    await send(
      "Paint Nest teal.",
      reply([{ op: "change", id: "house", data: { color: "#309c94" } }]),
      {
        direct: true,
        during() {
          g.selectionVersion += 2;
        },
      },
    );
    assert.equal(commits.length, 0);
    assert(!g.replyTo && !g.failed);
    assert.equal(g.draft, "Paint Nest teal.");
    assert.match(g.error, /重新确认/, "a stale operation needs a persistent warning");
  }

  // Explicit requestProposal without conversation sends empty history in lite mode.
  {
    const { g } = fixture("ordinary");
    const { requestProposal } = await load("bridge/creation");
    await requestProposal({
      world: g.w,
      library: g.library,
      selected: "house",
      text: moon,
      connectionId,
      conversation: [],
      isolated: true,
      signal: new AbortController().signal,
      progress() {},
    });
    clean(scenes.at(-1));
    assert.deepEqual(scenes.at(-1).conversation, []);
  }
}

function sceneHasReply(scene) {
  return !!scene.replyTo;
}
