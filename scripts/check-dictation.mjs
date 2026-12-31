import assert from "node:assert/strict";
import { createServer } from "vite";

const original = globalThis.fetch;
globalThis.window = { AudioContext: class {} };
Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia() {} } });
async function verify(mode, enabled) {
  const server = await createServer({
    mode, define: { "import.meta.env.VITE_ASR_SERVICE": JSON.stringify(enabled ? "v1" : "") },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: "custom", optimizeDeps: { noDiscovery: true },
  });
  try {
    const asr = await server.ssrLoadModule("/src/bridge/dictation.ts");
    const signal = new AbortController().signal;
    const slot = crypto.randomUUID();
    let providers = [{ id: "one", name: "测试一" }, { id: "two", name: "测试二" }];
    const calls = [];
    globalThis.fetch = async (path, init) => {
      calls.push(path);
      assert.equal(init.mode, "same-origin");
      assert.equal(init.redirect, "error");
      assert.equal(init.credentials, "omit");
      if (!init.method) return Response.json({ providers });
      assert.equal(init.headers["X-Genesis"], mode === "lite" ? undefined : "world-v1");
      if (!init.body) {
        assert.equal(init.headers["X-Island-Dictation"], "check");
        return new Response(null, { status: 204, headers: { "X-Speech-Slot": slot } });
      }
      assert.equal(init.headers["X-Island-Dictation"], slot);
      return Response.json({ text: "Make it rain." });
    };
    const list = await asr.discover(signal);
    if (!enabled && mode === "lite") {
      assert.deepEqual(list, []);
      assert.deepEqual(calls, []);
      return;
    }
    assert.deepEqual(list, providers);
    const [a, b] = list;
    assert.equal(await asr.reserveSpeech(a, signal), undefined);
    asr.choose(a);
    const ticket = await asr.reserveSpeech(a, signal);
    const pcm = new Uint8Array(6400);
    asr.choose(b);
    await assert.rejects(asr.transcribe(ticket, pcm, signal));
    const next = await asr.reserveSpeech(b, signal);
    assert.equal(await asr.transcribe(next, pcm, signal), "Make it rain.");
    assert.deepEqual(calls, ["/api/asr/v1", "/api/asr/v1/one", "/api/asr/v1/two", "/api/asr/v1/two"]);
    for (const invalid of [[a, a], [{ ...a, id: "../evil" }], [asr.browser], [asr.whisper], [null]]) {
      providers = invalid;
      assert.deepEqual(await asr.discover(signal), []);
    }
    globalThis.fetch = async () => new Response(null, { status: 503 });
    assert.deepEqual(await asr.discover(signal), []);
    assert.equal(await asr.reserveSpeech(b, signal), undefined);
    await assert.rejects(asr.transcribe(next, pcm, signal));
  } finally {
    globalThis.fetch = original;
    await server.close();
  }
}
await verify("lite", false);
await verify("lite", true);
await verify("production", false);
console.log("Dictation: opt-in discovery, local adapters, consent and destination binding passed.");
