import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "vite";
const server = await createServer({
  mode: "lite",
  appType: "custom",
  server: { middlewareMode: true, watch: null, ws: false, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
const original = globalThis.fetch;
try {
  const get = (n) => server.ssrLoadModule("/src/engine/" + n + ".ts");
  const { liftWorld } = await get("living/lift-world");
  const { sharedBatteryWorld } = await get("shared-battery");
  const { afterGoalEdit, afterGoalMinute, defineGoal, initialGoal, goalRows, readValue, shortfall } =
    await get("island-goals");
  const { orchardWorld } = await get("living/orchard-world");
  const { rigSetup, motors } = await get("living/hoist");
  const { previewLift, driveCommand } = await get("lift-edit");
  const { applyAbility } = await get("living/abilities");
  const { collect } = await get("living/missions");
  const { native, make } = await get("library");
  const { one } = await get("types");
  const { advance, editSnapshot } = await get("rules");
  const { restoreCopy } = await get("backup");
  const { edit } = await get("changes");
  const { capture, forkSnapshot } = await get("snapshots");
  const { readFrame } = await get("observation");
  const { exportPlayset } = await get("recipes");
  const { parsePlayset } = await get("playset-format");
  const { previewPlayset, choicesFor } = await get("playsets");
  const { experiences } = await get("living/experience");
  const { identity } = await get("living/ports");
  globalThis.fetch = () => assert.fail("Shared stock must work offline");
  const act = (w, ops, cn) =>
    edit(w, native, { origin: "control", ops, species: [], laws: [], en: "", cn }, cn);
  const stock = (w, id = "cell") => one(w, id).port.profile.stock[0].amount;
  const next = (w) => {
    const actions = [];
    advance(w, native, [], undefined, undefined, { actions });
    return actions;
  };
  // Transfer a real recipe to the existing lift world. Bind the input to
  // the very same battery, then advance to just before the first harvest.
  const prepare = (n, nearHarvest = true) => {
    const w = liftWorld("最后两份电");
    w.traits.garden = true;
    act(w, [{ op: "place", id: "ore", x: 0.95, z: 0.78 }], "放置蓝矿台");
    make(w, native.grove, -3.1, -1.4, {
      id: "tree",
      name: "金桃树",
      data: { growth: 1, fruit: 0, size: 0.8 },
    });
    const source = orchardWorld("Seeds");
    const exported = exportPlayset(source, ["crop/peach"]);
    const pack = parsePlayset(JSON.stringify(exported));
    const choices = pack.slots.map(
      (role) => choicesFor(w, role).find((o) => o.id === (role === "plant" ? "tree" : "cell")).value,
    );
    const before = structuredClone(w);
    const plan = previewPlayset(w, native, pack, choices);
    assert.deepEqual(w, before);
    const { ops, label } = plan.confirm(w, native);
    act(w, ops, label);
    const cell = one(w, "cell");
    cell.port.profile.stock[0].amount = n;
    for (let i = 0; i < (nearHarvest ? 239 : 238); i++) next(w);
    assert.equal(stock(w), n);
    const guest = make(w, native.puff, cell.x + 0.05, cell.z + 1.2, {
      id: "guest",
      name: "芋圆",
      data: { autonomy: true, speed: 0.22, nocturnal: true },
    });
    applyAbility(w, guest, { kind: "install", profile: collect("battery", "piece", 1, 1.3, 1) });
    w.traits.life = true;
    return w;
  };
  const connection = (w, kind) => motors(w).find((p) => p.kind === kind);
  const rig = (w, kind) =>
    previewLift(w, native, one(w, "ore"), {
      ...rigSetup(one(w, "ore")),
      gear: 2,
      source: connection(w, kind),
    });
  const useBattery = (w) =>
    act(w, [driveCommand(one(w, "ore"), { source: connection(w, "battery") })], "蓝矿台 · 改变传动");

  const encode = (w) =>
    JSON.stringify({ app: "guji-island", version: 2, book: { world: w, paused: true }, library: [] });
  const decode = async (text) =>
    (await restoreCopy(new Blob([text]), native, new AbortController().signal)).world;
  const plain = (w) => JSON.parse(JSON.stringify({ ...w, name: "" }));
  const state = (w) => [stock(w), one(w, "tree").data.fruit, stock(w, "guest")];
  const compare = (w, expected) => {
    const before = structuredClone(w);
    const plan = rig(w, "battery");
    assert(plan.notes.some((line) => line.includes("备用电池") && line.includes("2 倍")));
    assert.deepEqual(plan.impacts, expected);
    assert.deepEqual(w, before);
    const baseline = structuredClone(w);
    const accepted = structuredClone(w);
    const op = plan.confirm(w);
    assert.deepEqual(w, before);
    act(accepted, [op], plan.label);
    assert.deepEqual(state(accepted), state(baseline));
    assert.equal(accepted.minute, baseline.minute);
    next(baseline);
    next(accepted);
    for (const run of [baseline, accepted]) {
      const [left, fruit, held] = state(run);
      const used = one(run, "ore").hoist.last.used;
      assert.equal(left + fruit / 2 + held + used / 6, stock(w));
      assert.equal(experiences(run, identity(one(run, "guest"))).length, held);
    }
    return [state(baseline), state(accepted)];
  };
  const crop = { id: "tree", name: "金桃树", before: "结出 2 颗", after: "未结果" };
  const person = { id: "guest", name: "芋圆", before: "取电 1 份", after: "未取电" };
  assert.deepEqual(compare(prepare(1), [crop]), [
    [0, 2, 0],
    [0, 0, 0],
  ]);
  assert.deepEqual(compare(prepare(2), [person]), [
    [0, 2, 1],
    [0, 2, 0],
  ]);
  assert.deepEqual(compare(prepare(1, false), [person]), [
    [0, 0, 1],
    [0, 0, 0],
  ]);
  assert.deepEqual(compare(prepare(3), []), [
    [1, 2, 1],
    [0, 2, 1],
  ]);
  {
    const w = prepare(2);
    one(w, "spare").name = "芋圆";
    const plan = rig(w, "battery");
    assert.deepEqual(plan.impacts, [{ ...person, name: "芋圆 · guest" }]);
    one(w, "cell").port.profile.stock[0].amount = 1;
    const changed = structuredClone(w);
    assert.throws(() => plan.confirm(w), /重新预演/);
    assert.deepEqual(w, changed);
    assert.deepEqual(rig(w, "battery").impacts, [crop]);
  }
  const example = prepare(2);
  useBattery(example);
  const text = encode(example);
  const saved = capture({ id: "example", world: example }, "Before");
  const recovered = await decode(text);
  assert.deepEqual(plain(recovered), plain(example));
  for (const w of [forkSnapshot(saved).world, recovered]) {
    const before = structuredClone(w);
    const plan = rig(w, "wheel");
    assert(plan.notes.some((line) => line.includes("备用电池") && line.includes("2 → 0 份")));
    assert.deepEqual(plan.impacts, [{ ...person, before: person.after, after: person.before }]);
    assert.deepEqual(w, before);
    act(w, [plan.confirm(w)], plan.label);
    assert.deepEqual(state(w), [2, 0, 0]);
    const receipts = next(w);
    assert.equal(receipts.find((r) => r.actor.id === "guest").status, "completed");
    assert.deepEqual(state(w), [0, 2, 1]);
    assert.equal(one(w, "ore").hoist.last.result, "rising");
    const committed = structuredClone(w);
    const view = readFrame(w, native);
    assert(view.items.find((e) => e.id === "guest").facts.includes("电量 1/100 份"));
    assert(view.items.find((e) => e.id === "tree").facts.includes("果实 2 颗"));
    assert.deepEqual(w, committed);
    const restored = await decode(encode(w));
    for (let i = 0; i < 26; i++) {
      next(w);
      next(restored);
    }
    assert.deepEqual(plain(w), plain(restored));
    assert.deepEqual(state(w), [0, 2, 1]);
    assert.equal(one(w, "ore").data.y, 2);
    assert.equal(experiences(w, identity(one(w, "guest"))).length, 0);
  }
  assert.equal(encode(example), text);
  const unchanged = forkSnapshot(saved).world;
  next(unchanged);
  next(unchanged);
  assert.deepEqual(state(unchanged), [0, 2, 0]);
  assert.equal(one(unchanged, "ore").hoist.last.result, "empty");
  assert(one(unchanged, "ore").data.y < 0.15);

  // The template and the independently assembled island must agree.
  // Compare both sides with ordinary play, never with a projected balance.
  const challenge = sharedBatteryWorld("Challenge");
  const view = (w, readGoal, gear = 2) =>
    previewLift(
      w,
      native,
      one(w, "ore"),
      { ...rigSetup(one(w, "ore")), source: connection(w, "wheel"), gear },
      readGoal,
    );
  const goalAt = (w, minutes) => defineGoal(w, { ...initialGoal(w), minutes }, "origin");
  const finish = (p) => {
    if (!p.later) return p.goals;
    let r = p.later.next(),
      n = 0;
    while (!r.done) {
      n++;
      r = p.later.next();
    }
    assert.equal(r.value.from, p.from);
    assert.equal(r.value.until, p.due);
    assert.equal(n, p.due - p.from - 1);
    return r.value.goals;
  };
  const runs = [];
  for (const base of [example, challenge, await decode(encode(challenge))]) {
    assert.deepEqual(state(base), [2, 0, 0]);
    assert.equal(base.minute, 779);
    const cases = [];
    for (const [minutes, passed, gear] of [
      [1, 0, 2],
      [2, 0, 2],
      [26, 0, 2],
      [27, 0, 1],
      [27, 0, 2],
      [27, 1, 2],
      [27, 26, 2],
      [30, 0, 4],
      [31, 1, 1],
    ]) {
      const w = structuredClone(base);
      const goal = goalAt(w, minutes);
      for (let i = 0; i < passed; i++) {
        next(w);
        assert(!afterGoalMinute(goal, w));
      }
      const before = structuredClone({ w, goal });
      const plan = view(w, () => goal, gear);
      const estimates = finish(plan);
      assert.deepEqual({ w, goal }, before);
      assert.equal(estimates.length, 3);
      if (!passed && minutes === 27) {
        assert.deepEqual(
          estimates.map((r) => r.beforeMet),
          [false, true, false],
        );
        assert.deepEqual(
          estimates.map((r) => r.afterMet),
          [gear === 2, true, true],
        );
        assert.equal(estimates[0].after, gear === 2 ? "2 m" : "0 m");
      }
      for (const side of ["before", "after"]) {
        const actual = structuredClone(w),
          observer = structuredClone(goal);
        if (side === "after") {
          const ops = [plan.confirm(w)];
          editSnapshot(
            actual,
            native,
            { origin: "control", ops, species: [], laws: [], cn: plan.label, en: "" },
            plan.label,
          );
          afterGoalEdit(observer, actual, w.minute, ops);
        }
        for (let i = passed; i < minutes; i++) {
          next(actual);
          assert.equal(afterGoalMinute(observer, actual), i === minutes - 1);
        }
        goalRows(actual, observer).forEach(({ item, value, met }, i) => {
          assert.equal(estimates[i][side], readValue(item, value, observer.start));
          assert.equal(estimates[i][side + "Met"], met);
          if (side === "after") assert.equal(estimates[i].gap, shortfall(item, value));
        });
      }
      assert.deepEqual({ w, goal }, before);
      cases.push(estimates);
    }
    runs.push(cases);
  }
  assert.deepEqual(runs[1], runs[0]);
  assert.deepEqual(runs[2], runs[0]);
  assert.equal(view(challenge).later, undefined);
  assert.equal(finish(view(challenge, () => goalAt(challenge, 31))), undefined);
  for (const change of [
    (w, g) => {
      g.criteria[1].target = 3;
    },
    (w, g) => {
      g.stopped = "clock";
    },
    (w) => {
      one(w, "guest").x += 2;
    },
    (w) => {
      one(w, "cell").port.profile.stock[0].amount = 1;
    },
    (w) => {
      w.env.wind = 0;
    },
  ]) {
    const w = structuredClone(challenge),
      goal = goalAt(w, 27);
    const plan = view(w, () => goal);
    plan.later.next();
    change(w, goal);
    const changed = structuredClone({ w, goal });
    assert.throws(() => finish(plan), /重新预演/);
    assert.throws(() => plan.confirm(w), /重新预演/);
    assert.deepEqual({ w, goal }, changed);
  }
  {
    const w = structuredClone(challenge),
      goal = goalAt(w, 27);
    const cancelled = view(w, () => goal);
    cancelled.later.next();
    cancelled.later.return();
    assert.deepEqual(w, challenge);
    assert.deepEqual(goal, goalAt(challenge, 27));
    w.laws.push({
      id: "disabled-preview",
      on: true,
      code: "not executed",
      active: [],
      memory: {},
      affected: [],
    });
    const scripted = view(w, () => goal);
    assert(scripted.notes.some((line) => line.includes("未计入自定义脚本")));
    assert.equal(scripted.later, undefined);
    assert.equal(scripted.goals, undefined);
  }
  console.log(
    "Exact lift deadlines: independent assembly, built-in challenge, both settings, cancellation and reload passed.",
  );
  console.log(
    "Cross-island recipe, lift, resident and battery: preview, cancellation, settlement and restore passed.",
  );
  if (process.argv.includes("--example")) {
    const out = new URL("../builds/habitat/", import.meta.url);
    mkdirSync(out, { recursive: true });
    writeFileSync(new URL("last-charge.json", out), text + "\n");
    console.log("builds/habitat/last-charge.json");
  }
} finally {
  globalThis.fetch = original;
  await server.close();
}
