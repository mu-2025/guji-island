// Run only against a fake provider. Never use browser profiles or real credentials here.
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createServer } from "vite";

globalThis.indexedDB = indexedDB;
const legacy = new Map([
  ["genesis-cn", "1"],
  ["genesis-voice-player", "on"],
  ["genesis-reader-player", "warm"],
  ["genesis-saved-player", '[{"text":"hello","meaning":"你好","line":"Hello!"}]'],
]);
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (key) => legacy.get(key) ?? null },
});
const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const { configure, disconnect, permitted, restoreConnection } =
    await server.ssrLoadModule("/src/bridge/browserAI.ts");
  const { readSetting, writeSetting } = await server.ssrLoadModule("/src/engine/settings.ts");
  assert.equal(await readSetting("chinese"), true);
  assert.equal(await readSetting("keepVoice"), true);
  assert.equal(await readSetting("tone"), "warm");
  assert.equal((await readSetting("phrases"))[0].text, "hello");
  await writeSetting("chinese", false);
  assert.equal(await readSetting("chinese"), false);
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
    await assert.rejects(configure(endpoint, "sample", "", true));
  }
  const turn = () => browserTurn(1, world, library, "Hello", undefined, new AbortController().signal);
  await assert.rejects(turn());
  await configure("https://example.invalid/v1", "sample", "test-only-value", false);
  assert.equal(await readSetting("ai"), undefined);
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
  await disconnect();
  assert(!permitted(1));
  await configure("https://second.invalid/v1", "sample", "", false);
  await assert.rejects(turn());
  assert.equal(calls, 1);
  const { providers } = await server.ssrLoadModule("/src/bridge/aiProviders.ts");
  for (const [index, provider] of providers.entries()) {
    await disconnect();
    await configure(provider.endpoint, provider.model, "fake-key-" + index, false);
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
  await disconnect();
  // Simulate a new page from the same profile. Restoring must never contact a provider.
  const before = calls;
  const id = providers.length + 3;
  await configure("https://example.invalid/v1", "saved-model", "test-only-value", true);
  const record = await readSetting("ai");
  assert.equal(record.key.extractable, false);
  assert.doesNotMatch(JSON.stringify(record), /test-only-value|saved-model/);
  await restoreConnection();
  assert(!permitted(id));
  assert(permitted(id + 1));
  assert.equal(calls, before);
  await browserTurn(id + 1, world, library, "Hello", undefined, new AbortController().signal);
  assert.equal(body.url, "https://example.invalid/v1/chat/completions");
  assert.equal(body.options.headers.Authorization, "Bearer test-only-value");
  assert.equal(JSON.parse(body.options.body).model, "saved-model");
  await disconnect();
  await restoreConnection();
  assert.equal(await readSetting("ai"), undefined);
  assert(!permitted(id + 1));
  assert.equal(await readSetting("chinese"), false);
  assert.equal(await readSetting("tone"), "warm");
  // A temporary connection may coexist with credentials saved by another tab.
  await writeSetting("ai", record);
  await configure("https://temporary.invalid/v1", "temporary", "", false);
  assert(permitted(id + 2));
  await disconnect();
  assert.equal(await readSetting("ai"), undefined);
  await restoreConnection();
  assert(!permitted(id + 3));
  new Uint8Array(record.ciphertext)[0] ^= 1;
  await writeSetting("ai", record);
  await restoreConnection();
  assert(!permitted(id + 3));
  assert.equal(calls, before + 1);
  console.log(
    "Browser AI: settings migration, encrypted restore, clear, consent and stale queue checks passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
