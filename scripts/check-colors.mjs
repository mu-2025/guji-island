// Full, custom and v1 run these through the actual creation queue in check-dialogue.
import assert from "node:assert/strict";

const roof = "Use that color for the roof.";
const ask = "What color did I say?";
const green = "Actually, green instead. Don't paint anything.";
const why = "Why is Nest orange?";
const mixed = "What is my favorite color now, and did you repaint Pip?";
const paint = (color, id = "house") => ({ op: "change", id, data: { color } });
const purple = paint("#b288ef"),
  corrected = paint("#77c745");
const home = (g) => g.w.entities.find((e) => e.id === "house");

export async function checkColors({
  fixture,
  reply,
  scenes,
  connectionId,
  make,
  native,
  site,
}) {
  // Collect all three user-visible failures before asserting the result.
  const a = fixture(),
    b = fixture(),
    c = fixture();
  await a.send(ask, reply([], "You said purple.", "你说的是紫色。"));
  const old = structuredClone(a.g.w);
  const calls = await a.send(roof, reply([purple], "I'll paint Nest's roof purple!"));
  await b.send(green, reply([], "Green is your favorite.", "你喜欢绿色。"));
  await b.send(why, reply([], "Orange is the usual color.", "默认是橙色。"));
  const before = structuredClone(b.g.w);
  const wrong = "You said purple. I didn't repaint Pip.";
  await b.send(mixed, reply([], wrong, "你喜欢紫色。我没给树刷漆。", { natural: "You like purple." }));
  const recall = b.g.w.archive.at(-1);
  await c.send("Paint Nest teal.", reply([paint("#309c94")], "I painted Pip."), { direct: true });
  assert.deepEqual(
    {
      roof: home(a.g).data.color,
      correction: recall.answer,
      receipt: c.g.w.archive.at(-1)?.answer,
    },
    {
      roof: "#b288ef",
      correction: "You said green. I didn't repaint Pip in this chat.",
      receipt: "Nest's roof is now teal.",
    },
  );
  assert.equal(calls, 1);
  assert.equal(a.g.replyTo, undefined);
  assert.equal(a.g.w.history.length, old.history.length + 1);
  const row = a.g.w.archive.at(-1);
  assert.equal(row.answer, "Nest's roof is now purple.");
  assert.equal(row.cn, "Nest 的屋顶已变成紫色。");
  assert.equal(row.status, "completed");
  assert.equal(row.replyOnly, undefined);
  assert.equal(row.turn, a.g.w.history.at(-1).no);
  const changed = old.entities.find((e) => e.id === "house");
  changed.data.color = "#b288ef";
  changed.cause = row.turn;
  assert.deepEqual(a.g.w.entities, old.entities);
  assert.equal(c.g.w.archive.at(-1).cn, "Nest 的屋顶已变成蓝绿色。");
  assert.equal(c.g.w.archive.at(-1).status, "completed");
  assert.equal(recall.status, "chat");
  assert.match(recall.cn, /绿色/);
  assert.doesNotMatch(JSON.stringify([recall.answer, recall.cn, recall.coach]), /purple|紫色/i);
  assert.deepEqual(b.g.w.entities, before.entities);
  assert.deepEqual(b.g.w.history, before.history);
  assert.equal(b.queue.session.turns.length, 4);
  await b.send(roof, reply([corrected]));
  assert.equal(home(b.g).data.color, "#77c745");
  assert.equal(b.g.w.archive.at(-1).answer, "Nest's roof is now green.");
  assert.equal(b.g.w.archive.at(-1).cn, "Nest 的屋顶已变成绿色。");
  assert.equal(b.g.replyTo, undefined);
  if (site) {
    assert.deepEqual(scenes.at(-1).conversation, []);
    assert.deepEqual(scenes.at(-1).recent, []);
    assert(!JSON.stringify(scenes.at(-1)).includes(green));
  }

  // A protected color query must never hide a write, a false completion or a removal offer.
  async function unchanged(f, words, output, expectCalls, options = {}) {
    const { g, queue, send, commits, repairs, prompts, notices } = f;
    const initial = structuredClone(g.w),
      quote = g.replyTo;
    const count = commits.length,
      steps = queue.session.turns.length;
    const issued = await send(words, output, options);
    if (expectCalls != null) assert.equal(issued, expectCalls, words);
    assert.equal(commits.length, count, words);
    assert.deepEqual(g.w, initial, words);
    assert.equal(g.replyTo, quote, words);
    assert.equal(queue.session.turns.length, steps, words);
    assert.equal(g.draft, words, words);
    assert.deepEqual(repairs, []);
    assert.deepEqual(prompts, []);
    assert(notices.length);
  }
  {
    const later = fixture(),
      unsure = fixture(),
      coach = fixture();
    await later.send(
      green,
      reply([], "Your favorite color is now green.", "你最喜欢的颜色现在是绿色了。"),
    );
    await unsure.send("Green?", reply([], "Do you mean green?", "你指绿色吗？"));
    const requests = await unsure.send(roof, reply([purple]));
    await coach.send(green, reply([], "Got it.", "好。", { natural: "You like purple." }));
    assert.deepEqual(
      {
        correction: later.queue.session.turns.at(-1)?.request,
        afterQuestion: home(unsure.g).data.color,
        requests,
        staleLesson: !!coach.g.w.archive.at(-1)?.coach?.natural?.includes("purple"),
      },
      { correction: green, afterQuestion: "#ef7846", requests: 0, staleLesson: false },
    );
    await later.send(ask, reply([], "Your favourite colour is green now!", "你喜欢绿色。"));
    assert.equal(later.g.w.archive.at(-1)?.answer, "You said green.");
    await later.send(roof, reply([corrected]));
    assert.equal(home(later.g).data.color, "#77c745");
  }
  for (const output of [
    reply([], "Your favorite color is now green. Nest is now green."),
    reply([], "Your favorite color is green now!", "你最喜欢的颜色现在是绿色了。我改了树。"),
    reply([], "Your favorite color is green now! I painted Pip."),
    reply([corrected], "Your favorite color is now green."),
  ])
    await unchanged(fixture(), green, output, 1);
  for (const ops of [
    [paint("#b288ef", "tree")],
    [corrected],
    [purple, paint("#b288ef", "tree")],
    [{ ...purple, data: { ...purple.data, size: 3 } }],
    [{ ...purple, name: "Pip" }],
    [{ op: "remove", id: "tree" }],
  ])
    await unchanged(fixture(), roof, reply(ops), 1);
  for (const extra of [
    '@@rule {"id":"rule","title":"Foo","en":"Foo"}' + "\nreturn;\n",
    '@@asset {"kind":"new_tree","title":"Tree","en":"Tree"}' + "\nreturn {};\n",
    '@@revise {"id":"house"}' + "\nreturn {};\n",
    '@@reuse {"key":"old"}\n',
  ])
    await unchanged(fixture(), roof, reply([purple], "Okay.", "好。", undefined, extra), 1);
  for (const text of [
    "Use that color for the roof?",
    "Don't use that color for the roof.",
    "What if we use that color for the roof?",
    "Use that color for the roof and paint Pip.",
    "Yes.",
    "Why that color?",
    "Maybe use that color for the roof.",
  ])
    await unchanged(fixture(), text, reply([purple]));
  await unchanged(fixture("ordinary"), roof, reply([purple]), 0);
  for (const text of [
    "Not green.",
    "Actually, chartreuse instead.",
    "Green or blue.",
    "I changed my mind.",
    "I don't like green anymore.",
    "Maybe blue.",
    "Blue?",
    "Sky blue?",
    "Purple, or green?",
    "Green, blue or teal.",
    "Green, maybe.",
    "Green, not purple.",
    "Green or red?",
    "Forget my favorite color.",
    "I haven't chosen a color.",
    "Not that color.",
    "No more green.",
    "Actually, not green.",
    "I want blue or teal.",
  ]) {
    const f = fixture();
    await f.send(green, reply([]));
    await f.send(text, reply([], "All right."));
    await unchanged(f, roof, reply([corrected]), 0);
    await unchanged(f, roof, reply([purple]), 0);
    await f.send("My favorite color is sky blue.", reply([], "Got it."));
    await f.send("Please use that colour for the roof.", reply([paint("#74cbfc")]));
    assert.equal(home(f.g).data.color, "#74cbfc", text);
  }
  for (const words of [
    "No, I meant green.",
    "Green, please.",
    "I want green.",
    "Actually, I prefer green.",
    "I would like green instead.",
    "My favourite colour is GREEN!",
    "Green is my favorite.",
  ]) {
    const f = fixture();
    await f.send(words, reply([], "OK."));
    await f.send(ask, reply([], "Purple.", "紫色。"));
    assert.equal(f.g.w.archive.at(-1)?.answer, "You said green.", words);
    await f.send(roof, reply([corrected]));
    assert.equal(home(f.g).data.color, "#77c745", words);
  }
  {
    const f = fixture();
    await f.send(green, reply([]));
    await f.send("Not green.", reply([], "OK."));
    await f.send(ask, reply([], "Purple.", "紫色。"));
    assert.equal(f.g.w.archive.at(-1)?.answer, "Which color do you mean?");
    await unchanged(f, roof, reply([purple]), 0);
  }
  for (const output of [
    reply([purple]),
    reply([], "I painted Pip."),
    reply([], "Should I remove Pip?"),
  ]) {
    const f = fixture();
    await f.send(green, reply([]));
    await unchanged(f, mixed, output);
  }
  for (const words of ["I want blue or teal.", "I'd like green and purple."]) {
    await unchanged(fixture(), words, reply([purple]), 1);
  }
  {
    const f = fixture();
    await f.send(green, reply([]));
    await unchanged(f, roof, reply([purple]), 1);
    await f.send(why, reply([], "The answer is purple."));
    await f.send(ask, reply([], "Purple.", "紫色。"));
    assert.equal(f.g.w.archive.at(-1).answer, "You said green.");
    assert.equal(f.g.w.archive.at(-1).cn, "你说的是绿色。");
    await f.send(roof, reply([corrected]));
    assert.equal(home(f.g).data.color, "#77c745");
  }
  {
    const f = fixture();
    await unchanged(f, green, reply([corrected]), 1);
    await f.send(roof, reply([purple]));
    assert.equal(home(f.g).data.color, "#b288ef");
  }
  // Questions, object descriptions and quoted stories are not preferences.
  for (const words of [
    "I want to know why Nest is orange.",
    "Tell me more, please.",
    "Pip is green.",
    'In the story, she said "I like blue."',
  ]) {
    const f = fixture();
    await f.send(green, reply([]));
    await f.send(words, reply([], "Purple is bright."));
    await f.send(ask, reply([], "Purple."));
    assert.equal(f.g.w.archive.at(-1).answer, "You said green.", words);
  }
  for (const words of [
    "What colour did I pick?",
    "What's my favourite colour now?",
    "What color is my favorite?",
    "Which color did I choose?",
  ]) {
    const f = fixture();
    await f.send(green, reply([]));
    await f.send(why, reply([]));
    await f.send(words, reply([], "Purple."));
    assert.equal(f.g.w.archive.at(-1).answer, "You said green.", words);
  }
  {
    const f = fixture();
    await f.send(roof, reply([purple]), { during: () => f.queue.newTopic() });
    assert.equal(f.commits.length, 0);
  }
  {
    const f = fixture();
    await f.send("Actually, green instead.", reply([], "You still like purple.", "你还是喜欢紫色。"));
    assert.doesNotMatch(
      JSON.stringify(f.g.w.archive.map(({ answer, cn }) => [answer, cn])),
      /purple|紫色/i,
    );
    assert.match(f.g.w.archive.at(-1).answer, /green/);
  }
  {
    const f = fixture();
    const coach = { natural: ask, chunks: [{ text: "What color", meaning: "什么颜色" }] };
    await f.send(ask, reply([], "You said purple.", "你说的是紫色。", coach));
    assert.deepEqual(f.g.w.archive.at(-1).coach, coach);
  }
  {
    const f = fixture();
    await f.send(green, reply([]));
    await f.send("Actually, mint green instead.", reply([]));
    await f.send(ask, reply([], "Green.", "绿色。"));
    assert.equal(f.g.w.archive.at(-1).answer, "You said mint green.");
    await unchanged(f, roof, reply([corrected]), 1);
    await f.send(roof, reply([paint("#75EAB1")]));
    assert.equal(home(f.g).data.color.toLowerCase(), "#75eab1");
    assert.equal(f.g.w.archive.at(-1).answer, "Nest's roof is now mint green.");
  }
  {
    const f = fixture();
    await f.send("I prefer blue.", reply([], "You like sky blue.", "你喜欢天蓝色。"));
    assert.equal(f.g.w.archive.at(-1).answer, "You said blue.");
    const coach = {
      natural: "I prefer mint green.",
      chunks: [{ text: "mint green", meaning: "薄荷绿" }],
    };
    await f.send("I prefer mint green.", reply([], "Mint green it is.", "薄荷绿。", coach));
    assert.deepEqual(f.g.w.archive.at(-1).coach, coach);
  }
  // Do not revive a color after a topic reset, world leave, connection switch or quote without color.
  for (const mode of ["topic", "leave", "switch", "quoted"]) {
    const f = fixture(),
      { g, queue } = f;
    if (mode === "quoted") {
      queue.newTopic();
      g.replyTo = {
        original: "My favorite color is purple.",
        request: "What should I choose?",
        answer: "Pick any color.",
        selected: "house",
      };
    } else {
      await f.send(green, reply([]));
      await f.send(why, reply([], "Purple.", "紫色。"));
      if (mode === "topic") queue.newTopic();
      else if (mode === "leave") queue.leaveReplies();
      else queue.syncConnection((connectionId ?? 0) + 7);
    }
    await unchanged(f, roof, reply([purple]), 0);
  }
  for (const change of [
    (g) => {
      home(g).fx.color = "#ff0000";
    },
    (g) => {
      home(g).data.tint = "#309c94";
    },
    (g) => {
      home(g).fx.hidden = true;
    },
    (g) => {
      home(g).visual = "grove";
    },
    (g) => {
      g.selected = "tree";
    },
    (g) => {
      g.selected = undefined;
      make(g.w, native.cottage, 1, 2, { name: "Bud", id: "other" });
    },
  ]) {
    const f = fixture();
    change(f.g);
    await unchanged(f, roof, reply([purple]), 0);
  }
  {
    const f = fixture();
    f.g.selected = undefined;
    await f.send(roof, reply([purple]));
    assert.equal(home(f.g).data.color, "#b288ef");
  }
  for (const change of [
    (g) => {
      g.selectionVersion += 2;
    },
    (g) => {
      g.w.entities = structuredClone(g.w.entities);
    },
    (g) => {
      home(g).data.color = "#ff0000";
    },
    (g) => {
      home(g).fx.color = "#ff0000";
    },
    (g) => {
      home(g).visual = "grove";
    },
    (g) => {
      home(g).fx.hidden = true;
    },
    (g) => {
      home(g).name = "Other";
    },
    (g) => {
      g.selected = "tree";
    },
  ]) {
    const f = fixture();
    assert.equal(await f.send(roof, reply([purple]), { during: change }), 1);
    assert.deepEqual(f.commits, []);
    assert.deepEqual(f.repairs, []);
    assert.equal(f.g.w.history.length, 0);
  }
  for (const mode of ["dialogue", "ordinary", "manual"]) {
    const f = fixture(mode);
    home(f.g).data.color = "#b288ef";
    await unchanged(f, mode === "dialogue" ? roof : "Paint Nest purple.", reply([purple]), undefined, {
      direct: mode !== "dialogue",
    });
    assert.match(f.notices.at(-1), /已经|已是/);
    assert.doesNotMatch(f.notices.at(-1), /Error:/);
  }
  {
    const f = fixture();
    f.g.w.entities.find((e) => e.id === "tree").fx.color = "#ddaabb";
    await unchanged(f, "Paint Pip teal.", reply([paint("#309c94", "tree")]), undefined, { direct: true });
    assert.match(f.notices.at(-1), /覆盖/);
  }
  {
    const f = fixture();
    await f.send("Paint Pip teal.", reply([paint("#309c94", "tree")]), { direct: true });
    const line = f.g.w.archive.at(-1);
    assert.equal(line.status, "completed");
    assert.equal(line.answer, "Pip's color is now teal.");
    assert.equal(line.cn, "Pip 的颜色已变成蓝绿色。");
    assert.equal(home(f.g).data.color, "#ef7846");
  }
  {
    const f = fixture("ordinary");
    assert.equal(await f.send("Paint Nest teal.", reply([])), 0);
    assert.equal(f.g.w.archive.at(-1).answer, "Nest's roof is now teal.");
    assert.equal(f.g.w.archive.at(-1).status, "completed");
  }
  // Verified repaints inside the same chat must not be contradicted by recallColor().
  {
    const f = fixture("ordinary");
    const askNest = "What is my favorite color now, and did you repaint Nest?";
    await f.send("My favorite color is green.", reply([], "Got it.", "好的。"));
    assert.equal(await f.send("Paint Nest green.", reply([])), 0);
    assert.equal(home(f.g).data.color, "#77c745");
    await f.send(askNest, reply([], "You like green.", "你喜欢绿色。"));
    assert.equal(f.g.w.archive.at(-1).answer, "You said green. Yes, Nest's roof is now green.");
    assert.equal(f.g.w.archive.at(-1).cn, "你说的是绿色。是的，Nest 的屋顶已变成绿色。");
    // Unpainted objects in the same chat still report that they were not repainted.
    await f.send(mixed, reply([], "You like green.", "你喜欢绿色。"));
    assert.equal(f.g.w.archive.at(-1).answer, "You said green. I didn't repaint Pip in this chat.");
    // If the painted color is later overridden, omit the repaint claim rather than contradicting or guessing.
    home(f.g).fx.color = "#ff0000";
    await f.send(askNest, reply([], "You like green.", "你喜欢绿色。"));
    assert.equal(f.g.w.archive.at(-1).answer, "You said green.");
    assert.equal(f.g.w.archive.at(-1).cn, "你说的是绿色。");
    // Starting a new topic resets chat repaint tracking.
    home(f.g).fx.color = undefined;
    f.queue.newTopic();
    await f.send("My favorite color is green.", reply([], "Got it.", "好的。"));
    await f.send(askNest, reply([], "You like green.", "你喜欢绿色。"));
    assert.equal(f.g.w.archive.at(-1).answer, "You said green. I didn't repaint Nest in this chat.");
  }
}
