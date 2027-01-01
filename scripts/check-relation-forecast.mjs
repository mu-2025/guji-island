import assert from "node:assert/strict";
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
  const { relayWorld } = await get("living/relay-world");
  const { previewRelation, verifyRelation } = await get("relations");
  const { relationPhrase } = await get("phrases");
  const { native, make, start } = await get("library");
  const { one, num, clock } = await get("types");
  const { advance, attach } = await get("rules");
  const { restoreCopy } = await get("backup");
  const { edit } = await get("changes");
  const { previewConsequences, futureClock, windowMinutes } = await get("relation-forecast");
  const { outside } = await get("living/programs");
  const { withPriority } = await get("phrases");
  const { applyAbility } = await get("living/abilities");
  const { appliance } = await get("living/equipment");
  globalThis.fetch = () => assert.fail("network");
  const act = (w, op, cn) => {
    edit(w, native, { origin: "control", ops: [op], species: [], laws: [], en: "", cn }, cn);
    attach(w, native);
  };
  const record = (w, plan) => act(w, verifyRelation(w, plan).operation, "法则 · " + plan.name);
  const next = (w) => {
    const bills = [];
    advance(w, native, [], undefined, undefined, undefined, bills);
    return bills[0];
  };
  const copy = structuredClone;

  const finish = (review) => {
    let result = review.later.next();
    let yielded = 0;
    while (!result.done) {
      yielded++;
      result = review.later.next();
    }
    assert.equal(yielded, windowMinutes - 1);
    return result.value;
  };
  const field = (outcome, key) => outcome.rows.find((r) => r.label === key);
  const ready = (w, draft) => {
    const p = previewRelation(w, draft);
    assert.equal(p.status, "ready", p.reason);
    return p;
  };
  const compare = (w, draft) => previewConsequences(w, native, ready(w, draft));
  const canonical = (w) => JSON.parse(JSON.stringify({ ...w, name: "" }));
  const restore = async (w) =>
    (
      await restoreCopy(
        new Blob([JSON.stringify({ app: "guji-island", version: 2, book: { world: w }, library: [] })]),
        native,
        new AbortController().signal,
      )
    ).world;
  const aim = relationPhrase("优先冷藏到 19:04，优先级 10");
  const manual = {
    version: 1,
    op: "add",
    field: "chilled",
    value: true,
    when: "always",
    priority: 10,
    duration: { kind: "clock", time: "19:04" },
  };
  assert.deepEqual(aim, manual);
  assert.deepEqual(relationPhrase("Keep food cold until 19:04, priority 10."), manual);
  assert.deepEqual(relationPhrase("优先级改为 8"), relationPhrase("Change the priority to 8."));
  assert.deepEqual(relationPhrase("优先冷藏"), {
    version: 1,
    op: "add",
    field: "chilled",
    value: true,
    when: "always",
    priority: 5,
  });
  for (const s of [
    "优先冷藏到 19:04",
    "优先冷藏到 19:04，优先级 0。",
    "Keep food cold until 19:04, priority 4.",
  ]) {
    assert.deepEqual(relationPhrase(withPriority(s, 10)), manual);
  }
  for (const s of [
    "优先级改为 11",
    "优先冷藏，优先级 10，优先级 7",
    "优先冷藏，优先级 -1",
    "优先冷藏，优先级 07",
    "优先冷藏，优先级 10，再开灯",
    "优先冷藏，优先级 3.5",
    "改到 19:03，优先级 4",
    "Turn on the lamp, priority 1 and 2.",
  ]) {
    assert.throws(() => relationPhrase(s));
  }
  const common = relayWorld(false);
  // A restored world can still have the old coordinates of an attached
  // resident. The actual edit aligns it before the next condition sample.
  {
    const w = copy(common);
    one(w, "runner").data.anchor = w.entities.find((e) => e.kind === "cottage").id;
    const loaded = await restore(w);
    const saved = copy(loaded);
    const plan = compare(loaded, relationPhrase("优先冷藏"));
    assert.deepEqual(loaded, saved);
    const first = field(plan.first, "菇篮 · 鲜度");
    assert.equal(first.before, "99%");
    record(loaded, plan.verify(loaded));
    next(loaded);
    assert.equal(num(one(loaded, "basket"), "fresh"), 100);
    assert.equal(first.after, num(one(loaded, "basket"), "fresh") + "%");
  }

  {
    const { previewFitting } = await get("mount-edit");
    const { wing } = await get("living/fittings");
    const { exportPlayset, portableChoices } = await get("recipes");
    const { choicesFor, previewPlayset } = await get("playsets");
    const { previewLift } = await get("lift-edit");
    const { rigSetup } = await get("living/hoist");
    const { liftWorld } = await get("living/lift-world");
    const w = copy(common);
    one(w, "runner").data.anchor = w.entities.find((e) => e.kind === "cottage").id;
    const saved = copy(w);
    const light = previewFitting(w, native, "guide", "hub", { ...wing("hub"), drive: "light" });
    assert(light.notes.some((n) => n.includes("未供电")));
    const pack = exportPlayset(
      w,
      portableChoices(w).map((c) => c.key),
    );
    const island = relayWorld(true);
    one(island, "guest").data.anchor = island.entities.find((e) => e.kind === "cottage").id;
    const original = copy(island);
    const ids = { lit: "firefly", chilled: "keeper", resident: "guest" };
    const bindings = pack.slots.map(
      (slot) => choicesFor(island, slot).find((e) => e.id === ids[slot]).value,
    );
    const reuse = previewPlayset(island, native, pack, bindings);
    assert(reuse.forecast.includes("冰晶 · 获得 1 份电"));
    assert.deepEqual(island, original);
    assert.deepEqual(w, saved);
    const lifting = liftWorld("Anchor");
    const load = one(lifting, "ore");
    make(lifting, native.rock, -3, -3, { id: "rail", data: { anchor: load.id } });
    const prior = copy(lifting);
    const motion = previewLift(lifting, native, load, { ...rigSetup(load), gear: 2 });
    assert(motion.notes.some((n) => n.includes("碰到阻挡")));
    assert.deepEqual(lifting, prior);
    act(lifting, motion.confirm(lifting), motion.label);
    next(lifting);
    assert.equal(load.hoist.last.result, "contact");
  }
  const stock = (w) => one(w, "blossom").port.profile.stock[0].amount;
  const base = copy(common);
  const normal = compare(common, relationPhrase("优先冷藏"));
  assert.equal(normal.first.canRaise, true);
  assert.match(normal.first.note, /星灯（优先级 9）/);
  const unchanged = finish(normal);
  assert.match(unchanged.note, /表中结果相同/);
  assert.equal(field(unchanged, "菇篮 · 鲜度").after, "73%");
  assert.equal(field(unchanged, "小橙 · 到家").after, "19:27");
  const max = compare(common, relationPhrase("优先冷藏，优先级 10"));
  const delayed = finish(max);
  assert.match(delayed.note, /鲜度高 27 个百分点，小橙在这段时间内没到家/);
  assert.equal(field(delayed, "小橙 · 到家").after, "尚未到家");
  assert.equal(field(delayed, "菇篮 · 鲜度").after, "100%");
  assert.deepEqual(common, base);
  const outcomes = [];
  for (const draft of [manual, aim, JSON.parse(JSON.stringify(manual))]) {
    const w = copy(common),
      before = copy(w);
    const response = compare(w, draft);
    const outlook = finish(response);
    assert.match(outlook.note, /菇篮的鲜度高 1 个百分点，小橙晚到 3 分钟/);
    assert.deepEqual(field(outlook, "菇篮 · 鲜度"), {
      label: "菇篮 · 鲜度",
      before: "73%",
      after: "74%",
    });
    assert.deepEqual(field(outlook, "小橙 · 到家"), {
      label: "小橙 · 到家",
      before: "19:27",
      after: "19:30",
    });
    assert.deepEqual(before, w);
    const plan = response.verify(w);
    record(w, plan);
    assert.equal(stock(w), 90);
    assert.equal(w.minute, 1140);
    assert.throws(() => response.verify(w));
    const loaded = await restore(w);
    for (let i = 0; i < windowMinutes; i++) {
      next(w);
      next(loaded);
    }
    assert.equal(stock(w), 60);
    assert.equal(one(w, "basket").data.fresh, 74);
    assert.deepEqual(canonical(loaded), canonical(w));
    outcomes.push({ w, first: response.first, outlook });
  }
  assert.deepEqual(outcomes[0], outcomes[1]);
  assert.deepEqual(outcomes[1], outcomes[2]);
  // Check settled minutes, actual arrivals and freshness, including equal
  // priority rotation and expiry. No expectations are read from suggestions.
  for (let priority = 0; priority <= 10; priority++) {
    for (const duration of [0, 1, 4, 15, 30]) {
      const w = relayWorld(false),
        snapshot = copy(w);
      const draft = relationPhrase(
        "优先冷藏" + (duration ? "到 " + clock(w.minute + duration) : "") + "，优先级 " + priority,
      );
      const view = compare(w, draft),
        report = finish(view);
      assert.deepEqual(w, snapshot);
      record(w, view.verify(w));
      let minutes = 0,
        home;
      for (let i = 1; i <= 30; i++) {
        const bill = next(w);
        const output = bill.charges.find((c) => c.port === "basket.chilled");
        if (output.received > 0) minutes++;
        if (!home && !outside(w, one(w, "runner"))) home = w.minute;
        if (i === 1)
          assert.equal(field(view.first, "菇篮 · 鲜度").after, num(one(w, "basket"), "fresh") + "%");
      }
      assert.equal(field(report, "菇篮 · 冷藏").after, minutes + " 分钟");
      assert.equal(field(report, "菇篮 · 鲜度").after, one(w, "basket").data.fresh + "%");
      assert.equal(field(report, "小橙 · 到家").after, home ? clock(home) : "尚未到家");
    }
  }
  for (const change of [
    (w) => w.circuit.cursor++,
    (w) => w.minute++,
    (w) => {
      one(w, "blossom").port.profile.stock[0].amount = 0;
    },
    (w) => {
      one(w, "guide").data.visible = false;
    },
    (w) => {
      one(w, "basket").name = "New name";
    },
    (w) => {
      one(w, "basket").port.binding = "b999";
    },
    (w) => {
      w.traits.sky = true;
    },
    (w) => {
      w.circuit.loads[0].connected = false;
    },
    (w) => {
      w.programs[0].spec.priority = 1;
    },
  ]) {
    const w = copy(common),
      view = compare(w, aim);
    assert.throws(() => view.verify(copy(w)));
    view.later.next();
    change(w);
    const after = copy(w);
    assert.throws(() => view.verify(w), /重新预览/);
    assert.throws(() => finish(view), /重新预览/);
    assert.deepEqual(after, w);
  }
  {
    const w = copy(common);
    const draft = relationPhrase("优先冷藏");
    const plan = ready(w, draft);
    plan.operation.control.priority = 10;
    assert.throws(() => previewConsequences(w, native, plan));
    const request = relationPhrase("优先级改为 8");
    assert.equal(previewRelation(w, request).status, "choose");
    const id = w.programs[1].id;
    assert.equal(previewRelation(w, { ...request, id }).status, "same");
    const patch = compare(w, { ...relationPhrase("优先级改为 6"), id });
    const previous = copy(w.programs[1].spec);
    const chosen = patch.verify(w);
    record(w, chosen);
    assert.deepEqual(w.programs[1].spec, { ...previous, priority: 6 });
    act(w, chosen.reverse, "Undo");
    assert.deepEqual(w.programs[1].spec, previous);
    assert.equal(stock(w), 90);
  }
  // Never suggest that raising priority restores unavailable supply.
  for (const [problem, setup, reply] of [
    [
      "empty",
      (w) => {
        one(w, "blossom").port.profile.stock[0].amount = 0;
      },
      /库存已空/,
    ],
    [
      "missing",
      (w) => {
        w.circuit.sources = [];
      },
      /没有接入电源/,
    ],
    [
      "disconnected",
      (w) => {
        w.circuit.loads[1].connected = false;
      },
      /未接线/,
    ],
    [
      "idle",
      (w) => {
        one(w, "basket").data.servings = 0;
      },
      /无需冷藏/,
    ],
    [
      "inactive",
      (w) => {
        one(w, "blossom").port.profile.when = "day";
      },
      /没到供给时段/,
    ],
  ]) {
    const w = copy(common);
    setup(w);
    const { first } = compare(w, aim);
    assert.match(first.note, reply, problem);
    assert(!first.canRaise, problem);
  }
  {
    const w = copy(common);
    const different = make(w, native.rock, -3, -3, {
      id: "other",
      name: "菇篮",
      data: { food: "fruit", servings: 1, fresh: 92, decay: 0.3 },
    });
    applyAbility(w, different, { kind: "install", profile: appliance("chilled", 5) });
    assert.equal(previewRelation(w, aim).status, "choose");
    const picked = compare(w, { ...aim, target: "basket" });
    assert(field(picked.first, "菇篮 · basket · 冷藏"));
    assert.equal(picked.verify(w).operation.control.to, "basket.chilled");
  }
  {
    const w = copy(common);
    w.laws.push({ id: "custom", on: true, code: "not executed", active: [], memory: {}, affected: [] });
    const original = copy(w);
    const view = compare(w, aim);
    assert.equal(view.first, undefined);
    assert.equal(view.later, undefined);
    assert.match(view.reason, /自定义脚本/);
    assert(view.verify(w));
    assert.deepEqual(original, w);
  }
  {
    const w = start("Legacy", "blank", 2);
    w.minute = 1435;
    make(w, native.gem, 2, 0, { id: "old", data: { lit: false } });
    const view = compare(w, relationPhrase("开灯"));
    assert.match(view.first.note, /没有接入计量电路/);
    const later = finish(view);
    assert.equal(later.until, 1465);
    assert.equal(futureClock(1435, later.until), "次日 00:25");
    assert.equal(later.rows[0].after, "30 分钟");
    assert.equal(w.circuit, undefined);
    assert.equal(one(w, "old").data.lit, false);
  }
  console.log(
    "Rule comparisons: shared budgets, 55 alternatives, real arrivals, 30-minute forecasts, cancellation, stale edits and offline parity passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
