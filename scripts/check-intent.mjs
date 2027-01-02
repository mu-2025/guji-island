// These checks exercise the same queue and wire adapters as check-dialogue, including
// the first unquoted turn. A rejection must happen before preview, repair or commit.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { checkColors } from "./check-colors.mjs";
import { checkSegments } from "./check-segments.mjs";
import { checkProgress } from "./check-progress.mjs";
import { checkFollow } from "./check-follow.mjs";
import { checkTopics } from "./check-topics.mjs";

const first = "My favorite color is purple.";
const why = "Why that color?";
const explanation = "Purple is a rich color.";
const claim = "I changed the tree.";
const paint = (id, color = "#309c94") => ({ op: "change", id, data: { color } });
const remove = { op: "remove", id: "tree" };
const reply = (ops = [], en = explanation, cn = "紫色很浓郁。", coach, extras = "") =>
  "@@reply " + JSON.stringify({ en, cn, coach }) + "\n" + extras + "@@world\n" + JSON.stringify(ops);

export async function checkIntent(load, connectionId, scenes, respond, site) {
  const { start, make, native, capacity } = await load("engine/library");
  const { candidate } = await load("repair/candidate");
  const { parse } = await load("engine/proposal");
  const { edit, inspectWork } = await load("engine/changes");
  const { CreationQueue } = await load("engine/queue");
  const waiting = async (done) => {
    for (let n = 0; !done() && n < 500; n++) await delay(2);
    assert(done(), "Queue did not settle");
  };

  function fixture(mode = "dialogue") {
    const w = start("Test", "blank", 52);
    make(w, native.cottage, -2, 1, { name: "Nest", id: "house" });
    make(w, native.grove, 2, 1, { name: "Pip", id: "tree" });
    const commits = [],
      repairs = [],
      prompts = [],
      notices = [];
    const g = {
      w,
      selected: "house",
      selectionVersion: 0,
      speed: 1,
      playing: 1,
      say(en, cn) { this.words = {en,cn}; },
      library: native,
      recipes: [],
      queue: [],
      draft: "",
      pause() {
        this.paused = true;
        this.speed = 0;
      },
      play(speed = 1) {
        this.paused = false;
        this.speed = this.playing = speed;
      },
      undo() {
        this.undone = true;
        this.replyTo = undefined;
        queue.abortAll();
      },
      repair: {
        resolveMatching() {},
        keep() {
          repairs.push("draft");
        },
      },
      notify() {},
      retain() {},
      toast(s) {
        notices.push(s);
      },
      warn(s) {
        this.error = s;
        notices.push(s);
      },
      draftText(s) {
        this.draft = s;
      },
      cancelReply() {
        this.replyTo = undefined;
      },
      dismiss() {
        this.failed = undefined;
        this.error = "";
      },
      quote(item) {
        const { request, answer, replyOnly } = item;
        const quote = {
          request,
          answer,
          original: replyOnly.original || request,
          selected: replyOnly.selected,
        };
        queue.bindOffer(item, quote);
        return quote;
      },
      commit(work, title, lib) {
        const next = structuredClone(this.w);
        const ids = edit(next, lib, work, title);
        this.w = next;
        commits.push(work);
        return ids;
      },
    };
    const queue = new CreationQueue(g);
    if (mode === "dialogue") {
      queue.session.start(connectionId, {
        original: first,
        request: first,
        answer: "You like purple.",
        selected: "house",
      });
    } else if (mode === "manual") {
      g.replyTo = { request: first, original: first, selected: "house", answer: "You like purple." };
    }
    async function send(text, output, { during, confirm, direct, dictated, audio } = {}) {
      const previous = scenes.length;
      g.draft = text;
      respond(() => {
        during?.(g);
        return output;
      });
      queue.enqueue(text, audio, direct, undefined, g.replyTo, { connectionId, dictated });
      await waiting(() => !g.active || g.active.removal);
      if (g.active?.removal) {
        prompts.push(g.active.removal.names);
        if (confirm) confirm(g, g.active.removal);
        else queue.cancel(g.active);
        await waiting(() => !g.active);
      }
      assert(scenes.length - previous <= 1, "Unexpected automatic follow-up");
      return scenes.length - previous;
    }
    return { g, queue, send, commits, repairs, prompts, notices, load };
  }

  await checkColors({ fixture, reply, scenes, connectionId, make, native, site });
  await checkTopics({ load, fixture, reply, scenes, connectionId, site });
  await checkFollow({ fixture, reply, make, native, connectionId });
  await checkProgress({ fixture, make, native, load, reply });
  await checkSegments({ fixture, reply, scenes, connectionId, site });

  async function blocked(mode, text, output, options = {}) {
    const { g, queue, send, commits, repairs, prompts, notices } = fixture(mode);
    const before = structuredClone(g.w),
      quote = g.replyTo,
      turns = queue.session.turns.length;
    const label = mode + ": " + text + " / " + output.slice(0, 145);
    const calls = await send(text, output, options);
    if (text === why || text === first) assert.equal(calls, 1, label);
    assert.equal(commits.length, 0, label);
    assert.deepEqual(g.w, before, label);
    assert.deepEqual(prompts, [], label);
    assert.deepEqual(repairs, [], label);
    assert.equal(g.replyTo, quote, label);
    assert.equal(queue.session.turns.length, turns, label);
    if (!options.dictated) assert.equal(g.draft, text, label);
    assert(notices.length && !notices.some((s) => s.includes(claim)), label);
  }

  for (const mode of ["ordinary", "manual", "dialogue"]) {
    const { g, queue, send } = fixture(mode);
    const beforeTurns = queue.session.turns.length;
    assert.equal(await send(why, reply()), 1);
    assert.equal(g.w.archive.at(-1).answer, explanation);
    assert.equal(g.w.archive.at(-1).status, "chat");
    assert.equal(g.replyTo, undefined);
    assert.equal(queue.session.turns.length, beforeTurns + (mode === "dialogue" ? 1 : 0));
    await blocked(mode, why, reply([paint("tree")]));
    await blocked(mode, why, reply([paint("house")], claim));
    await blocked(mode, why, reply([], claim));
    await blocked(mode, why, reply([], "Should I remove Pip?"));
    await blocked(mode, why, reply([remove]));
    await blocked(mode, "Don’t paint it.", reply([paint("house")]));
    await blocked(mode, "Yes.", reply([paint("tree")]));
    await blocked(mode, "Actually, green instead.", reply([paint("house")]));
  }
  await blocked("ordinary", first, reply([paint("tree")]));
  // A request for information is still a question without a question mark.
  for (const text of [
    "I want to know why Nest is orange.",
    "I’d like to find out what color it is.",
    "Give me a hint.",
    "Give me an explanation.",
    "I want purple.",
    "I would like sky blue.",
    "Keep Pip.",
    "Please keep the tree as it is.",
    "Make Nest teal instead.",
  ]) {
    await blocked("dialogue", text, reply([paint("tree")]));
    const { g, send } = fixture("ordinary");
    assert.equal(await send(text, reply()), 1, text);
    assert.equal(g.w.archive.at(-1)?.answer, explanation, text);
  }
  for (const words of [
    "Maybe purple.",
    "The green one.",
    "That one.",
    "Same as before.",
    "Just tell me why.",
    "Purple is my favorite.",
    "I’d prefer green.",
    "No thanks.",
    "Can you change it?",
    "Should we move Pip?",
    "Could you tell me what you did?",
    "Keep it as it is.",
    "Use that color for the roof.",
    "Can you paint the roof green?",
    "Make it brighter.",
    "Paint Nest teal and move Pip.",
    "How about painting Nest teal",
    "Do it.",
  ])
    await blocked("dialogue", words, reply([paint("house")]));
  await blocked("ordinary", "Paint Nest teal?", reply([paint("house")]));
  await blocked("ordinary", why, "heard Paint Nest teal.\n" + reply([paint("house")]));
  if (connectionId === undefined) {
    await blocked("dialogue", "", "heard Why that color?\n" + reply([paint("tree")]), {
      audio: "synthetic-audio",
      direct: true,
    });
  }
  await blocked("ordinary", "Can you explain that color?", reply([paint("tree")]), { direct: true });
  await blocked("manual", why, reply([paint("tree")]), { dictated: true });
  for (const text of [
    "No, please keep it. Is there another way?",
    "Not green.",
    "Please don't paint Nest.",
    "If it rains, paint it.",
    "Paint Nest teal?",
    "Continue.",
    "What color did I choose?",
    "Yes, please remove it and finish my original request in the same step.",
  ])
    await blocked("dialogue", text, reply([paint("house")]));
  for (const op of [
    { op: "env", data: { hour: 0 } },
    { op: "move", id: "tree", x: 2, z: 2 },
    { op: "create", kind: "rock" },
    { op: "cancel", id: "task" },
    { op: "forget", id: "rule" },
    { op: "hunt", id: "tree", target: "house" },
  ])
    await blocked("ordinary", why, reply([op]));
  for (const extra of [
    '@@reuse {"key":"none","id":"again"}',
    '@@rule {"id":"rule","title":"Foo","en":"Foo"}' + "\nreturn;",
    '@@revise {"id":"house"}' + "\nreturn {};",
    '@@asset {"kind":"model","title":"New","en":"New"}' + "\nreturn {};",
    '@@blueprint {"kind":"new_lamp","template":"lamp","title":"Lamp","en":"Lamp"}',
  ])
    await blocked("ordinary", why, reply([], explanation, "解释", undefined, extra + "\n"));
  await blocked("ordinary", why, '@@reply {"en":"OK","cn":"好"}\n@@world\n[');
  // A known operation with no executable proposal can be rephrased, just
  // like a rejected write. A real clarification is a normal dialogue turn.
  for (const mode of ["ordinary", "manual", "dialogue"]) {
    for (const text of ["Paint Nest teal.", "Add a rock."])
      await blocked(mode, text, reply([], "I could not do that."), { direct: true });
  }
  {
    const { g, queue, send } = fixture();
    await send("Paint Nest teal.", reply([], "Which shade of teal?"), { direct: true });
    assert.equal(g.w.archive.at(-1)?.answer, "Which shade of teal?");
    assert.equal(queue.session.turns.length, 2);
  }

  for (const output of [
    reply([], "I've painted the tree."),
    reply([], "The tree has been removed."),
    reply([], "I’ve just recolored it."),
    reply([], "Done!"),
    reply([], "I did it."),
    reply([], "The tree is now teal."),
    reply([], "The tree is teal now."),
    reply([], "It's teal now."),
    reply([], "The rabbit has reached the lamp."),
    reply([], "Pip has already arrived."),
    reply([], "I've delivered the fruit."),
    reply([], explanation, "小兔已经到达了路灯旁。"),
    reply([], "I've made the tree teal."),
    reply([], "We turned the roof sky blue."),
    reply([], explanation, "屋顶现在已经是紫色了。"),
    reply([], "Pip has been moved."),
    reply([], explanation, "我把树改好了。"),
    reply([], explanation, "树已经变成了青色。"),
    reply([], "We moved Nest."),
    reply([], explanation, "我已经把树改成了青色。"),
    reply([], explanation, "解释", { natural: claim }),
    reply([], explanation, "解释", {
      natural: why,
      chunks: [{ text: "color", meaning: "我已删除了小树。" }],
    }),
  ])
    await blocked("dialogue", why, output);
  for (const line of [
    "I changed my mind.",
    'In the story, she said "I changed the tree."',
    "I didn't change the tree.",
    "I made a mistake.",
    "I changed nothing.",
    "I have changed nothing on the island.",
    "Pip has not arrived yet.",
    "Has Pip arrived?",
    "The tree is teal because it reflects blue light.",
    "I would have made the tree green.",
    "The word green is a color.",
    'She said "I made the tree teal."',
    "Would you like to learn about green?",
  ]) {
    const { g, send } = fixture();
    await send(why, reply([], line));
    assert.equal(g.w.archive.at(-1)?.answer, line);
  }

  const instruction = "Paint Nest teal.";
  for (const ops of [
    [paint("tree")],
    [paint("house", "#77c745")],
    [paint("house"), paint("tree")],
    [{ ...paint("house"), x: 1 }],
    [{ ...paint("house"), name: "Other" }],
    [{ op: "change", id: "house", data: { color: "#309c94", size: 3 } }],
    [remove],
  ])
    await blocked("dialogue", instruction, reply(ops), { direct: true });
  await blocked("ordinary", instruction, reply([paint("tree")]), { direct: true });
  await blocked("dialogue", instruction, reply([], claim), { direct: true });
  await blocked(
    "dialogue",
    instruction,
    reply(
      [paint("house")],
      explanation,
      "好",
      undefined,
      '@@rule {"id":"other","title":"Other","en":"Other"}\nreturn;\n',
    ),
    { direct: true },
  );
  await blocked(
    "dialogue",
    instruction,
    reply(
      [paint("house")],
      explanation,
      "好",
      undefined,
      '@@asset {"kind":"new_tree","title":"Tree","en":"Tree"}\nreturn {};\n',
    ),
    { direct: true },
  );
  await blocked("dialogue", "Can you paint it teal?", reply([paint("tree")]), { direct: true });
  await blocked("dialogue", "I want you to paint Nest teal.", reply([paint("tree")]), { direct: true });
  for (const text of [
    instruction,
    "Can you paint it teal?",
    "I want you to paint Nest teal.",
    "I’d like to paint Nest teal.",
    "I would like to paint Nest teal.",
  ]) {
    const { g, send, commits } = fixture();
    const tree = structuredClone(g.w.entities.find((e) => e.id === "tree"));
    assert.equal(
      await send(text, reply([paint("house")], claim, "我改了树。", { natural: claim }), {
        direct: true,
      }),
      1,
    );
    assert.equal(commits.length, 1);
    assert.equal(g.w.entities.find((e) => e.id === "house").data.color, "#309c94");
    assert.deepEqual(
      g.w.entities.find((e) => e.id === "tree"),
      tree,
    );
    assert.equal(g.replyTo, undefined);
    assert(!JSON.stringify(g.w.archive).includes(claim));
    assert(!JSON.stringify(g.w.archive).includes("我改了树"));
    assert.equal(g.w.archive.at(-1).coach, undefined);
  }
  // Check locally understood world edits and batches, including the correct
  // proposal, a split batch and an unrelated write hiding inside an edit.
  const rain = { op: "env", data: { weather: "rain" } };
  const rock = { op: "create", kind: "rock" };
  for (const words of ["Make it rain.", "Add two rocks."])
    await blocked("dialogue", words, reply([paint("tree")]), { direct: true });
  await blocked("dialogue", "Make it rain.", reply([{ op: "env", data: { weather: "snow" } }]), { direct: true });
  await blocked("dialogue", "Make it rain.", reply([{ op: "env", data: { weather: "rain", hour: 9 } }]), { direct: true });
  await blocked("dialogue", "Make it rain.", reply([rain, paint("tree")]), { direct: true });
  await blocked("dialogue", "Add two rocks.", reply([rock]), { direct: true });
  await blocked("dialogue", "Add two rocks.", reply([rock, { op: "create", kind: "grove" }]), { direct: true });
  await blocked("dialogue", "Add two rocks.", reply([{ ...rock, count: 2 }, paint("tree")]), { direct: true });
  await blocked("dialogue", "Add two rocks.", reply([{ ...rock, count: 3 }]), { direct: true });
  await blocked("dialogue", "Add two rocks.", reply([], "Should I remove Pip?"), { direct: true });
  for (const ops of [[rain], [{ ...rock, count: 2 }], [rock, rock]]) {
    const { g, send, commits } = fixture();
    const weather = ops[0].op === "env";
    const words = weather ? "Make it rain." : "Add two rocks.";
    assert.equal(await send(words, reply(ops), { direct: true }), 1, words);
    assert.equal(commits.length, 1, words);
    if (weather) assert.equal(g.w.env.weather, "rain");
    else assert.equal(g.w.entities.filter((e) => e.kind === "rock").length, 2);
    assert.equal(g.replyTo, undefined);
  }
  {
    const { g, queue, send, commits } = fixture();
    await send(why, reply([], claim));
    assert.equal(queue.session.turns.length, 1);
    await send(why, reply());
    assert.equal(commits.length, 1);
    assert.equal(queue.session.turns.length, 2);
    assert(!JSON.stringify(scenes.at(-1)).includes(claim));
  }
  for (const during of [
    (g) => {
      g.selected = "tree";
    },
    (g) => {
      g.selectionVersion += 2;
    },
    (g) => {
      g.w.entities = structuredClone(g.w.entities);
    },
    (g) => {
      g.w.entities.find((e) => e.id === "house").data.color = "#ffaa77";
    },
    (g) => {
      g.w.entities.find((e) => e.id === "house").fx.hidden = true;
    },
    (g) => {
      g.w.entities.find((e) => e.id === "house").name = "Other";
    },
  ]) {
    for (const mode of ["ordinary", "dialogue"]) {
      const { send, commits, repairs } = fixture(mode);
      await send(instruction, reply([paint("house")]), { during, direct: true });
      assert.equal(commits.length, 0);
      assert.equal(repairs.length, 0);
    }
  }
  // Exercise the public queue before using implementation-specific helpers.
  const { acceptRemoval, keepObject, intent, checkWrites, Refused } = await load("engine/intent");
  const { prepare } = await load("engine/revisions");
  // The saved-cue button submits an ordinary line. Only the enabled law
  // should hear it, and a quoted greeting must not grant a provider a signal.
  for (const mode of ["ordinary", "manual", "dialogue"]) {
    const { g, send, commits } = fixture(mode);
    const cue = "Hello!";
    const signal = { op: "signal", id: "greet", name: cue };
    const law = { id: signal.id, title: "Greeting", code: "if (called) return;", cues: [cue] };
    g.w.laws.push({ ...law, on: true }, { ...law, id: "paused", on: false });
    if (mode !== "manual") {
      assert.equal(await send(cue, reply([paint("tree")])), 0, "Saved cue called the provider");
      assert.deepEqual(commits[0].ops, [signal]);
      assert.equal(g.w.laws[0].signal?.words, cue);
      assert.equal(g.w.laws[1].signal, undefined);
      g.w.laws[0].signal = undefined;
      for (const text of ["Hello?", "Hello there!"]) {
        assert.equal(await send(text, reply()), 1, text);
        assert.equal(g.w.laws[0].signal, undefined);
      }
      g.w.laws[0].on = false;
      assert.equal(await send(cue, reply()), 1);
      assert.equal(g.w.laws[0].signal, undefined);
    } else {
      assert.equal(await send(cue, reply([signal])), 1);
      assert.equal(commits.length, 0);
      assert.equal(g.w.laws[0].signal, undefined);
    }
  }
  // The English helper suggests a typographic apostrophe. The same creation
  // request must work when typed, pasted, or expanded into full words.
  for (const prefix of ["I'd like", "I’d like", "I would like"]) {
    const { g, send, commits } = fixture();
    const text = prefix + " to create a sky whale.";
    const scope = intent(g.w, native, text, g.selected);
    assert.notEqual(scope.kind, "chat", text);
    checkWrites(scope, parse(reply([{ op: "create", kind: "island_whale_v1" }])));
    assert.throws(() => checkWrites(scope, parse(reply([remove]))), Refused);
    const add = prefix + " to create a rock.";
    assert.equal(await send(add, reply([{ op: "create", kind: "rock" }]), { direct: true }), 1);
    assert.equal(commits.length, 1, add);
    assert.equal(g.w.entities.filter((e) => e.kind === "rock").length, 1, add);
    assert.equal(g.w.archive.at(-1).request, add);
    for (const words of [
      " to know how to create a rock.",
      " an example.",
      " green.",
      " not to create it.",
      " to paint Nest teal.",
    ])
      await blocked("dialogue", prefix + words, reply([paint("tree")]));
  }
  // The chat view rechecks the latest clarification against a changing island.
  const { RepairDesk } = await load("repair/desk");
  {
    const { g, send } = fixture();
    await send("Paint it teal.", reply([], "Which shade of teal?"), { direct: true });
    const item = g.w.archive.at(-1);
    assert.equal(item.replyOnly.selected, "house");
    const desk = new RepairDesk(g);
    const available = () => desk.canRepair(item.request, item.replyOnly.selected);
    const house = g.w.entities.find((e) => e.id === "house");
    const initial = house.data.color;
    assert.equal(available(), true);
    house.fx.tint = "#b288ef";
    assert.equal(available(), false);
    delete house.fx.tint;
    house.data.color = "#309c94";
    assert.equal(available(), false);
    desk.absent(item);
    assert.equal(desk.issue, undefined);
    house.data.color = initial;
    assert.equal(available(), true);
  }
  // Politeness must not turn an explicit makeover into a read-only question.
  for (const stale of [false, true]) {
    const { send, commits, repairs } = fixture();
    const resize = { op: "change", id: "house", data: { size: 1.5 } };
    const during = (g) => {
      if (stale) g.selectionVersion += 2;
    };
    await send("Could you reshape it to one and a half times its size?", reply([resize]), {
      during,
    });
    assert.equal(commits.length, stale ? 0 : 1);
    assert.equal(repairs.length, 0);
  }
  for (const text of [
    "Transform the cottage into a castle.",
    "Could you transform the cottage into a castle?",
    "Can you please redesign Nest with a tower?",
    "Would you turn it into a castle?",
    "Will you edit Nest to add a tower?",
  ]) {
    const { g } = fixture();
    const scope = intent(g.w, native, text, g.selected);
    assert.equal(scope.kind, "creative", text);
    const work = parse(
      reply(
        [],
        "A tower.",
        "一座塔。",
        undefined,
        '@@revise {"id":"house"}\nroot.add(new THREE.Mesh());\n',
      ),
    );
    checkWrites(scope, work);
    prepare(g.w, native, work, g.selected, text);
    checkWrites(scope, work);
    edit(g.w, inspectWork(work, native), work, text);
    assert(g.w.entities.find((e) => e.id === "house").visual, text);
    assert(!g.w.entities.find((e) => e.id === "tree").visual, text);
    assert.throws(() => checkWrites(scope, parse(reply([remove]))), Refused);
    if (text.endsWith("?")) {
      assert.throws(() => checkWrites(scope, parse(reply([paint("tree")]))), Refused);
      const wrong = '@@revise {"id":"tree"}\nroot.add(new THREE.Mesh());\n';
      assert.throws(
        () => checkWrites(scope, parse(reply([], "A tower.", "一座塔。", undefined, wrong))),
        Refused,
      );
    }
  }
  for (const text of [
    "Could you explain how to transform the cottage into a castle?",
    "Would you give me a hint?",
    "Can you change it?",
    "Could you move to Nowhere?",
    "Can you make sense of this color?",
    "Could you transform it?",
    "Could you transform the missing cottage into a castle?",
    "Could you please not transform it?",
  ])
    await blocked("dialogue", text, reply([paint("tree")]));
  for (const text of [
    "Create a flower that glows only when it rains.",
    "Add a sky whale.",
    "Make it rain.",
    "Make it glow a little brighter.",
    "Have Guji take one step at a time.",
    "Give it a scarf.",
    "When it rains, turn on the lamp.",
    "Let the rabbit pause every few steps.",
  ]) {
    const { g } = fixture();
    assert.notEqual(intent(g.w, native, text, g.selected).kind, "chat", text);
  }
  for (const change of ["forget", "cancel"]) {
    for (const stale of [false, true]) {
      const { g, send, commits, prompts } = fixture();
      const law = change === "forget";
      const key = law ? "laws" : "programs";
      const item = law
        ? { id: "test", title: "Clouds", code: "return;", on: false }
        : { id: "test", kind: "task", name: "Clouds", spec: { to: "sky.wind", value: 1 }, on: true };
      g.w[key] = [item];
      await send(law ? "Forget Clouds." : "Cancel Clouds.", reply([{ op: change, id: "test" }]), {
        confirm: (state, prompt) => {
          if (stale) state.w[key] = structuredClone(state.w[key]);
          prompt.proceed();
        },
      });
      assert.equal(prompts.length, 1, change);
      assert.equal(commits.length, Number(!stale), change);
    }
  }
  await blocked("dialogue", "Remove Nest.", reply([remove]));
  await blocked("dialogue", "Remove this cottage.", reply([remove]));
  await blocked("dialogue", "Remove Pip.", reply([{ ...remove, id: "house" }]));
  await blocked("dialogue", "Add a rock.", reply([paint("house")]), { direct: true });
  await blocked("dialogue", "Add a rock.", reply([], "Should I remove Pip?"), { direct: true });
  await blocked(
    "dialogue",
    "Remove Pip.",
    reply(
      [remove],
      explanation,
      "好",
      undefined,
      '@@asset {"kind":"new","title":"Other","en":"Other"}\nreturn {};\n',
    ),
  );
  {
    const { g, send, prompts, commits } = fixture("ordinary");
    await send("Remove this cottage.", reply([{ ...remove, id: "house" }]));
    assert.deepEqual(prompts, [["Nest"]]);
    assert.equal(commits.length, 0);
    assert.equal(g.draft, "Remove this cottage.");
  }
  await blocked("dialogue", "Remove Pip.", reply([remove, paint("house")]));
  for (const choice of ["cancel", "changed", "confirm"]) {
    const { g, send, prompts, commits } = fixture();
    const before = g.replyTo;
    await send("Remove Pip.", reply([remove]), {
      confirm:
        choice === "cancel"
          ? undefined
          : (state, prompt) => {
              if (choice === "changed") state.selected = "tree";
              prompt.proceed();
            },
    });
    assert.deepEqual(prompts, [["Pip"]]);
    assert.equal(commits.length, Number(choice === "confirm"));
    assert.equal(
      g.w.entities.some((e) => e.id === "tree"),
      choice !== "confirm",
    );
    if (choice === "cancel") assert.equal(g.replyTo, before);
  }
  for (const mode of ["manual", "dialogue"]) {
    const { g, queue, send, commits } = fixture(mode);
    const q = g.replyTo;
    const before = queue.session.turns.length;
    for (const words of ["Pause time.", "Resume time."]) {
      assert.equal(await send(words, reply([paint("house")])), 0);
      assert.equal(g.paused, words === "Pause time.");
      assert.equal(g.replyTo, q);
      assert.equal(commits.length, 0);
    }
    assert.equal(
      await send(why, reply(), {
        during() {
          throw new DOMException("simulated timeout", "TimeoutError");
        },
      }),
      1,
    );
    assert.equal(g.failed.replyTo, q);
    assert.equal(g.replyTo, q);
    assert.equal(g.draft, why);
    assert.equal(commits.length, 0);
    await send(why, reply());
    assert.equal(commits.length, 1);
    assert.equal(queue.session.turns.length, before + (mode === "dialogue" ? 1 : 0));
  }
  {
    const { g, send, commits } = fixture();
    const q = g.replyTo;
    await send(why, reply([paint("tree")]), {
      dictated: true,
      during: (state) => {
        state.draft = "";
      },
    });
    assert.equal(g.draft, why);
    assert.equal(g.replyTo, q);
    assert.equal(commits.length, 0);
  }
  {
    const { g, send, commits } = fixture();
    await send(why, reply([paint("tree")]), {
      during: (game) => {
        game.draft = "Next question";
      },
    });
    assert.equal(g.draft, "Next question");
    assert.equal(commits.length, 0);
    const issue = { kind: "draft", request: why, selected: g.selected };
    assert.throws(() => candidate(g, issue, parse(reply([paint("house")]))));
    assert.throws(() => candidate(g, { ...issue, request: instruction }, parse(reply([paint("tree")]))));
  }

  const ask = "Should I remove Pip?";
  const create = { op: "create", kind: "rock", id: "pebble" };
  {
    const { g, send, queue } = fixture();
    const max = capacity(g.w).maxTotal;
    while (g.w.entities.length < max)
      make(g.w, native.rock, 1, 1, { name: "Rock " + g.w.entities.length });
    const prompt = "The island is full. " + ask;
    await send("Add a rock.", reply([], prompt, "小岛满了。要移走 Pip 吗？"), { direct: true });
    assert(g.replyTo && queue.canReplace(g.replyTo, connectionId));
    assert.equal(g.w.archive.at(-1).answer, prompt);
    assert.equal(queue.session.turns.length, 2);
    const old = g.replyTo;
    g.draft = acceptRemoval;
    queue.newTopic();
    assert.equal(g.draft, "");
    assert(!queue.canReplace(old, connectionId));
    assert.equal(await send(acceptRemoval, reply([remove, create])), 0);
    assert.equal(g.w.archive.length, 1);
    assert(g.w.entities.some((e) => e.id === "tree"));
  }
  for (const choice of [
    "accept",
    "decline",
    "cancel",
    "wrong",
    "kind",
    "extra",
    "empty",
    "stale",
    "other",
    "reopen",
    "copied",
  ]) {
    const { g, queue, send, commits, prompts } = fixture();
    const max = capacity(g.w).maxTotal;
    while (g.w.entities.length < max)
      make(g.w, native.rock, 1, 1, { name: "Rock " + g.w.entities.length });
    assert.equal(await send("Add a rock.", reply([], ask, "要移走 Pip 吗？"), { direct: true }), 1);
    const quoted = g.replyTo;
    assert(quoted && queue.canReplace(quoted, connectionId), choice);
    assert(!queue.canReplace(structuredClone(quoted), connectionId));
    const before = structuredClone(g.w);
    if (choice === "stale") g.selectionVersion++;
    if (choice === "other") g.w = structuredClone(g.w);
    if (choice === "copied") g.replyTo = structuredClone(quoted);
    if (choice === "reopen") {
      queue.clearOffer();
      g.replyTo = g.quote(g.w.archive.at(-1));
    }
    const expired = ["other", "stale", "reopen", "copied"].includes(choice);
    const proposal =
      choice === "wrong"
        ? [{ ...remove, id: "house" }, create]
        : choice === "kind"
          ? [remove, { ...create, kind: "grove" }]
          : choice === "extra"
            ? [remove, create, paint("house")]
            : choice === "empty"
              ? [remove]
              : [remove, create];
    const calls = await send(choice === "decline" ? keepObject : acceptRemoval, reply(proposal), {
      confirm: choice === "accept" ? (_, prompt) => prompt.proceed() : undefined,
    });
    assert.equal(calls, expired ? 0 : 1, choice);
    assert.deepEqual(prompts, ["accept", "cancel"].includes(choice) ? [["Pip"]] : [], choice);
    assert.equal(commits.length, choice === "accept" ? 2 : 1, choice);
    assert(!queue.canReplace(quoted, connectionId));
    if (choice === "accept") {
      assert(g.w.entities.some((e) => e.id === "pebble"));
      assert(!g.w.entities.some((e) => e.id === "tree"));
    } else assert.deepEqual(g.w, before);
    assert.equal(await send(acceptRemoval, reply([remove, create])), 0);
  }
}
