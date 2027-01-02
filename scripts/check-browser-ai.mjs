// Run only against a fake provider. Never use browser profiles or real credentials here.
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createServer } from "vite";

globalThis.indexedDB = indexedDB;
globalThis.location = new URL("http://127.0.0.1:8787/");
const legacy = new Map([
  ["genesis-cn", "1"],
  ["genesis-voice-player", "on"],
  ["genesis-reader-player", "warm"],
  ["genesis-saved-player", '[{"text":"hello","meaning":"你好","line":"Hello!"}]'],
]);
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (key) => legacy.get(key) ?? null },
});
const createBrowser = (access, site) =>
  createServer({
    mode: "lite",
    define: {
      "import.meta.env.VITE_AI_ACCESS": JSON.stringify(access),
      "import.meta.env.VITE_WORLD_SERVICE": JSON.stringify(site),
    },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
  });
const server = await createBrowser("", "");
const original = globalThis.fetch;
try {
  const {
    configure,
    listModels,
    disconnect,
    permitted,
    restoreConnection,
    pairCodex,
    switchProfile,
    removeProfile,
    getProfiles,
    getTokenUsage,
    resetTokenUsage,
  } = await server.ssrLoadModule("/src/bridge/browserAI.ts");
  const { translate, ideas, revise } = await server.ssrLoadModule("/src/bridge/english.ts");
  const { readSetting, writeSetting } = await server.ssrLoadModule("/src/engine/settings.ts");
  assert.equal(await readSetting("chinese"), true);
  assert.equal(await readSetting("keepVoice"), true);
  assert.equal(await readSetting("tone"), "warm");
  assert.equal((await readSetting("phrases"))[0].text, "hello");
  await writeSetting("chinese", false);
  assert.equal(await readSetting("chinese"), false);
  const { browserTurn, context, parse, requestModelFix } =
    await server.ssrLoadModule("/src/bridge/protocol.ts");
  const { start, make, native } = await server.ssrLoadModule("/src/engine/library.ts");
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
    if (url.startsWith("https://denied.invalid/")) return new Response(null, { status: 401 });
    if (url.startsWith("https://unsupported.invalid/"))
      return new Response(null, { status: 404 });
    if (url.startsWith("https://broken.invalid/")) return Response.json({ data: [] });
    if (url.startsWith("https://large.invalid/")) return new Response("x".repeat(2000001));
    if (url.startsWith("https://invalid.invalid/")) return new Response("not json");
    if (url.startsWith("https://many.invalid/"))
      return Response.json({ models: Array.from({ length: 1100 }, (_, i) => "model-" + i) });
    if (url.startsWith("https://unsafe.invalid/"))
      return Response.json({ models: ["safe", "test-only-value", "bad\nname", "bad\u202ename"] });
    if (url.endsWith("/models"))
      return Response.json({
        data: [{ id: "zeta" }, { id: "alpha" }, { id: "alpha" }, { id: "" }, {}],
      });
    if (url === "https://api.anthropic.com/v1/messages")
      return Response.json({
        stop_reason: "end_turn",
        content: [{ type: "text", text: '@@reply {"en":"Hi","cn":"你好"}' }],
      });
    return Response.json({
      choices: [
        {
          finish_reason: "stop",
          message: { content: '@@reply {"en":"Hi","cn":"你好"}\n@@world\n[]' },
        },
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
  await assert.rejects(requestModelFix(1, "Repair", { models: [] }, new AbortController().signal));
  assert.equal(calls, 1);
  const { providers } = await server.ssrLoadModule("/src/bridge/aiProviders.ts");
  assert.deepEqual(
    providers.map((p) => p.name),
    ["OpenAI", "Claude", "Gemini", "DeepSeek", "Kimi", "智谱"],
  );
  for (const [index, provider] of providers.entries()) {
    assert(provider.models.length >= 2 && provider.models.every(Boolean));
    await disconnect();
    await configure(provider.endpoint, provider.models[0], "fake-key-" + index, false);
    assert.equal(calls, 1 + index);
    await browserTurn(index + 3, world, library, "Hello", undefined, new AbortController().signal);
    assert.equal(body.url, provider.endpoint);
    const payload = JSON.parse(body.options.body);
    if (provider.name === "Claude") {
      assert.equal(body.options.headers["x-api-key"], "fake-key-" + index);
      assert.equal(body.options.headers.Authorization, undefined);
      assert.equal(payload.messages[0].role, "user");
      assert(Array.isArray(payload.system) && payload.system.length === 1);
      assert.equal(payload.system[0].type, "text");
      assert(payload.system[0].text.length > 1000);
      assert.deepEqual(payload.system[0].cache_control, { type: "ephemeral" });
    } else {
      assert.equal(body.options.headers.Authorization, "Bearer fake-key-" + index);
      assert.equal(payload.system, undefined);
      assert.equal(payload.messages[0].role, "system");
      assert.equal(typeof payload.messages[0].content, "string");
    }
    assert.equal(payload.model, provider.models[0]);
    if (provider.name === "DeepSeek") assert.deepEqual(payload.thinking, { type: "disabled" });
    else assert(!("thinking" in payload));
    assert.doesNotMatch(body.options.body, /fake-key-/);
  }
  await disconnect();
  assert.deepEqual(await listModels("https://example.invalid/v1", "test-only-value"), [
    "alpha",
    "zeta",
  ]);
  assert.equal(body.url, "https://example.invalid/v1/models");
  assert.equal(body.options.method, "GET");
  assert.equal(body.options.body, undefined);
  assert.equal(body.options.cache, "no-store");
  assert.equal(body.options.referrerPolicy, "no-referrer");
  assert.equal(body.options.credentials, "omit");
  assert.equal(body.options.redirect, "error");
  assert.equal(body.options.headers.Authorization, "Bearer test-only-value");
  assert.deepEqual(
    await listModels("https://example.invalid/v1/chat/completions", ""),
    ["alpha", "zeta"],
  );
  assert.equal(body.url, "https://example.invalid/v1/models");
  assert.equal(body.options.headers.Authorization, undefined);
  // The list address follows the filled URL: /v1/models beside /v1, /models
  // beside a bare /chat/completions, and either form may be pasted directly.
  assert.deepEqual(await listModels("https://example.invalid/v1/models", ""), ["alpha", "zeta"]);
  assert.equal(body.url, "https://example.invalid/v1/models");
  assert.deepEqual(await listModels("https://example.invalid/chat/completions", ""), [
    "alpha",
    "zeta",
  ]);
  assert.equal(body.url, "https://example.invalid/models");
  assert.deepEqual(await listModels("https://example.invalid/models", ""), ["alpha", "zeta"]);
  assert.equal(body.url, "https://example.invalid/models");
  assert.deepEqual(await listModels("https://api.anthropic.com/v1/messages", "fake-key"), [
    "alpha",
    "zeta",
  ]);
  assert.equal(body.url, "https://api.anthropic.com/v1/models");
  assert.equal(body.options.headers["x-api-key"], "fake-key");
  assert.equal(body.options.headers.Authorization, undefined);
  await assert.rejects(listModels("https://denied.invalid/v1", "fake-key"), /授权失败/);
  await assert.rejects(listModels("https://unsupported.invalid/v1", ""), /不支持获取模型列表/);
  await assert.rejects(listModels("https://broken.invalid/v1", ""), /没有返回可用模型/);
  await assert.rejects(listModels("https://large.invalid/v1", ""), /过大/);
  await assert.rejects(listModels("https://invalid.invalid/v1", ""), /格式/);
  assert.equal((await listModels("https://many.invalid/v1", "")).length, 1000);
  assert.deepEqual(await listModels("https://unsafe.invalid/v1", "test-only-value"), ["safe"]);
  const mock = globalThis.fetch;
  const urls = [
    "https://api.openai.com/v1/models",
    "https://api.anthropic.com/v1/models",
    "https://generativelanguage.googleapis.com/v1beta/openai/models",
    "https://api.deepseek.com/models",
    "https://api.moonshot.cn/v1/models",
    "https://open.bigmodel.cn/api/paas/v4/models",
  ];
  for (const [index, provider] of providers.entries()) {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, urls[index]);
      assert.equal(options.method, "GET");
      assert.equal(options.redirect, "error");
      assert.equal(options.credentials, "omit");
      assert.equal(options.cache, "no-store");
      assert.equal(options.body, undefined);
      assert.equal(options.headers.Authorization, index === 1 ? undefined : "Bearer synthetic-key");
      assert.equal(options.headers["x-api-key"], index === 1 ? "synthetic-key" : undefined);
      return Response.json(
        index === 2
          ? {
              models: [
                { name: "models/alpha", supportedGenerationMethods: ["generateContent"] },
                { name: "models/ignore", supportedGenerationMethods: ["embedContent"] },
                { id: "models/zeta", created: 99 },
              ],
            }
          : {
              data: [
                { id: "alpha", created: 50 },
                { id: "zeta", created_at: "2026-01-01T00:00:00Z" },
                { id: "zeta" },
                { id: "gpt-image-1" },
                { id: "retired", lifecycle: "retired" },
                { id: "text-embedding-1" },
                { id: "whisper-1" },
                { id: "synthetic-key" },
                null,
              ],
            },
      );
    };
    assert.deepEqual(await listModels(provider.endpoint, "synthetic-key"), ["zeta", "alpha"]);
  }
  const pages = [];
  globalThis.fetch = async (url) => {
    pages.push(url);
    return Response.json({ has_more: true, last_id: "page-two", next: "https://unsafe.invalid/",
      data: pages.length === 1 ? [{id:"old", created: 12}] : [{id:"new", created: 1800000000000}] });
  };
  assert.deepEqual(await listModels(providers[1].endpoint, "synthetic", "", undefined,
    new Map([["extra", Date.parse("2026-01-01")], ["old",0]])), ["new","extra","old"]);
  assert.deepEqual(pages, [urls[1],urls[1]+"?after_id=page-two"]);
  const { readFile } = await import("node:fs/promises");
  const directory = JSON.parse(await readFile("src/bridge/ai-models.json", "utf8"));
  assert.deepEqual(Object.keys(directory), providers.map(p=>p.name));
  for (const p of providers) {
    assert(p.models.every(id=>directory[p.name][id]));
    const dates = Object.values(directory[p.name]);
    assert.deepEqual(dates, [...dates].sort().reverse());
    assert(dates.every(date => Number.isFinite(Date.parse(date))));
  }
  globalThis.fetch = mock;
  const validCalls = calls;
  for (const address of [
    "http://example.invalid/v1",
    "https://user:pass@example.invalid/v1",
    "https://example.invalid/v1?key=invalid",
    "https://example.invalid/models#fragment",
  ]) await assert.rejects(listModels(address, "test-only-value"));
  assert.equal(calls, validCalls);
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
  await disconnect();
  const legacyIv = crypto.getRandomValues(new Uint8Array(12));
  const legacyData = new TextEncoder().encode(
    JSON.stringify({
      endpoint: "https://example.invalid/v1",
      model: "original",
      key: "legacy-only",
    }),
  );
  await writeSetting("ai", {
    version: 1,
    key: record.key,
    iv: legacyIv,
    ciphertext: await crypto.subtle.encrypt({ name: "AES-GCM", iv: legacyIv }, record.key, legacyData),
  });
  await restoreConnection();
  assert(permitted(id + 3));
  await configure("https://second.invalid/v1", "second", "second-only", true);
  const reuse = getProfiles()[1].uid;
  const beforeReuse = calls;
  await assert.rejects(listModels("https://other.invalid/v1", "", reuse), /原配置已变化/);
  await assert.rejects(listModels("https://second.invalid/other/v1", "", reuse), /原配置已变化/);
  assert.equal(calls, beforeReuse);
  await listModels("https://second.invalid/v1/models", "", reuse);
  assert.equal(body.url, "https://second.invalid/v1/models");
  assert.equal(body.options.headers.Authorization, "Bearer second-only");
  await assert.rejects(configure("https://other.invalid/v1", "third", "", true, reuse));
  await configure("https://second.invalid/v1/chat/completions", "third", "", true, reuse);
  await restoreConnection();
  assert.equal((await readSetting("ai")).version, 2);
  const list = getProfiles();
  assert.deepEqual(
    list.map((p) => p.model),
    ["original", "second", "third"],
  );
  assert(!list.some((p) => "key" in p));
  await switchProfile(list[0].uid);
  assert(!permitted(id + 6));
  await browserTurn(id + 7, world, library, "Hello", undefined, new AbortController().signal);
  assert.equal(body.options.headers.Authorization, "Bearer legacy-only");
  await removeProfile(list[0].uid);
  await restoreConnection();
  assert(!permitted(id + 8));
  assert.equal(getProfiles().length, 2);
  await switchProfile(getProfiles()[1].uid);
  await switchProfile();
  await restoreConnection();
  assert(!permitted(id + 9));
  globalThis.fetch = async (url, options) => {
    assert.equal(options.redirect, "error");
    if (url.endsWith("/pair")) return Response.json({ session: "x".repeat(43), model: "local" });
    if (url === "http://127.0.0.1:4399/study") {
      assert.deepEqual(JSON.parse(options.body), {
        mode: "translate",
        input: JSON.stringify({ text: "下雨" }),
      });
      assert.equal(options.headers.Authorization, "Bearer " + "x".repeat(43));
      return Response.json({ output: '{"natural":"Make it rain."}' });
    }
    assert.equal(url, "http://127.0.0.1:4399/create");
    assert.equal(options.headers.Authorization, "Bearer " + "x".repeat(43));
    assert.deepEqual(Object.keys(JSON.parse(options.body)), ["text", "scene"]);
    return Response.json({ output: '@@reply {"en":"Hi","cn":"你好"}' });
  };
  assert((await server.ssrLoadModule("/src/bridge/browserAI.ts")).subscriptionAvailable);
  await pairCodex("synthetic");
  await browserTurn(id + 9, world, library, "Hello", undefined, new AbortController().signal);
  const signal = new AbortController().signal;
  assert.equal(await translate("下雨", signal, id + 9), "Make it rain.");
  await restoreConnection();
  assert.equal(getProfiles().length, 2);
  assert(!permitted(id + 10));
  await disconnect();
  let count = 0;
  let reply = '{"natural":"Make it rain."}';
  globalThis.fetch = async (url, options) => {
    count++;
    const payload = JSON.parse(options.body);
    body = { url, payload, input: JSON.parse(payload.messages.at(-1).content) };
    assert.doesNotMatch(options.body, /WORLD SNAPSHOT|private-|editableModels|director|test-only-value/);
    return Response.json(
      payload.system
        ? { stop_reason: "end_turn", content: [{ type: "text", text: reply }] }
        : { choices: [{ finish_reason: "stop", message: { content: reply } }] },
    );
  };
  await assert.rejects(translate("下雨", signal));
  await assert.rejects(ideas(world, library, "guji", signal, id + 9));
  assert.equal(count, 0);
  const active = id + 10;
  await configure("https://example.invalid/v1", "study-only", "test-only-value", false);
  assert.equal(count, 0);
  assert.equal(await translate("下雨", signal, active), "Make it rain.");
  assert.deepEqual(body.input, { text: "下雨" });
  assert.equal(body.payload.model, "study-only");
  reply = JSON.stringify({ ideas: [null, { en: "Can Guji jump?", cn: "咕叽会跳吗？" }] });
  assert.equal((await ideas(world, library, "guji", signal, active))[0].en, "Can Guji jump?");
  assert.equal(body.input.selected.length, 1);
  assert.equal(body.input.selected[0][0], "Guji");
  assert.deepEqual(Object.keys(body.input).sort(), ["focus", "selected", "time", "weather"]);
  const entry = { request: "Wind please.", answer: "A breeze!", recording: "private-clip" };
  reply = JSON.stringify({
    natural: "Could you make it windy?",
    chunks: [
      { text: "Could you", meaning: "可以吗" },
      { text: "absent", meaning: "遗漏" },
    ],
  });
  const coach = await revise(entry, signal, active);
  assert.equal(coach.chunks.length, 1);
  assert.deepEqual(body.input, { request: entry.request, reply: entry.answer });
  for (const unsafe of [
    { natural: "I changed the tree." },
    { natural: "Why that color?", chunks: [{ text: "color", meaning: "我已删除了小树。" }] },
  ]) {
    reply = JSON.stringify(unsafe);
    await assert.rejects(revise(entry, signal, active));
  }
  for (const invalid of ["not JSON", "null", '{"natural":"中文"}', "@@world\n[]"]) {
    reply = invalid;
    await assert.rejects(translate("下雨", signal, active));
  }
  const claude = providers.find((p) => p.name === "Claude");
  await configure(claude.endpoint, claude.models[0], "synthetic", false);
  reply = '```json\n{"natural":"Make it rain."}\n```';
  assert.equal(await translate("下雨", signal, active + 1), "Make it rain.");
  assert.equal(body.url, claude.endpoint);
  assert.equal(body.payload.model, claude.models[0]);
  assert.deepEqual(body.payload.system, [
    { type: "text", text: body.payload.system[0].text, cache_control: { type: "ephemeral" } },
  ]);
  assert.match(body.payload.system[0].text, /Translate/);
  const previous = count;
  await assert.rejects(translate("下雨", signal, active));
  await assert.rejects(translate("下雨", AbortSignal.abort(), active + 1));
  assert.equal(count, previous);
  let inFlight;
  globalThis.fetch = async (_, options) => {
    inFlight = options.signal;
    return new Promise((_, reject) => options.signal.addEventListener("abort", () => reject(Error())));
  };
  const lookup = new AbortController();
  const listing = assert.rejects(listModels("https://example.invalid/v1", "", "", lookup.signal));
  lookup.abort();
  assert(inFlight.aborted);
  await listing;
  const pending = translate("下雨", signal, active + 1);
  const rejected = assert.rejects(pending, /配置已变更/);
  await switchProfile();
  assert(inFlight.aborted);
  await rejected;
  await disconnect();
  // A legacy keyless entry can still be deleted. It cannot be resumed on the website.
  await configure(providers[0].endpoint, "saved", "synthetic-key", true);
  await configure("https://example.invalid/v1", "legacy", "", true);
  globalThis.fetch = async () => {
    calls++;
    throw Error("unexpected network request");
  };
  const initial = calls;
  for (const [access, site, url] of [
    ["key", "", "https://guji-island.online/"],
    ["key", "v1", "http://127.0.0.1:8787/"],
    ["", "", "https://example.invalid/"],
    ["", "v1", "http://127.0.0.1:8787/"],
  ]) {
    globalThis.location = new URL(url + "?subscription=1");
    const build = await createBrowser(access, site);
    try {
      const ai = await build.ssrLoadModule("/src/bridge/browserAI.ts");
      assert.equal(ai.subscriptionAvailable, false);
      await assert.rejects(ai.pairCodex("synthetic"), /离线版/);
      if (access === "key") {
        assert.equal(ai.siteAvailable, false);
        await assert.rejects(ai.enableSite());
        await assert.rejects(ai.configure(providers[0].endpoint, "manual", "", false), /密钥/);
        await assert.rejects(ai.listModels(providers[0].endpoint, ""), /密钥/);
        await ai.restoreConnection();
        const [saved, legacy] = ai.getProfiles();
        assert(saved.available && !legacy.available);
        assert(!ai.permitted(1));
        await assert.rejects(ai.switchProfile(legacy.uid), /密钥/);
        await ai.switchProfile(saved.uid);
        assert(ai.permitted(1));
        await ai.switchProfile();
      }
      assert.equal(calls, initial);
    } finally {
      await build.close();
    }
  }
  await disconnect();
  {
    // Verify cross-turn static JSON prefix (ecology + 12 native species) and entity micro-slimming.
    const whaleSpec = {
      kind: "glass_whale",
      title: "琉璃鲸",
      en: "Blue glass whale",
      role: "object",
      radius: 1.1,
      height: 1.4,
      tags: ["whale", "glass", "ocean"],
      aliases: ["leviathan"],
      defaults: { y: 2.6 },
      source: "const body = new THREE.Group(); root.add(body); return { update() {} };",
    };
    const islandA = start("demo", "island", 12345);
    const islandB = structuredClone(islandA);
    islandB.minute = 1385;
    islandB.env.weather = "rain";
    islandB.entities[0].x = -2.3456;
    const libWithWhale = { ...native, glass_whale: whaleSpec };
    make(islandB, whaleSpec, 1.2345, -2.6789, { id: "whale_1", name: "Splash" });
    const sceneA = context(islandA, native, undefined, "What color is the roof?", [], { readOnly: true });
    const sceneB = context(islandB, libWithWhale, "guji", "Why is Guji sleepy?", [], { readOnly: true });
    assert.deepEqual(Object.keys(sceneA).slice(0, 3), ["ecology", "library", "mode"]);
    const jsonA = JSON.stringify(sceneA);
    const jsonB = JSON.stringify(sceneB);
    let shared = 0;
    while (shared < jsonA.length && jsonA[shared] === jsonB[shared]) shared++;
    const prefix = jsonA.slice(0, shared);
    assert(shared > 2800, "Expected >2.8KB shared static scene prefix, got " + shared);
    assert.equal(jsonA[shared], "]");
    assert(jsonB.slice(shared).startsWith(',{"kind":"glass_whale"'));
    assert(prefix.startsWith('{"ecology":{'));
    for (const kind of Object.keys(native)) assert(prefix.includes('"kind":"' + kind + '"'), kind);
    const cottage = sceneA.entities.find((e) => e.kind === "cottage");
    assert.equal(cottage.d.color, "#ef7846");
    assert.equal(typeof cottage.d.yaw, "number");
    assert.equal(typeof cottage.born, "number");
    assert.deepEqual(cottage.offers, ["shelter", "rest"]);
    assert(!("size" in cottage.d));
    const whaleEntity = sceneB.entities.find((e) => e.id === "whale_1");
    assert(!("offers" in whaleEntity));
    const grove = sceneA.entities.find((e) => e.kind === "grove" && e.name === "Maple");
    assert.equal(grove.d.size, 0.86);
    assert(Array.isArray(grove.offers) && grove.offers.includes("food"));
    for (const e of sceneB.entities) {
      assert.equal(e.x, +e.x.toFixed(2));
      assert.equal(e.z, +e.z.toFixed(2));
    }

    // Verify dual-custom species target switching across consecutive pronoun/ellipsis follow-ups
    // and strict topic isolation when switching to native objects or omitting conversation history.
    const owlSpec = {
      kind: "clockwork_owl",
      title: "发条猫头鹰",
      en: "Clockwork owl",
      role: "object",
      radius: 0.6,
      height: 0.9,
      tags: ["owl", "clockwork", "bird"],
      aliases: ["automaton"],
      defaults: { y: 1.8 },
      source:
        "const owl = new THREE.Group(); root.add(owl); /* wing:#d8a648 */ return { update() {} };",
    };
    const dualIsland = structuredClone(islandB);
    const dualLib = { ...libWithWhale, clockwork_owl: owlSpec };
    make(dualIsland, owlSpec, -1.8, 2.2, { id: "owl_1", name: "Bolt" });
    dualIsland.archive.push({ request: "How big is the whale?", answer: "Three meters long." });
    // Without explicit options.conversation, persisted w.archive never leaks into follow-up targeting.
    assert.deepEqual(
      context(dualIsland, dualLib, undefined, "What color is its tail?", [], { readOnly: true })
        .editableModels,
      [],
    );
    const dualHistory = [
      { request: "How big is the whale?", answer: "About three meters long." },
      { request: "What color are its fins?", answer: "They are cyan." },
    ];
    assert.deepEqual(
      context(dualIsland, dualLib, undefined, "What color is its tail?", [], {
        readOnly: true,
        conversation: dualHistory,
      }).editableModels.map((m) => m.version),
      ["glass_whale"],
    );
    dualHistory.push(
      { request: "What color is its tail?", answer: "Translucent gold." },
      { request: "How tall is the owl?", answer: "Half a meter tall." },
      { request: "What color are its eyes?", answer: "They are amber." },
    );
    assert.deepEqual(
      context(dualIsland, dualLib, undefined, "What color are its wings?", [], {
        readOnly: true,
        conversation: dualHistory,
      }).editableModels.map((m) => m.version),
      ["clockwork_owl"],
    );
    dualHistory.push({ request: "What color are its wings?", answer: "Brushed bronze." });
    assert.deepEqual(
      context(dualIsland, dualLib, undefined, "And the tail feathers?", [], {
        readOnly: true,
        conversation: dualHistory,
      }).editableModels.map((m) => m.version),
      ["clockwork_owl"],
    );
    // Switching to a native target ("Nest" / "that roof") drops custom models on both the switch turn and follow-ups.
    assert.deepEqual(
      context(dualIsland, dualLib, undefined, "Look at Nest, why is it orange?", [], {
        readOnly: true,
        conversation: dualHistory,
      }).editableModels,
      [],
    );
    dualHistory.push({
      request: "Look at Nest, why is it orange?",
      answer: "Its roof is painted warm orange.",
    });
    assert.deepEqual(
      context(dualIsland, dualLib, undefined, "Why is it so bright?", [], {
        readOnly: true,
        conversation: dualHistory,
      }).editableModels,
      [],
    );

    // Verify 4-provider usage accounting in pure memory with zero persistence or text/key leak.
    globalThis.location = new URL("http://127.0.0.1:8787/");
    resetTokenUsage();
    assert.deepEqual(getTokenUsage(), {
      calls: 0,
      inputTokens: 0,
      cachedTokens: 0,
      cacheCreationTokens: 0,
      outputTokens: 0,
    });
    const okText = '@@reply {"en":"Orange.","cn":"橙色。"}\n@@world\n[]';
    const providerPayloads = [
      [
        providers.find((p) => p.name === "OpenAI").endpoint,
        {
          choices: [{ finish_reason: "stop", message: { content: okText } }],
          usage: {
            prompt_tokens: 7200,
            completion_tokens: 80,
            prompt_tokens_details: { cached_tokens: 5504 },
          },
        },
      ],
      [
        providers.find((p) => p.name === "Claude").endpoint,
        {
          stop_reason: "end_turn",
          content: [{ type: "text", text: okText }],
          usage: {
            input_tokens: 2500,
            cache_read_input_tokens: 4671,
            cache_creation_input_tokens: 120,
            outputTokens: 999,
            output_tokens: 90,
          },
        },
      ],
      [
        providers.find((p) => p.name === "DeepSeek").endpoint,
        {
          choices: [{ finish_reason: "stop", message: { content: okText } }],
          usage: {
            prompt_tokens: 7100,
            prompt_cache_hit_tokens: 5568,
            completion_tokens: 70,
          },
        },
      ],
      [
        providers.find((p) => p.name === "Gemini").endpoint,
        {
          choices: [{ finish_reason: "stop", message: { content: okText } }],
          usageMetadata: {
            promptTokenCount: 7050,
            cachedContentTokenCount: 5400,
            candidatesTokenCount: 60,
          },
        },
      ],
    ];
    let stepNo = 0;
    for (const [endpoint, mocked] of providerPayloads) {
      globalThis.fetch = async () => Response.json(mocked);
      await configure(endpoint, "usage-test-model", "secret-usage-key-" + stepNo, false);
      const current = providers.length + 20;
      // Find active connection id via permitted().
      let connId = 1;
      while (!permitted(connId) && connId < current + 30) connId++;
      assert(permitted(connId));
      await browserTurn(
        connId,
        islandA,
        native,
        "Private roof question " + stepNo++,
        undefined,
        new AbortController().signal,
        undefined,
        [],
        undefined,
        true,
      );
    }
    const snapshotUsage = getTokenUsage();
    assert.deepEqual(snapshotUsage, {
      calls: 4,
      inputTokens: 7200 + (2500 + 4671 + 120) + 7100 + 7050,
      cachedTokens: 5504 + 4671 + 5568 + 5400,
      cacheCreationTokens: 120,
      outputTokens: 80 + 90 + 70 + 60,
    });
    assert.doesNotMatch(JSON.stringify(snapshotUsage), /Private roof|secret-usage-key/);
    assert.equal(await readSetting("ai"), undefined);
    assert(!("usage" in islandA) && !("tokenUsage" in islandA));
    const mutated = { ...snapshotUsage, calls: 999 };
    assert.notEqual(getTokenUsage().calls, mutated.calls);
    resetTokenUsage();
    assert.equal(getTokenUsage().calls, 0);
    assert.equal(getTokenUsage().inputTokens, 0);
    // Verify #198 memories & sliding conversation stay after the static prefix in wire payloads.
    const wireScenes = [];
    globalThis.fetch = async (_, options) => {
      const payload = JSON.parse(options.body);
      wireScenes.push(payload.messages.at(-1).content.split("\n")[1]);
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: okText } }] });
    };
    await configure(providers[0].endpoint, "prefix-check-model", "synthetic-prefix-key", false);
    let prefixConn = 1;
    while (!permitted(prefixConn) && prefixConn < providers.length + 60) prefixConn++;
    assert(permitted(prefixConn));
    await browserTurn(
      prefixConn,
      islandA,
      native,
      "What color is the roof?",
      undefined,
      new AbortController().signal,
      undefined,
      [],
      { favoriteColor: "purple" },
      true,
    );
    await browserTurn(
      prefixConn,
      islandB,
      libWithWhale,
      "Why is Guji sleepy?",
      "guji",
      new AbortController().signal,
      undefined,
      [{ request: "What color is the roof?", answer: "Orange." }],
      { favoriteColor: "green", visits: [{ id: "cottage_1", house: "Home", done: false }] },
      true,
    );
    let wireShared = 0;
    while (wireShared < wireScenes[0].length && wireScenes[0][wireShared] === wireScenes[1][wireShared])
      wireShared++;
    assert.equal(wireShared, shared);
    assert(wireScenes[1].indexOf('"memories":') > wireScenes[1].indexOf('"moreKinds":'));
    resetTokenUsage();
    await disconnect();
  }
  console.log("English: scoped requests, provider selection, output checks and cancellation passed.");
  console.log(
    "Browser AI: settings migration, encrypted restore, clear, consent and stale queue checks passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
