// Run only against a fake provider. Never use browser profiles or real credentials here.
import assert from "node:assert/strict";
import { createServer } from "vite";
const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const { configure, disconnect, permitted } = await server.ssrLoadModule("/src/bridge/browserAI.ts");
  const { browserTurn, parse } = await server.ssrLoadModule("/src/bridge/protocol.ts");
  const { start, native } = await server.ssrLoadModule("/src/engine/library.ts");
  const world = start("private-world", "island", 42);
  world.history.push({ title: "private-event" });
  world.archive.push({
    request: "private-request",
    answer: "private-answer",
    recording: "private-recording",
  });
  const library = { ...native, other: { ...native.guji, kind: "other", title: "private-asset" } };
  let calls = 0;
  let body;
  globalThis.fetch = async (url, options) => {
    calls++;
    body = { url, options };
    return Response.json({
      choices: [
        { finish_reason: "stop", message: { content: '@@reply {"en":"Hi","cn":"你好"}\n@@world\n[]' } },
      ],
    });
  };
  for (const endpoint of [
    "http://example.invalid/v1",
    "https://user:pass@example.invalid/v1",
    "https://example.invalid/v1?key=invalid",
    "https://example.invalid/v1#fragment",
  ]) {
    assert.throws(() => configure(endpoint, "sample", ""));
  }
  const turn = () => browserTurn(1, world, library, "Hello", undefined, new AbortController().signal);
  await assert.rejects(turn());
  configure("https://example.invalid/v1", "sample", "test-only-value");
  assert(permitted(1));
  assert.equal(calls, 0);
  assert.equal(parse(await turn()).en, "Hi");
  assert.equal(body.url, "https://example.invalid/v1/chat/completions");
  assert.equal(body.options.credentials, "omit");
  assert.equal(body.options.redirect, "error");
  assert.equal(body.options.headers.Authorization, "Bearer test-only-value");
  assert(!("thinking" in JSON.parse(body.options.body)));
  assert.doesNotMatch(
    body.options.body,
    /private-(?:world|request|event|answer|asset|recording)|test-only-value/,
  );
  disconnect();
  assert(!permitted(1));
  configure("https://second.invalid/v1", "sample", "");
  await assert.rejects(turn());
  assert.equal(calls, 1);
  const { providers } = await server.ssrLoadModule("/src/bridge/aiProviders.ts");
  for (const [index, provider] of providers.entries()) {
    disconnect();
    configure(provider.endpoint, provider.model, "fake-key-" + index);
    assert.equal(calls, 1 + index);
    await browserTurn(index + 3, world, library, "Hello", undefined, new AbortController().signal);
    assert.equal(body.url, provider.endpoint);
    assert.equal(body.options.headers.Authorization, "Bearer fake-key-" + index);
    const payload = JSON.parse(body.options.body);
    assert.equal(payload.model, provider.model);
    if (provider.name === "DeepSeek") assert.deepEqual(payload.thinking, { type: "disabled" });
    else assert(!("thinking" in payload));
    assert.doesNotMatch(body.options.body, /fake-key-/);
  }
  disconnect();
  console.log(
    "Browser AI: consent boundary, endpoint validation, private context and stale queue checks passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
