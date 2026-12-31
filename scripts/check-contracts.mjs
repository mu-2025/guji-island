// Exercise the public engine boundary with no browser, provider, credentials or user data.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "vite";
import { checkProtocolLinks, example } from "./protocol-examples.mjs";

checkProtocolLinks();

const { metafile } = await build({
  entryPoints: ["src/contracts/world.ts", "src/engine/rules.ts", "src/engine/proposal.ts"],
  bundle: true,
  write: false,
  metafile: true,
  format: "esm",
  outdir: "checks/contracts",
  packages: "external",
  external: ["*?raw"],
});
for (const file of Object.keys(metafile.inputs)) {
  assert.match(file, /^src\/(engine|contracts)\//, "Unexpected core dependency: " + file);
}
for (const output of Object.values(metafile.outputs)) {
  for (const item of output.imports) assert.match(item.path, /^\.\/[\w-]+\.js\?raw$/);
}

const server = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
let requests = 0;
globalThis.fetch = () => {
  requests++;
  throw Error("No network in engine tests");
};
try {
  const load = (path) => server.ssrLoadModule("/" + path + ".ts");
  const { worldRequest, worldOutput } = await load("src/contracts/world");
  const { parse } = await load("src/engine/proposal");
  const { consider } = await load("src/engine/living/brain");
  const { advance } = await load("src/engine/rules");
  const { native } = await load("src/engine/library");
  const { one, attr, sky } = await load("src/engine/types");
  const { grid, put, empty, samples, act } = await load("examples/habitat/scenes");

  const extra = { audio: "unused", history: ["unused"], key: "unused", version: 2 };
  assert.deepEqual(worldRequest({ ...extra, text: "Hello", scene: "{}" }), {
    version: 1,
    kind: "create",
    text: "Hello",
    scene: "{}",
  });
  assert.deepEqual(worldRequest({ ...extra, mode: "ideas", input: "{}" }), {
    version: 1,
    kind: "study",
    mode: "ideas",
    input: "{}",
  });
  for (const invalid of [null, {}, { version: 2, output: "ok" }, { version: 1, output: " " }])
    assert.throws(() => worldOutput(invalid));
  const reply = parse(worldOutput({ version: 1, output: '@@reply {"en":"Done"}\n@@world\n[]' }));
  assert.deepEqual(reply.ops, []);
  assert.throws(() => parse('@@reply {"en":"bad"}\n@@unknown {}\n@@world\n[]'));

  const step = (w, choose) => {
    const receipts = [];
    advance(w, native, [], undefined, grid, { choose, receipts });
    return receipts;
  };
  // The same weather drives a declared relation and a resident need independently.
  const { quick } = await load("src/bridge/fast");
  const { offers } = await load("src/engine/living/semantics");
  const rain = empty();
  put(rain, "bear", 54, "cub", { hunger: 8 });
  const lamp = put(rain, "lamp", 52, "porch", { lit: false, provides: "light" });
  assert(offers(lamp, "light"));
  act(rain, example("下雨时点灯"));
  const noShelter = structuredClone(rain);
  const hut = put(rain, "home", 57, "hut");
  assert(offers(hut, "shelter"));
  function changeWeather(w, text, expected) {
    const work = quick(w, native, text);
    assert.deepEqual(work.ops, [{ op: "env", data: { weather: expected } }]);
    act(w, ...work.ops);
    assert.equal(sky(w).weather, expected);
  }
  const lit = (w) => attr(one(w, "porch"), "lit");
  assert.equal(step(rain)[0].intent, "idle");
  assert.equal(lit(rain), false);
  changeWeather(rain, "Make it rain.", "rain");
  const walk = step(rain)[0];
  assert.equal(lit(rain), true);
  assert.equal(walk.intent, "shelter");
  assert.equal(walk.target, "hut");
  assert.equal(walk.result, "moving");
  assert.equal(step(rain)[0].result, "moving");
  const arrival = step(rain)[0];
  assert.equal(arrival.target, "hut");
  assert.equal(arrival.result, "reached");
  changeWeather(rain, "Stop the rain.", "clear");
  assert.equal(step(rain)[0].intent, "idle");
  assert.equal(lit(rain), false);
  changeWeather(rain, "Make it storm.", "storm");
  assert.equal(step(rain)[0].intent, "shelter");
  assert.equal(lit(rain), false);
  changeWeather(noShelter, "Make it rain.", "rain");
  const missing = step(noShelter)[0];
  assert.equal(lit(noShelter), true);
  assert.equal(missing.target, undefined);
  assert.notEqual(missing.result, "reached");

  const originalWorld = empty();
  const cub = put(originalWorld, "bear", 54, "cub");
  put(originalWorld, "fish", 53, "fish");
  put(originalWorld, "apple", 55, "apple");
  put(originalWorld, "honey", 159, "distant");
  const snapshot = structuredClone(originalWorld);
  let view;
  const pickApple = ({ version, minute, actor }) => ({
    version,
    minute,
    actor,
    need: "eat",
    target: "apple",
  });
  const plan = consider(originalWorld, native, cub, grid, (input) => {
    view = input;
    return pickApple(input);
  });
  assert.deepEqual(originalWorld, snapshot);
  assert.equal(plan.goal.id, "apple");
  assert.deepEqual(Object.keys(view).sort(), ["actor", "candidates", "minute", "version"]);
  assert.deepEqual(view.candidates.map((c) => c.target).sort(), ["apple", "fish"]);
  for (const entry of view.candidates)
    assert.deepEqual(Object.keys(entry).sort(), ["need", "observedAt", "score", "steps", "target"]);
  // Keep the published exchange reproducible while allowing the ranking formula to evolve.
  const observation = example("感知协议");
  for (const candidate of observation.candidates) {
    assert(Number.isFinite(candidate.score));
    const actual = view.candidates.find((c) => c.target === candidate.target && c.need === candidate.need);
    assert(actual);
    candidate.score = actual.score;
  }
  assert.deepEqual(observation, view);
  assert.deepEqual(example("行动协议"), pickApple(view));
  const alternative = structuredClone(snapshot);
  const [receipt] = step(alternative, pickApple);
  assert.deepEqual(receipt, example("反馈协议"));
  assert.deepEqual(receipt, {
    version: 1,
    actor: "cub",
    minute: snapshot.minute,
    target: "apple",
    intent: "eat",
    result: "consumed",
  });
  assert.equal(one(alternative, "cub").data.lastMeal, one(snapshot, "apple").name);
  assert.equal(one(alternative, "fish").data.servings, 1);
  const baseline = structuredClone(snapshot);
  assert.equal(step(baseline)[0].target, "fish");
  for (const choose of [
    () => undefined,
    () => {
      throw Error("unavailable");
    },
    (input) => ({ ...pickApple(input), version: 2 }),
    (input) => ({ ...pickApple(input), minute: input.minute - 1 }),
    (input) => ({ ...pickApple(input), actor: "other" }),
    (input) => ({ ...pickApple(input), need: "drink" }),
    (input) => {
      input.candidates[0].target = "distant";
      return { ...pickApple(input), target: "distant" };
    },
  ]) {
    const copy = structuredClone(snapshot);
    step(copy, choose);
    assert.deepEqual(copy, baseline);
  }

  const locked = structuredClone(snapshot);
  one(locked, "cub").data.still = true;
  assert.equal(step(locked, pickApple)[0].result, "held");
  assert.equal(one(locked, "apple").data.servings, 1);
  const race = empty();
  put(race, "bear", 54, "first");
  put(race, "bear", 56, "second");
  put(race, "fish", 55, "last");
  const receipts = step(race);
  assert.equal(receipts.filter((r) => r.result === "consumed").length, 1);
  assert.equal(receipts.filter((r) => r.result === "blocked").length, 1);

  for (const scene of samples) {
    const offline = scene(),
      same = structuredClone(offline);
    for (let i = 0; i < 30; i++) {
      advance(offline, native, [], undefined, grid);
      step(same, ({ version, minute, actor, candidates }) => ({
        version,
        minute,
        actor,
        need: candidates[0].need,
        target: candidates[0].target,
      }));
      assert.deepEqual(same, offline, scene.name + " diverged at step " + i);
    }
  }
  assert.equal(requests, 0);
  console.log(
    "Contracts: headless core, bounded observations, fallback, receipts and offline parity passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
