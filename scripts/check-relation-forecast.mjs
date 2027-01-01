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
  const { previewConsequences, previewGoal, futureClock, windowMinutes } =
    await get("relation-forecast");
  const {
    goalOptions,
    initialGoal,
    defineGoal,
    afterGoalEdit,
    afterGoalMinute,
    goalRows,
    readValue,
    shortfall,
  } = await get("island-goals");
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
  // The table must not round a near miss into an apparent success.
  {
    const w = copy(common);
    one(w, "basket").data.fresh = 73.999;
    const goal = defineGoal(w, { ...initialGoal(w), minutes: 1 }, "start");
    const project = () => previewConsequences(w, native, ready(w, aim), () => goal).first;
    const first = project();
    assert.equal(first.goals[1].afterMet, false);
    assert.equal(first.goals[1].gap, "还差 0.01 个百分点");
    assert.equal(field(first, "菇篮 · 鲜度").after, first.goals[1].after);
    one(w, "basket").data.servings = 0.5;
    one(w, "basket").data.fresh = 100;
    const empty = project();
    assert.equal(empty.goals[1].after, "没有存货");
    assert(!empty.goals[1].afterMet);
  }
  // Compare both sides with actually playing to the deadline. A 10-minute
  // deadline must not inherit the 30-minute readings or first arrival.
  for (const [minutes, already] of [
    [1, 0],
    [2, 0],
    [10, 0],
    [29, 0],
    [30, 0],
    [30, 3],
    [30, 27],
    [30, 29],
    [31, 1],
  ]) {
    const w = copy(common);
    const draft = initialGoal(w);
    draft.minutes = minutes;
    const source = goalOptions(w).find((o) => o.kind === "stock" && o.id === "blossom");
    draft.choices.push({ key: source.key, target: 80 });
    draft.choices[1].target = 94;
    const goal = defineGoal(w, draft, "snapshot-key");
    for (let i = 0; i < already; i++) {
      next(w);
      afterGoalMinute(goal, w);
    }
    goal.previous = [0, 50, 50];
    const saved = copy({ w, goal });
    const plan = ready(w, already ? relationPhrase("优先冷藏，优先级 10") : aim);
    const view = previewConsequences(w, native, plan, () => goal);
    const later = finish(view);
    assert.equal(view.due, goal.due);
    const scored = [view.first, later.atGoal, later].filter((p) => p?.goals);
    assert.equal(scored.length, 1);
    const [checkpoint] = scored;
    assert.equal(checkpoint.until, goal.due);
    assert.equal(checkpoint.from, w.minute);
    assert.equal(checkpoint.goals.length, 3);
    assert.equal(later.until, w.minute + windowMinutes);
    if (minutes === 10) {
      assert.deepEqual(
        checkpoint.goals.map((g) => g.beforeMet),
        [false, false, true],
      );
      assert.deepEqual(
        checkpoint.goals.map((g) => g.afterMet),
        [false, true, true],
      );
      assert.equal(field(checkpoint, "菇篮 · 鲜度").after, "94%");
      assert.equal(field(checkpoint, "小橙 · 到家").after, "尚未到家");
      assert.equal(field(later, "菇篮 · 鲜度").after, "74%");
      assert.equal(field(later, "小橙 · 到家").after, "19:30");
    }
    if (already >= 27) assert.equal(checkpoint.goals[0].after, "19:27 已到家");
    for (const side of ["before", "after"]) {
      const island = copy(w),
        active = copy(goal);
      if (side === "after") {
        const final = view.verify(w);
        record(island, final);
        afterGoalEdit(active, island, w.minute, [final.operation]);
      }
      do {
        next(island);
      } while (!afterGoalMinute(active, island));
      goalRows(island, active).forEach(({ item, value, met }, i) => {
        const row = checkpoint.goals[i];
        assert.equal(row[side], readValue(item, value, goal.start));
        assert.equal(row[side + "Met"], met);
        if (side === "after") assert.equal(row.gap, shortfall(item, value));
      });
    }
    assert.deepEqual({ w, goal }, saved);
    assert(!JSON.stringify(previewGoal(goal)).includes("snapshot-key"));
    assert(!("previous" in previewGoal(goal)));
  }
  {
    const w = copy(common);
    const create = (minutes) => defineGoal(w, { ...initialGoal(w), minutes }, "start");
    let goal = create(31);
    const preview = () => previewConsequences(w, native, ready(w, aim), () => goal);
    const distant = preview();
    assert.equal(distant.due, w.minute + 31);
    assert.equal(distant.first.goals, undefined);
    assert.equal(finish(distant).goals, undefined);
    for (const change of [
      () => {
        goal = undefined;
      },
      () => {
        goal = create(10);
      },
      () => {
        goal.criteria[1].target = 99;
      },
      () => {
        goal.lost = ["basket"];
      },
      () => {
        goal.stopped = "clock";
      },
    ]) {
      goal = create(30);
      const prior = preview();
      change();
      assert.throws(() => prior.verify(w), /目标已改变/);
      assert.throws(() => finish(prior), /目标已改变/);
    }
    assert.equal(preview().due, undefined);
    goal = create(1);
    goal.lost = ["basket"];
    assert.equal(preview().first.goals[1].after, "原对象已移除");
    next(w);
    afterGoalMinute(goal, w);
    assert.equal(preview().due, undefined);
    assert.equal(finish(preview()).goals, undefined);
  }
  {
    const w = copy(common);
    w.minute = 1435;
    const goal = defineGoal(w, { ...initialGoal(w), minutes: 10 }, "start");
    const view = previewConsequences(w, native, ready(w, relationPhrase("优先冷藏")), () => goal);
    const checkpoint = finish(view).atGoal;
    assert.equal(futureClock(w.minute, checkpoint.until), "次日 00:05");
    assert.equal(checkpoint.goals.length, 2);
  }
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
    const goal = defineGoal(w, initialGoal(w), "start");
    const observed = previewConsequences(w, native, ready(w, aim), () => goal);
    assert.equal(observed.first, undefined);
    assert.equal(observed.later, undefined);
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
    "Rule comparisons: shared budgets, 55 alternatives, arrivals, exact goal deadlines, 30-minute forecasts, cancellation, stale edits and offline parity passed.",
  );
} finally {
  globalThis.fetch = original;
  await server.close();
}
