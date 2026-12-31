// Use the real browser bridge and simulator with synthetic inputs only.
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createServer } from "vite";
import { example } from "./protocol-examples.mjs";

globalThis.indexedDB = indexedDB;
const original = globalThis.fetch;
let count = 0;
globalThis.fetch = async () => {
  count++;
  throw Error("unexpected request");
};

async function check(enabled) {
  const server = await createServer({
    mode: "lite",
    define: { "import.meta.env.VITE_WORLD_SERVICE": JSON.stringify(enabled ? "v1" : "") },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const load = (path) => server.ssrLoadModule("/src/" + path + ".ts");
    const ai = await load("bridge/browserAI");
    assert.equal(ai.siteAvailable, enabled);
    await ai.restoreConnection();
    assert.equal(ai.getProfiles().length, 0);
    if (!enabled) {
      await assert.rejects(ai.enableSite());
      assert.equal(count, 0);
      return;
    }
    const { requestProposal } = await load("bridge/creation");
    const { parse, requestModelFix } = await load("bridge/protocol");
    const { start, native } = await load("engine/library");
    const { inspectWork, edit } = await load("engine/changes");
    const { attr, one } = await load("engine/types");
    const { advance } = await load("engine/rules");
    const { offers } = await load("engine/living/semantics");
    const world = start("unused-name", "blank", 6);
    world.archive.push({ request: "unused-history", recording: "unused-audio" });
    const signal = new AbortController().signal;
    const turn = (connectionId = 2, snapshot = world) =>
      requestProposal({
        connectionId,
        world: snapshot,
        library: native,
        text: "Build a night lamp.",
        signal,
        audio: "unused-audio",
        recipes: [],
        progress() {},
      });
    await assert.rejects(turn());
    await ai.configure("https://example.invalid/v1", "custom", "unused-secret", false);
    await ai.enableSite();
    assert(ai.permitted(2));
    assert.equal(count, 0);
    let sent;
    const output = [
      '@@reply {"en":"A night lamp.","cn":"夜灯"}',
      '@@blueprint {"kind":"nightLamp","title":"夜灯","en":"Night lamp","template":"lamp","defaults":{"provides":"light"}}',
      "@@world",
      JSON.stringify([
        { op: "create", kind: "nightLamp", id: "porch" },
        {
          op: "relate",
          id: "afterDark",
          control: {
            to: "porch.lit",
            value: true,
            mode: "while",
            when: [{ read: "sky.night", op: "eq", value: true }],
          },
        },
      ]),
    ].join("\n");
    let response = { version: 1, output };
    globalThis.fetch = async (url, init) => {
      count++;
      assert.equal(url, "/api/world/v1");
      assert.equal(init.mode, "same-origin");
      assert.equal(init.credentials, "omit");
      assert.equal(init.redirect, "error");
      assert.deepEqual(init.headers, { "Content-Type": "application/json" });
      assert.doesNotMatch(init.body, /unused-|systemPrompt/);
      sent = JSON.parse(init.body);
      return Response.json(response);
    };
    const initial = structuredClone(world);
    const work = parse(await turn());
    assert.deepEqual(parse(example("先跑一个回合", "text")), work);
    assert.deepEqual(example("法则协议"), work.ops[1]);
    assert.deepEqual(Object.keys(sent).sort(), ["kind", "scene", "text", "version"]);
    assert.equal(sent.version, 1);
    assert.equal(sent.kind, "create");
    assert.equal(sent.text, "Build a night lamp.");
    assert(Array.isArray(JSON.parse(sent.scene).entities));
    assert(!one(world, "porch")); // A reply by itself has no effect.
    const lib = inspectWork(work, native);
    edit(world, lib, work, sent.text);
    const lamp = one(world, "porch");
    assert(offers(lamp, "light"));
    world.minute = 1320;
    advance(world, lib, []);
    assert.equal(attr(lamp, "lit"), true);
    assert.equal(world.programs[0].count, 1);
    world.minute = 720;
    advance(world, lib, []);
    assert(!attr(lamp, "lit"));
    assert.throws(() => edit(structuredClone(world), lib, work, sent.text));
    await requestModelFix(2, "fix", { models: [] }, signal);
    assert.deepEqual(JSON.parse(sent.scene), { repair: { models: [] } });
    response = { version: 1, output: '{"natural":"Hello!"}' };
    assert.equal((await ai.studyEnglish(2, "translate", "{}", signal)).natural, "Hello!");
    assert.deepEqual(sent, { version: 1, kind: "study", mode: "translate", input: "{}" });
    for (const bad of [{ version: 2, output }, { version: 1, output: "" }, { output }]) {
      response = bad;
      await assert.rejects(turn());
    }
    const n = count;
    await ai.switchProfile(ai.getProfiles()[0].uid);
    await assert.rejects(turn());
    assert.equal(count, n);
    // The binding changes, the resulting world must not. Exercise both a
    // simulated custom endpoint and the same data decoded entirely offline.
    globalThis.fetch = async (url, init) => {
      count++;
      assert.equal(url, "https://example.invalid/v1/chat/completions");
      assert.doesNotMatch(init.body, /unused-audio|unused-history|unused-name/);
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: output } }] });
    };
    for (const proposal of [parse(await turn(3, initial)), parse(output)]) {
      const copy = structuredClone(initial);
      const library = inspectWork(proposal, native);
      edit(copy, library, proposal, "Build a night lamp.");
      for (const minute of [1320, 720]) {
        copy.minute = minute;
        advance(copy, library, []);
      }
      assert.deepEqual(copy, world);
    }
    assert.equal(count, n + 1);
    await ai.restoreConnection();
    assert.equal(ai.getProfiles().length, 0);
  } finally {
    await server.close();
  }
}
try {
  await check(false);
  await check(true);
  console.log("World service v1: opt-in, privacy, proposals, settlement and stale requests passed.");
} finally {
  globalThis.fetch = original;
}
