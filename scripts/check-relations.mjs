// Same edits through a local panel, a bounded phrase and synthetic provider output.
import assert from "node:assert/strict";
import { createServer } from "vite";
import { example } from "./protocol-examples.mjs";

const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const realFetch = globalThis.fetch;
try {
  const load = (path) => server.ssrLoadModule("/" + path + ".ts");
  const { initial, confirmChange, play, encode, replay, retry } = await load(
    "examples/habitat/windmill/retry",
  );
  const { dusk, length } = await load("examples/habitat/windmill/scenario");
  const { previewRelation, verifyRelation } = await load("src/engine/relations");
  const { relationPhrase } = await load("src/engine/phrases");
  const { localRule, ruleRequest } = await load("src/ui/law-draft");
  const { relayWorld } = await load("src/engine/living/relay-world");
  const { score } = await load("examples/habitat/windmill/objectives");
  const { objectName, programName, candidateName, describeRule, visibleTrace, forecastText, testName } =
    await load("src/ui/law-text");
  const { one, attr, isNight } = await load("src/engine/types");
  const { advance } = await load("src/engine/rules");
  const { native } = await load("src/engine/library");
  const { act, put, empty, grid } = await load("examples/habitat/scenes");
  const { edit } = await load("src/engine/changes");
  const { parse } = await load("src/engine/proposal");
  const { restoreCopy } = await load("src/engine/backup");
  const { causes } = await load("src/engine/causes");
  const { validatePrograms } = await load("src/engine/living/programs");
  const backup = async (w) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, book: { world: w }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  let network = 0;
  globalThis.fetch = () => {
    network++;
    throw Error("Offline");
  };
  {
    const w = relayWorld(false);
    const saved = structuredClone(w);
    const local = localRule(w, "天黑后，如果小橙还没回家，就点亮星灯。");
    assert.equal(local.kind, "ready");
    assert.equal(local.confirm(w).control.to, "guide.lit");
    assert.equal(local.confirm(w).control.when[1].read, "runner.outsideShelter");
    assert.equal(localRule(w, "下雨时，点亮星灯，再删除小屋"), undefined);
    const editId = w.programs[0].id;
    assert.equal(localRule(w, "只用两晚", editId).confirm(w).id, editId);
    const req = ruleRequest(w, "我想让这座岛下雨的时候亮起来");
    const input = JSON.parse(req.body);
    assert.deepEqual(Object.keys(input).sort(), ["conditions", "effects", "now", "rules", "text"]);
    assert.doesNotMatch(
      req.body,
      /command\d|guide\.lit|sky\.night|runner|basket|\.outsideShelter|audio|archive|history/,
    );
    const when = input.conditions.indexOf("下雨") + 1;
    const effect = input.effects.indexOf("点亮星灯") + 1;
    assert(when > 0 && effect > 0);
    const plan = { op: "add", when, effect };
    const read = (d) => req.read(JSON.stringify(d));
    assert.equal(read(plan).confirm(w).control.to, "guide.lit");
    const other = input.effects.findIndex((s) => s.includes("小橙") && s.includes("跳舞")) + 1;
    assert(other > 0);
    const motion = read({ ...plan, effect: other, duration: { kind: "minutes", count: 8 } });
    const op = motion.confirm(w);
    assert.equal(op.control.to, "runner.action");
    assert.equal(op.control.until, w.minute + 8);
    const turn = ruleRequest(w, "把它改成只生效两晚", editId);
    assert.throws(() => turn.read(JSON.stringify(plan)));
    const change = turn.read(
      JSON.stringify({ op: "edit", rule: 1, patch: { duration: { kind: "nights", count: 2 } } }),
    );
    assert.equal(change.confirm(w).id, editId);
    assert.equal(read({ op: "ask", need: "target" }).kind, "clarify");
    for (const bad of [
      { ...plan, code: "ignored" },
      { ...plan, effect: 0 },
      { ...plan, when: -1 },
      { ...plan, priority: 100 },
      { ...plan, when: "1" },
      { ...plan, unless: when },
      { ...plan, duration: { kind: "open", extra: true } },
      { op: "edit", rule: 1, patch: { enabled: true, priority: 4 } },
      { op: "remove", id: "guide" },
    ]) {
      assert.throws(() => read(bad));
    }
    assert.deepEqual(w, saved);
    const next = structuredClone(w);
    next.minute++;
    assert.throws(() => read(plan).confirm(next));
  }
  const [create, duration] = example("修改一项法则");
  const phrase = relationPhrase("Keep food cold unless someone is outside after dark.");
  const two = relationPhrase("Only for the next two nights.");
  const submit = (round, request) => {
    const w = round.night.world,
      snapshot = structuredClone(round);
    const preview = previewRelation(w, request);
    assert.equal(preview.status, "ready", preview.reason);
    assert.deepEqual(round, snapshot, "preview mutated live state");
    const confirmed = verifyRelation(w, preview);
    const next = confirmChange(round, { op: "relation", request: confirmed.request });
    assert.throws(() => verifyRelation(next.night.world, preview));
    return next;
  };
  const panel = submit(submit(initial(), create), duration);
  for (const [zh, en] of [
    ["大家到家后优先冷藏", "Keep food cold when everyone is home."],
    ["天黑后有人在外时开灯", "Turn on the lamp when someone is outside after dark."],
    ["有人在外时，优先照明", "Keep the light on while someone is outside."],
    ["停风时暂停冷藏", "Pause cooling when the wind stops."],
  ])
    assert.deepEqual(relationPhrase(zh), relationPhrase(en));
  for (const bad of [
    "有人在外时优先照明，再开另一盏灯",
    "我想优先照明到天亮",
    "大家到家后优先冷藏 when it rains",
  ])
    assert.throws(() => relationPhrase(bad));
  {
    const untilEnd = (r) => {
      while (r.records.length < length) r = play(r);
      return r;
    };
    const begin = () => initial("playtest");
    const cold = () => confirmChange(begin(), { op: "priority", first: "catch.chilled" });
    const timed = () => submit(cold(), relationPhrase("优先照明到 19:13"));
    for (const unchanged of [begin(), cold()]) {
      const final = untilEnd(unchanged);
      assert(!score(final, 0).passed);
    }
    assert(!score(begin(), 2).ready);
    assert(!score(timed(), 2).passed);
    assert(!score(submit(timed(), relationPhrase("暂停冷藏")), 2).ready);
    for (const [i, r] of [
      [0, submit(begin(), relationPhrase("大家到家后优先冷藏"))],
      [1, submit(cold(), relationPhrase("优先照明到 19:12"))],
      [2, timed()],
    ]) {
      const end = untilEnd(r),
        copy = structuredClone(end);
      assert(score(end, i).passed, "objective " + i);
      assert.deepEqual(score(replay(encode(end), "playtest").round, i), score(end, i));
      assert.deepEqual(end, copy);
    }
    const changed = confirmChange(play(timed()), { op: "wire", port: "post.lit", device: "beacon" });
    const end = untilEnd(changed);
    const result = score(end, 2);
    assert(result.onTime && result.enough && !result.passed && !result.ready);
    assert(!score(replay(encode(end), "playtest").round, 2).passed);
  }
  const offline = submit(submit(initial(), phrase), two);
  const cn = submit(
    submit(initial(), relationPhrase("优先冷藏，除非天黑后有人在外面。")),
    relationPhrase("接下来两个夜晚"),
  );
  const service = async () => JSON.parse(JSON.stringify([create, duration]));
  const synthetic = (await service()).reduce(submit, initial());
  assert.deepEqual(offline.night, panel.night);
  assert.deepEqual(cn.night, panel.night);
  assert.deepEqual(synthetic.night, panel.night);
  assert.equal(panel.night.world.programs[0].spec.until, 3240);
  assert.deepEqual(replay(encode(panel)).round, panel);
  const fast = (r, minutes) => {
    for (let i = 0; i < minutes; i++) r = play(r);
    return r;
  };
  const full = fast(panel, length);
  assert.equal(full.records[0].rules[0].result, "例外成立，未触发");
  assert.equal(full.records[15].bill.charges[1].rule, "command1");
  assert.equal(full.records[15].bill.charges[1].received, 1);
  assert(
    causes(full.records[15].after.world.history, full.records[15].cause).some(
      (x) => x.entry?.rule === "command1",
    ),
  );
  assert.deepEqual(fast(offline, length).night, full.night);
  assert.deepEqual(fast(synthetic, length).night, full.night);
  const choice = { minute: dusk + 8, first: null };
  assert.deepEqual(replay(encode(full, choice)).comparison.alternate, retry(full, choice).alternate);
  // Two full 24-hour cycles after reload. Isolate timing from natural spoilage.
  const nights = submit(
    submit(initial(), { ...create, field: "lit", target: "post", unless: undefined }),
    duration,
  );
  const w = await backup(nights.night.world);
  const baseline = structuredClone(nights.night.world);
  let active = 0;
  for (let i = 0; i < 2880; i++) {
    const minute = w.minute;
    const bills = [],
      reference = [];
    advance(w, native, [], undefined, grid, undefined, bills);
    advance(baseline, native, [], undefined, grid, undefined, reference);
    assert.deepEqual(bills, reference);
    const won = bills[0].charges[0].rule === "command1";
    assert.equal(won, minute < 3240 && isNight(minute), "minute " + minute);
    active += Number(won);
    assert(w.history.length <= 180);
  }
  assert.equal(active, 1320);
  assert.equal(w.programs[0].result, "已到期");
  assert.equal(w.programs[0].on, false);
  assert.throws(() => act(w, { op: "toggle", id: "command1", on: true }));
  assert.equal(previewRelation(w, relationPhrase("恢复这条法则")).status, "reject");
  assert.equal((await backup(w)).programs[0].on, false);

  const activeRound = play(submit(initial(), { ...create, unless: undefined }));
  const activeEdit = submit(activeRound, relationPhrase("只到 19:09"));
  assert.equal(activeEdit.night.world.programs[0].won, true);
  assert.equal(play(activeEdit).night.world.programs[0].count, 1);
  const timed = fast(submit(initial(), { ...create, duration: { kind: "clock", time: "19:09" } }), 3);
  const before = structuredClone(timed.night.world.programs[0]);
  const shorter = submit(timed, relationPhrase("改到 19:06"));
  const changed = shorter.night.world.programs[0];
  assert.equal(changed.id, before.id);
  assert.deepEqual(changed.spec, { ...before.spec, until: dusk + 6 });
  for (const k of ["age", "count", "last", "name"]) assert.equal(changed[k], before[k]);
  assert.deepEqual(shorter.night.world.history.slice(0, -1), timed.night.world.history);
  assert.equal(previewRelation(shorter.night.world, relationPhrase("改到 19:06")).status, "same");
  const undo = confirmChange(shorter, { op: "undo" });
  assert.deepEqual(undo.night.world.programs[0].spec, before.spec);
  assert.equal(undo.night.world.minute, timed.night.world.minute);
  assert.deepEqual(replay(encode(undo)).round, undo);
  const expired = fast(shorter, 4);
  assert.equal(expired.night.world.programs[0].result, "已到期");
  const paused = submit(
    fast(submit(initial(), { ...create, unless: undefined }), 3),
    relationPhrase("暂停这条法则"),
  );
  const lost = fast(paused, 1);
  assert.equal(lost.records.at(-1).lost, 4);
  const resumed = confirmChange(lost, { op: "undo" });
  assert.equal(resumed.night.world.programs[0].on, true);
  assert.equal(one(resumed.night.world, "catch").data.fresh, 96);
  assert.equal(play(resumed).records.at(-1).fresh, 96);
  assert.equal(confirmChange(resumed, { op: "undo" }).night.world.programs.length, 0);

  const other = submit(timed, { ...create, priority: 8, value: false });
  const pick = previewRelation(other.night.world, two);
  assert.equal(pick.status, "choose");
  assert.deepEqual(
    pick.candidates.map((c) => c.id),
    ["command1", "command2"],
  );
  const chosen = previewRelation(other.night.world, { ...two, id: "command2" });
  assert.equal(chosen.status, "ready");
  assert.equal(chosen.conflicts.length, 1);
  assert.doesNotMatch(chosen.conflicts.join(" "), /command\d+|\.chilled/);
  const candidates = pick.candidates.map((c) => candidateName(other.night.world, c.id, true));
  assert.equal(new Set(candidates).size, 2);
  assert.doesNotMatch(candidates.join(" "), /command\d+|\.chilled/);
  assert.match(candidates[1], /停止冷藏/);
  assert.equal(chosen.next.spec.value, false);
  assert.equal(chosen.next.spec.priority, 8);
  const stale = structuredClone(other.night.world);
  stale.minute++;
  assert.throws(() => verifyRelation(stale, chosen));
  const renamed = structuredClone(other.night.world);
  one(renamed, "catch").name = "莓果";
  assert.throws(() => verifyRelation(renamed, chosen));
  assert.equal(previewRelation(renamed, duration).next.spec.to, "catch.chilled");
  act(renamed, { op: "remove", id: "catch" });
  put(renamed, "fish", 32, "catch");
  assert.equal(previewRelation(renamed, duration).status, "reject");
  const bad = structuredClone(chosen);
  bad.next.spec.priority = 0;
  assert.throws(() => verifyRelation(other.night.world, bad));

  // A different world and a different output, including one fixed vs any walker.
  const scene = empty();
  scene.minute = dusk;
  const a = put(scene, "lamp", 8, "east", { lit: false });
  const b = put(scene, "lamp", 5, "west", { lit: false });
  put(scene, "home", 4, "home");
  put(scene, "rabbit", 4, "guest");
  put(scene, "bear", 6, "other");
  const on = relationPhrase("Turn on the lamp after dark until 19:09.");
  assert.equal(previewRelation(scene, on).status, "choose");
  const fixed = previewRelation(scene, { ...on, target: a.id, when: "nightOutside", subject: "guest" });
  const any = previewRelation(scene, { ...on, target: b.id, when: "nightOutside" });
  {
    const w = structuredClone(scene);
    one(w, "guest").name = "小橙";
    one(w, "east").name = one(w, "west").name = "星灯";
    const original = structuredClone(w);
    const ids = previewRelation(w, on).candidates.map((c) => c.id);
    assert.deepEqual(ids, ["east", "west"]);
    assert.deepEqual(
      ids.map((id) => objectName(w, id)),
      ["星灯（1）", "星灯（2）"],
    );
    assert.equal(forecastText(w, "星灯 · west · 照明"), "星灯（2） · 照明");
    const plan = previewRelation(w, { ...on, target: ids[1], when: "nightOutside", subject: "guest" });
    assert.equal(describeRule(w, plan.next.spec), "天黑后，小橙没回家就点亮星灯（2）。");
    assert.equal(verifyRelation(w, plan).operation.control.to, "west.lit");
    const t = {
      no: 5,
      time: 1140,
      parents: [],
      title: "用电请求 · east.lit",
      en: "Power request for east.lit.",
      why: "sky.night = true，guest.outsideShelter = true",
      source: "law",
      actors: ["east"],
      facts: ["请求运行"],
    };
    assert.equal(visibleTrace(w, t).why, "天黑，小橙还在外面。");
    assert.equal(t.title, "用电请求 · east.lit");
    const stock = visibleTrace(w, {
      ...t,
      title: "小橙取电",
      why: "取用",
      source: "system",
      en: "The exchange completed.",
      facts: ["guest.battery 0 → 1 piece"],
    });
    assert.deepEqual(stock.facts, ["小橙 · 电量 0 → 1"]);
    assert.doesNotMatch(
      testName(w, { read: "guest.custom_mood", op: "gte", value: 3 }),
      /guest|custom|gte/,
    );
    assert.doesNotMatch(
      programName(w, { name: "command6", id: "command6", spec: plan.next.spec }),
      /command6/,
    );
    assert.deepEqual(w, original);
  }
  // A named resident is already home, but a second resident is still out.
  {
    const w = structuredClone(scene);
    act(w, fixed.operation);
    const id = w.programs[0].id;
    const edit = (world, key, label) => {
      const request = ruleRequest(world, label, id);
      const index = JSON.parse(request.body).conditions.indexOf(label) + 1;
      assert(index > 0);
      return request.read(JSON.stringify({ op: "edit", rule: 1, patch: { [key]: index } }));
    };
    const before = structuredClone(w);
    const everyone = edit(w, "when", "没有人在外");
    assert.equal(everyone.kind, "ready");
    const change = everyone.confirm(w);
    assert.deepEqual(change.control.when, [{ read: "sky.residentsOutside", op: "eq", value: false }]);
    assert.match(everyone.sentence, /没有人在外/);
    assert.deepEqual(w, before);
    act(w, change);
    const named = edit(w, "when", "兔子已回家");
    const second = edit(w, "when", "天黑且小熊还在外面");
    assert.equal(second.confirm(w).control.when[1].read, "other.outsideShelter");
    const single = structuredClone(w);
    act(single, named.confirm(single));
    const withException = edit(single, "unless", "有人在外").confirm(single);
    assert.equal(withException.control.when[0].read, "guest.outsideShelter");
    assert.equal(withException.control.unless[0].read, "sky.residentsOutside");
    const guarded = structuredClone(single);
    act(guarded, withException);
    const swapped = edit(guarded, "unless", "小熊还在外面").confirm(guarded);
    assert.deepEqual(swapped.control.when, withException.control.when);
    assert.equal(swapped.control.unless[0].read, "other.outsideShelter");
    for (const [world, lit] of [[w, false], [single, true], [guarded, false]]) {
      advance(world, native, [], undefined, grid);
      assert.equal(attr(one(world, "east"), "lit"), lit);
    }
    assert.throws(() => second.confirm(w));
    const patch = (when) => previewRelation(before, { op: "patch", version: 1, id, patch: { when } });
    assert.equal(patch("home").next.spec.when[0].read, "guest.outsideShelter");
    for (const invalid of [
      { signal: "home", subject: "ghost" },
      { signal: "home", subject: "east" },
      { signal: "home" },
      { signal: "home", subject: null, code: "skip" },
      { signal: "rain", subject: "guest" },
    ])
      assert.equal(patch(invalid).status, "reject");
  }
  act(scene, fixed.operation, any.operation);
  advance(scene, native, [], undefined, grid);
  assert.equal(attr(a, "lit"), false);
  assert.equal(attr(b, "lit"), true);
  const exception = previewRelation(scene, {
    ...on,
    target: "east",
    unless: "outside",
    subject: "other",
  });
  act(scene, exception.operation);
  act(scene, { op: "remove", id: "other" });
  assert.equal(scene.programs.at(-1).result, "对象已移除");
  assert.equal(scene.programs[1].on, true);
  assert.throws(() => act(scene, { op: "toggle", id: scene.programs.at(-1).id, on: true }));
  put(scene, "bear", 6, "other");
  assert.throws(() => act(scene, { op: "toggle", id: scene.programs.at(-1).id, on: false }));
  assert.throws(() => act(scene, { op: "toggle", id: scene.programs.at(-1).id, on: true }));
  const changedOutput = submit(
    initial(),
    relationPhrase("Pause cooling while someone is outside after dark."),
  );
  assert.equal(play(changedOutput).records[0].bill.charges[1].reason, "paused");

  for (const text of [
    "无限供电",
    "Keep food cold unless it rains and maybe glow.",
    "开灯到 19:6",
    "pause this rule for free electricity",
  ])
    assert.throws(() => relationPhrase(text));
  const locked = structuredClone(panel.night.world);
  for (const bad of [
    null,
    {},
    { ...create, version: 2 },
    { ...create, spent: 100 },
    { ...create, priority: 11 },
    { ...create, field: "power" },
    { ...create, unless: "missing" },
    { ...create, target: "ghost" },
    { ...create, subject: "post" },
    { ...create, when: "rain", unless: "rain" },
    { ...duration, patch: { duration: { kind: "clock", time: "18:00" } } },
    { ...duration, patch: { enabled: false, priority: 3 } },
    { ...duration, patch: { duration: { kind: "nights", count: 0 } } },
  ])
    assert.equal(previewRelation(locked, bad).status, "reject", JSON.stringify(bad));
  assert.deepEqual(locked, panel.night.world);
  const raw = (ops) => parse('@@reply {"en":"Done"}\n@@world\n' + JSON.stringify(ops));
  for (const op of [chosen.operation, fixed.operation])
    assert.throws(() => edit(locked, native, raw([op]), "test"), /预览/);
  for (const patch of [
    { until: -1 },
    { nightOnly: "bad" },
    { unless: "unknown" },
    { unless: Array(6).fill({ read: "sky.night", op: "eq", value: true }) },
  ]) {
    const forged = structuredClone(locked);
    Object.assign(forged.programs[0].spec, patch);
    assert.throws(() => validatePrograms(forged));
    await assert.rejects(backup(forged));
  }
  assert.equal(network, 0);
  console.log(
    "Relations: local forms, bilingual phrases, simulated proposals, patch, cancel, undo, 2880 offline steps passed.",
  );
} finally {
  globalThis.fetch = realFetch;
  await server.close();
}
