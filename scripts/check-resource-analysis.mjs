import assert from "node:assert/strict";
import { createServer } from "vite";

const saved = globalThis.fetch;
const previous = process.env.VITE_RESOURCE_ANALYSIS;
const local = "https://example.invalid";
globalThis.isSecureContext = true;
function reading() {
  return {
    version: 1,
    worldRef: crypto.randomUUID(),
    branchRef: crypto.randomUUID(),
    revision: 2,
    serial: 12,
    minute: 102,
    metric: "servings",
    unit: "portion",
    samples: [
      { minute: 100, value: 5 },
      { minute: 101, value: 5 },
      { minute: 102, value: 4 },
    ],
    evidence: {
      through: 12,
      root: 12,
      complete: true,
      events: [
        {
          no: 12,
          minute: 101,
          actor: 1,
          source: "system",
          basis: "observed",
          parents: [],
          change: { before: 5, after: 4 },
        },
      ],
    },
  };
}
function reply({ requestId, deadline, horizon, observation: s }) {
  const { worldRef, branchRef, revision, serial, minute, metric, unit } = s;
  return {
    version: 1,
    kind: "analysis",
    requestId,
    asOf: {
      worldRef,
      branchRef,
      revision,
      serial,
      minute,
      through: s.evidence.through,
      deadline,
      horizon,
    },
    facts: { kind: "observation", metric, unit, from: 100, before: 5, value: 4 },
    explanation: { kind: "inference", code: "example", evidence: [12] },
    prediction: {
      kind: "forecast",
      condition: "recent-net-rate-continues",
      from: 102,
      until: 107,
      estimate: 3,
      risk: "no-threshold",
    },
    suggestion: { kind: "suggestion", text: "Compare the next reading." },
  };
}
async function load(enabled, exercise) {
  process.env.VITE_RESOURCE_ANALYSIS = enabled ? "v1" : "off";
  const server = await createServer({
    mode: "lite",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    await exercise(await server.ssrLoadModule("/src/bridge/resource-analysis.ts"));
  } finally {
    await server.close();
  }
}
try {
  let calls = 0;
  globalThis.fetch = () => {
    calls++;
    throw Error("Unexpected request");
  };
  const controller = new AbortController();
  const s = reading();
  await load(false, async ({ analysisEnabled, analyzeOnce }) => {
    assert(!analysisEnabled);
    await assert.rejects(analyzeOnce(s, 107, controller.signal));
  });
  await load(true, async ({ analysisEnabled, analyzeOnce, checkedAnalysis }) => {
    assert(analysisEnabled);
    const run = (value = s, due = 107, signal = controller.signal) => analyzeOnce(value, due, signal);
    globalThis.isSecureContext = false;
    await assert.rejects(run());
    globalThis.isSecureContext = true;
    await assert.rejects(run(s, 102));
    await assert.rejects(run({ ...s, samples: s.samples.slice(1) }));
    await assert.rejects(run(s, 107, AbortSignal.abort()));
    assert.equal(calls, 0);
    let query;
    globalThis.fetch = async (input, init) => {
      assert.equal(new URL(input, local).href, local + "/api/world-insights/v1");
      assert.equal(init.method, "POST");
      assert.equal(init.mode, "same-origin");
      assert.equal(init.redirect, "error");
      assert.equal(init.credentials, "omit");
      assert.equal(init.cache, "no-store");
      assert.equal(init.referrerPolicy, "no-referrer");
      assert.deepEqual(init.headers, {
        "Content-Type": "application/json",
        "X-Island-Insights": "once",
      });
      assert.doesNotMatch(
        init.body,
        /SENTINEL|archive|rawChat|recording|name|target|goal|script|minimum/,
      );
      query = JSON.parse(init.body);
      calls++;
      return Response.json(reply(query));
    };
    const dirty = structuredClone(s);
    dirty.name = "SENTINEL";
    dirty.samples[0].note = "SENTINEL";
    dirty.evidence.events[0].change.rawChat = "SENTINEL";
    const before = structuredClone(dirty);
    const ok = await run(dirty);
    assert.deepEqual(dirty, before);
    assert.deepEqual(query.observation, s);
    assert.equal(calls, 1);
    assert.equal(ok.asOf.deadline, 107);
    assert.equal(ok.asOf.horizon, 5);
    const used = query.requestId;
    await run(s, 200);
    assert.notEqual(query.requestId, used);
    assert.equal(query.horizon, 30);
    const gap = { kind: "insufficient", code: "unknown", evidence: [] };
    const valid = reply(query);
    assert(checkedAnalysis({ ...valid, explanation: gap, prediction: gap }, query));
    for (const key of Object.keys(valid.asOf)) {
      const bad = structuredClone(valid);
      bad.asOf[key] += 1;
      assert.equal(checkedAnalysis(bad, query), undefined, key);
    }
    for (const update of [
      (r) => r.version++,
      (r) => (r.requestId = used),
      (r) => (r.ops = [{ op: "remove" }]),
      (r) => (r.facts.history = {}),
      (r) => (r.facts.metric = "fruit"),
      (r) => r.facts.value++,
      (r) => (r.suggestion.text = ""),
      (r) => (r.suggestion.text = "a".repeat(281)),
      (r) => (r.suggestion.text = "aa\u202Ebb"),
      (r) => (r.prediction.estimate = -1),
      (r) => (r.prediction.estimate = Infinity),
      (r) => r.prediction.from++,
      (r) => (r.prediction.until = 135),
      (r) => (r.prediction.until = 100),
      (r) => (r.prediction.risk = "unrecognized"),
      (r) => (r.explanation.evidence = [13]),
      (r) => (r.explanation.evidence = [12, 12]),
      (r) => (r.explanation.evidence = []),
      (r) => (r.explanation.kind = "insufficient"),
      (r) => (r.explanation.kind = "command"),
    ]) {
      const bad = structuredClone(valid);
      update(bad);
      assert.equal(checkedAnalysis(bad, query), undefined);
    }
    const shorter = structuredClone(query);
    shorter.observation.validThrough = 104;
    assert.equal(checkedAnalysis(valid, shorter), undefined);
    const cut = structuredClone(query);
    cut.observation.evidence.complete = false;
    assert.equal(checkedAnalysis(valid, cut), undefined);
    for (const response of [
      () => new Response(null, { status: 503 }),
      () => new Response("missing"),
      () => new Response("!", { headers: { "content-type": "application/json" } }),
      () => Response.json({ warning: "x".repeat(16385) }),
      () => Response.json(valid),
    ]) {
      globalThis.fetch = async () => response();
      await assert.rejects(run());
    }
    const waiting = Promise.withResolvers(),
      abort = new AbortController();
    let cancelled = false;
    globalThis.fetch = async () =>
      new Response(
        new ReadableStream({
          pull() {
            waiting.resolve();
          },
          cancel() {
            cancelled = true;
          },
        }),
        { headers: { "content-type": "application/json" } },
      );
    const stalled = run(s, 107, abort.signal);
    await waiting.promise;
    abort.abort();
    await assert.rejects(stalled);
    assert(cancelled);
  });
  console.log(
    "Resource analysis: explicit single read, no automatic transmission, valid readings, cancellation and rejection paths passed.",
  );
} finally {
  globalThis.fetch = saved;
  delete globalThis.isSecureContext;
  if (previous === undefined) delete process.env.VITE_RESOURCE_ANALYSIS;
  else process.env.VITE_RESOURCE_ANALYSIS = previous;
}
