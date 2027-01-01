// Exercise the queue, actual provider adapters and receipts with synthetic turns only.
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createServer } from "vite";
import { checkIntent } from "./check-intent.mjs";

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
    const { start, native } = await load("engine/library");
    const { edit } = await load("engine/changes");
    const { CreationQueue } = await load("engine/queue");
    const { dialogue, setDialogue } = await load("engine/dialogue");
    const { quick } = await load("bridge/fast");
    const ai = await load("bridge/browserAI");
    const lite = mode === "lite";
    const connectionId = lite ? 1 : undefined;
    if (site) await ai.enableSite();
    else if (lite) await ai.configure("https://example.invalid/v1", "mock", "", false);

    const w = start("unused-name", "island", 52);
    w.archive.push({ request: "unused-question", answer: "unused-answer", recording: "unused-clip" });
    const g = {
      w, library: native, recipes: [], queue: [], selected: "guji",
      repair: { resolveMatching() {} },
      notify() {}, toast() {}, warn() {}, draftText() {},
      cancelReply() { this.replyTo = undefined; },
      retain(_, quote) { assert(!dialogue(quote)); },
      quote({ request, answer, replyOnly }) {
        return { request, answer, original: replyOnly.original || request, selected: replyOnly.selected };
      },
      commit(work, title) { edit(w, native, work, title); },
    };
    const queue = new CreationQueue(g);
    const scenes = [];
    let fail = false;
    let respond;
    globalThis.fetch = async (url, { body }) => {
      if (fail) throw Error("simulated outage");
      const data = JSON.parse(body);
      if (lite) assert.doesNotMatch(body, /unused-|recording|"earlier"|connectionId/);
      assert.equal(url, !lite ? "/imagine" : site ? "/api/world/v1" : "https://example.invalid/v1/chat/completions");
      const scene = !lite ? data.world : JSON.parse(site ? data.scene : data.messages.at(-1).content.split("\n")[1]);
      scenes.push(scene);
      const output = respond
        ? respond()
        : '@@reply {"en":"Answer ' + scenes.length + '","cn":"合成回答"}\n@@world\n[]';
      if (!lite) return new Response(JSON.stringify({ done: true, final: output }) + "\n");
      return Response.json(site ? { version: 1, output } : {
        choices: [{ finish_reason: "stop", message: { content: output } }],
      });
    };
    async function send(text, id = connectionId) {
      queue.enqueue(text, undefined, false, undefined, g.replyTo, { connectionId: id });
      for (let i = 0; g.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(!g.active);
      return w.archive.at(-1);
    }
    assert.equal(quick(w, native, "Continue."), "play");
    const first = await send("My favorite color is purple.");
    assert.equal(first.status, "chat");
    assert.equal(scenes[0].conversation.length, lite ? 0 : 1);
    const startChat = () => {
      g.replyTo = g.quote(first);
      setDialogue(g.replyTo, true, connectionId);
    };
    startChat();
    const lines = ["What color?", "Actually, green instead.", "Which one now?", "Tell me more.", "Continue."];
    for (const [i, text] of lines.entries()) {
      const previous = g.replyTo;
      assert.equal(dialogue(previous).earlier.length, i);
      assert(!dialogue(structuredClone(previous)));
      const item = await send(text);
      assert.equal(item.status, "chat");
      assert.equal(item.answer, "Answer " + (i + 2));
      const scene = scenes.at(-1);
      assert.deepEqual(scene.replyTo, previous);
      assert.equal(scene.selected, "guji");
      assert.equal(scene.replyTo.original, first.request);
      assert.equal(scene.replyTo.request, lines[i - 1] ?? first.request);
      assert.deepEqual(scene.conversation, site ? [] : w.archive.slice(1, 1 + i).map(
        ({ request, answer }) => ({ request, answer }),
      ));
      if (lite) assert.deepEqual(scene.recent, []);
    }
    assert(!g.replyTo);
    await send("What is next?");
    assert(!scenes.at(-1).replyTo);
    assert.equal(scenes.at(-1).conversation.length, lite ? 0 : 5);
    startChat();
    await send("How about blue?");
    setDialogue(g.replyTo, false);
    await send("What now?");
    assert(!g.replyTo);
    if (lite) assert.deepEqual(scenes.at(-1).conversation, []);
    startChat();
    assert.equal((await send("Build a moon tower.")).status, "failed");
    assert(!g.replyTo);
    startChat();
    await send("Who chose purple?");
    const quote = g.replyTo;
    fail = true;
    await send("What happened?");
    assert(g.failed);
    assert.equal(dialogue(g.failed.replyTo).earlier.length, 1);
    fail = false;
    g.replyTo = g.failed.replyTo;
    await send("What happened?");
    assert.deepEqual(scenes.at(-1).replyTo, quote);
    assert.equal(dialogue(g.replyTo).earlier.length, 2);
    await checkIntent(load, connectionId, scenes, (fn) => { respond = fn; }, site);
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
          return Response.json({creationInstance:instance});
        }
        assert.equal(url,"/imagine");
        assert.equal(init.headers["X-Guji-Instance"],"a".repeat(32));
        assert(!init.body.includes(instance));
        posts++;
        return new Response("",{status:409});
      };
      await studioStatus();
      const sendQuote = () => requestRaw(w,native,"Why?",undefined,undefined,controller.signal,()=>{},[],undefined,quote);
      await assert.rejects(sendQuote,/重新打开/);
      assert.equal(posts,1);
      instance="b".repeat(32);
      await assert.rejects(sendQuote,/重新打开/);
      assert.equal(posts,1);
    }
    if (lite) {
      const count = scenes.length;
      await ai.configure("https://example.invalid/v1", "other", "", false);
      await send("What now?", 2);
      assert(!g.replyTo);
      assert.equal(scenes.length, count);
    }
  } finally {
    globalThis.fetch = original;
    await server.close();
  }
}
await check("production");
await check("lite");
await check("lite", true);
console.log("Dialogue: bounded follow-ups, opt-out, provider isolation and retry passed.");
