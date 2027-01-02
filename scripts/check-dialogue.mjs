// Exercise the queue, actual provider adapters, sliding window and receipts with synthetic turns only.
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createServer } from "vite";
import { checkIntent } from "./check-intent.mjs";
import { checkMemoryDialogue } from "./check-memory-dialogue.mjs";

globalThis.indexedDB = indexedDB;
const original = globalThis.fetch;
async function check(mode, site = false) {
  const server = await createServer({
    mode,
    define: { "import.meta.env.VITE_WORLD_SERVICE": JSON.stringify(site ? "v1" : "") },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const load = (name) => server.ssrLoadModule("/src/" + name + ".ts");
    const { start, make, native } = await load("engine/library");
    const { edit } = await load("engine/changes");
    const { CreationQueue } = await load("engine/queue");
    const { conversationLimit } = await load("engine/dialogue");
    const { quick } = await load("bridge/fast");
    const ai = await load("bridge/browserAI");
    const lite = mode === "lite";
    const connectionId = lite ? 1 : undefined;
    if (site) await ai.enableSite();
    else if (lite) await ai.configure("https://example.invalid/v1", "mock", "", false);

    const w = start("unused-name", "island", 52);
    make(w, native.cottage, -2, 1, { id: "house", name: "Nest" });
    w.archive.push({ request: "unused-question", answer: "unused-answer", recording: "unused-clip" });
    const g = {
      w,
      library: native,
      recipes: [],
      queue: [],
      selected: "guji",
      selectionVersion: 0,
      speed: 1,
      playing: 1,
      repair: { resolveMatching() {} },
      notify() {},
      toast() {},
      warn() {},
      draftText() {},
      cancelReply() {
        this.replyTo = undefined;
      },
      retain() {},
      quote({ request, answer, replyOnly }) {
        return {
          request,
          answer,
          original: replyOnly?.original || request,
          selected: replyOnly?.selected,
        };
      },
      commit(work, title) {
        return edit(w, native, work, title);
      },
    };
    const queue = new CreationQueue(g);
    const scenes = [];
    let fail = false;
    let respond;
    globalThis.fetch = async (url, { body }) => {
      if (fail) throw Error("simulated outage");
      const data = JSON.parse(body);
      assert.doesNotMatch(body, /unused-question|unused-answer|unused-clip/);
      if (lite) assert.doesNotMatch(body, /unused-|recording|"earlier"|connectionId/);
      assert.equal(
        url,
        !lite ? "/imagine" : site ? "/api/world/v1" : "https://example.invalid/v1/chat/completions",
      );
      const scene = !lite
        ? data.world
        : JSON.parse(site ? data.scene : data.messages.at(-1).content.split("\n")[1]);
      scenes.push(scene);
      const output = respond
        ? respond()
        : '@@reply {"en":"Answer ' + scenes.length + '","cn":"合成回答"}\n@@world\n[]';
      if (!lite) return new Response(JSON.stringify({ done: true, final: output }) + "\n");
      return Response.json(
        site
          ? { version: 1, output }
          : {
              choices: [{ finish_reason: "stop", message: { content: output } }],
            },
      );
    };
    async function send(text, id = connectionId) {
      queue.enqueue(text, undefined, false, undefined, g.replyTo, { connectionId: id });
      for (let i = 0; g.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(!g.active);
      return w.archive.at(-1);
    }

    assert.equal(quick(w, native, "Continue."), "play");

    // 1. Default single-turn mode: never sends prior conversation history or persisted archive.
    const first = await send("My favorite color is purple.");
    assert.equal(first.status, "chat");
    assert.deepEqual(scenes[0].conversation, []);
    assert.equal(queue.session.enabled, false);
    assert.equal(g.replyTo, undefined);

    const second = await send("What color?");
    assert.equal(second.status, "chat");
    assert.deepEqual(scenes[1].conversation, [], "Default single-turn must not send prior turns");
    assert.equal(queue.session.enabled, false);

    // Plain single-turn quote reply (without 「接着聊」) sends only replyTo, no extra history.
    const singleQuote = g.quote(second);
    g.replyTo = singleQuote;
    await send("Just asking.");
    assert.equal(g.replyTo, undefined);
    assert.deepEqual(scenes.at(-1).replyTo, singleQuote);
    assert.deepEqual(scenes.at(-1).conversation, []);
    assert.equal(queue.session.enabled, false);

    // Cancelling a reply after toggling 「接着聊」 before sending leaves no dangling session.
    const tempQuote = g.quote(w.archive.at(-1));
    g.replyTo = tempQuote;
    queue.toggleContinue(connectionId);
    assert.equal(queue.session.enabled, true);
    queue.cancelSeededSession(tempQuote);
    g.replyTo = undefined;
    assert.equal(queue.session.enabled, false);

    // 2. Opt-in 「接着聊」 from Guji's reply:
    //    Which color? -> click Reply -> enable 「接着聊」 -> Purple, please. -> Use that color for the roof.
    respond = () => '@@reply {"en":"Which color?","cn":"哪种颜色？"}\n@@world\n[]';
    const asked = await send("Paint Nest.");
    const askQuote = g.quote(asked);
    g.replyTo = askQuote;
    queue.toggleContinue(connectionId);
    assert.equal(queue.session.enabled, true);
    respond = () => '@@reply {"en":"Purple it is!","cn":"好的，紫色。"}\n@@world\n[]';
    await send("Purple, please.");
    assert.equal(g.replyTo, undefined);
    assert.deepEqual(scenes.at(-1).replyTo, askQuote);
    assert.deepEqual(scenes.at(-1).conversation, []);
    assert.equal(queue.session.turns.length, 2);

    g.selected = "house";
    g.selectionVersion++;
    respond = () =>
      '@@reply {"en":"Painted!","cn":"涂好了。"}\n@@world\n[{"op":"change","id":"house","data":{"color":"#b288ef"}}]';
    await send("Use that color for the roof.");
    assert.equal(w.entities.find((e) => e.id === "house").data.color, "#b288ef");
    if (site) {
      assert.deepEqual(scenes.at(-1).conversation, []);
      assert.equal(scenes.at(-1).replyTo?.original, "Paint Nest.");
      assert.equal(scenes.at(-1).replyTo?.request, "Purple, please.");
    } else {
      assert.equal(scenes.at(-1).conversation.length, 2);
      assert.equal(scenes.at(-1).conversation[1].request, "Purple, please.");
    }
    respond = undefined;

    // 3. Sliding window keeps up to 6 turns across object selection changes once 「接着聊」 is active.
    queue.newTopic();
    assert.equal(queue.session.enabled, true);
    assert.equal(queue.session.turns.length, 0);
    const startIdx = w.archive.length;
    const lines = [
      "My favorite color is purple.",
      "What color?",
      "Actually, green instead.",
      "Which one now?",
      "Tell me more.",
      "Continue.",
      "What about the sea?",
      "Why is the sky blue?",
    ];
    for (const [i, text] of lines.entries()) {
      if (i === 3) {
        g.selected = "guji";
        g.selectionVersion++;
      }
      const item = await send(text);
      assert.equal(item.status, "chat");
      assert.equal(g.replyTo, undefined);
      const scene = scenes.at(-1);
      assert.equal(scene.selected, i >= 3 ? "guji" : "house");
      const expected = w.archive
        .slice(startIdx, -1)
        .slice(-conversationLimit)
        .map(({ request, answer }) => ({ request, answer }));
      assert.deepEqual(scene.conversation, site ? [] : expected);
      assert(scene.conversation.length <= conversationLimit);
      if (lite) assert.deepEqual(scene.recent, []);
    }
    // After 8 total turns, the oldest turns slid out past the 6-turn window.
    assert.equal(queue.session.turns.length, conversationLimit);
    assert.equal(queue.session.turns[0].request, "Actually, green instead.");

    // Explicit quote reply while 「接着聊」 is active avoids duplicating the trailing turn.
    const quoted = g.quote(w.archive.at(-1));
    g.replyTo = quoted;
    await send("Can you explain more?");
    assert.equal(g.replyTo, undefined);
    assert.deepEqual(scenes.at(-1).replyTo, quoted);
    if (!site) {
      assert.equal(scenes.at(-1).conversation.length, conversationLimit - 1);
      assert.notDeepEqual(scenes.at(-1).conversation.at(-1), {
        request: quoted.request,
        answer: quoted.answer,
      });
    }

    // New topic clears the sliding window & isolates old events while keeping 「接着聊」 ready.
    queue.newTopic();
    assert.equal(queue.session.enabled, true);
    assert.equal(queue.session.turns.length, 0);
    await send("Why do stars twinkle?");
    assert.deepEqual(scenes.at(-1).conversation, []);
    assert.deepEqual(scenes.at(-1).recent, []);

    // Failed turns never enter the sliding window; retry preserves clean history.
    const beforeFail = queue.session.turns.length;
    fail = true;
    await send("What happened?");
    assert(g.failed);
    assert.equal(queue.session.turns.length, beforeFail);
    fail = false;
    await send("What happened?");
    assert.equal(queue.session.turns.length, beforeFail + 1);
    assert.equal(queue.session.turns.at(-1).request, "What happened?");

    // Ending 「接着聊」 returns to default single-turn mode.
    queue.endChat();
    assert.equal(queue.session.enabled, false);
    assert.equal(queue.session.turns.length, 0);
    await send("Back to single turn?");
    assert.deepEqual(scenes.at(-1).conversation, []);
    assert.equal(queue.session.turns.length, 0);

    await checkIntent(load, connectionId, scenes, (fn) => {
      respond = fn;
    }, site);
    await checkMemoryDialogue({
      load,
      connectionId,
      scenes,
      setRespond: (fn) => {
        respond = fn;
      },
      lite,
      site,
      ai,
    });
    respond = undefined;

    if (!lite) {
      const { studioStatus, requestRaw } = await load("bridge/protocol");
      assert.equal(typeof studioStatus, "function", "Bind follow-ups to this process");
      const controller = new AbortController();
      let instance = "a".repeat(32);
      let posts = 0;
      globalThis.fetch = async (url, init) => {
        if (url === "/status") {
          assert(!init.body);
          return Response.json({ creationInstance: instance });
        }
        assert.equal(url, "/imagine");
        assert.equal(init.headers["X-Guji-Instance"], "a".repeat(32));
        assert(!init.body.includes(instance));
        posts++;
        return new Response("", { status: 409 });
      };
      await studioStatus();
      const sendQuote = () =>
        requestRaw(w, native, "Why?", undefined, undefined, controller.signal, () => {}, [], undefined, quoted);
      await assert.rejects(sendQuote, /重新打开/);
      assert.equal(posts, 1);
      instance = "b".repeat(32);
      await assert.rejects(sendQuote, /重新打开/);
      assert.equal(posts, 1);
    }

    if (lite) {
      // Switching AI connection resets 「接着聊」 so prior turns never leak across providers.
      queue.toggleContinue(connectionId);
      await send("Remember this turn?");
      assert(queue.session.turns.length > 0);
      await ai.configure("https://example.invalid/v1", "other", "", false);
      queue.syncConnection(2);
      assert.equal(queue.session.enabled, false);
      assert.equal(queue.session.turns.length, 0);
      await send("Fresh start?", 2);
      assert.deepEqual(scenes.at(-1).conversation, []);
    }
  } finally {
    globalThis.fetch = original;
    await server.close();
  }
}
await check("production");
await check("lite");
await check("lite", true);
console.log("Dialogue: 6-turn sliding window, topic reset, provider isolation and retry passed.");
