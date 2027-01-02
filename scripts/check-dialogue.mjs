// Exercise the queue, actual provider adapters, sliding window and receipts with synthetic turns only.
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createServer } from "vite";
import { checkIntent } from "./check-intent.mjs";
import { checkMemoryDialogue } from "./check-memory-dialogue.mjs";

globalThis.indexedDB = indexedDB;
const original = globalThis.fetch;
async function check(mode, site = false) {
  const server = await createServer({
    mode,
    define: { "import.meta.env.VITE_WORLD_SERVICE": JSON.stringify(site ? "v1" : "") },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const load = (name) => server.ssrLoadModule("/src/" + name + ".ts");
    const { start, make, native } = await load("engine/library");
    const { edit } = await load("engine/changes");
    const { CreationQueue } = await load("engine/queue");
    const { conversationChars, conversationLimit, DialogueWindow } = await load("engine/dialogue");
    const { blank } = await load("engine/proposal");
    const { quick } = await load("bridge/fast");
    const ai = await load("bridge/browserAI");
    const lite = mode === "lite";
    const connectionId = lite ? 1 : undefined;
    if (site) await ai.enableSite();
    else if (lite) await ai.configure("https://example.invalid/v1", "mock", "", false);

    const w = start("unused-name", "island", 52);
    make(w, native.cottage, -2, 1, { id: "house", name: "Nest" });
    w.archive.push({ request: "unused-question", answer: "unused-answer", recording: "unused-clip" });
    const g = {
      w,
      library: native,
      recipes: [],
      queue: [],
      selected: "guji",
      selectionVersion: 0,
      speed: 1,
      playing: 1,
      repair: { resolveMatching() {} },
      notify() {},
      toast() {},
      warn() {},
      draftText() {},
      cancelReply() {
        this.replyTo = undefined;
      },
      retain() {},
      quote({ request, answer, replyOnly }) {
        return {
          request,
          answer,
          original: replyOnly?.original || request,
          selected: replyOnly?.selected,
        };
      },
      commit(work, title) {
        return edit(w, native, work, title);
      },
    };
    const queue = new CreationQueue(g);
    const scenes = [];
    let fail = false;
    let respond;
    globalThis.fetch = async (url, { body }) => {
      if (fail) throw Error("simulated outage");
      const data = JSON.parse(body);
      assert.doesNotMatch(body, /unused-question|unused-answer|unused-clip/);
      if (lite) assert.doesNotMatch(body, /unused-|recording|"earlier"|connectionId/);
      assert.equal(
        url,
        !lite ? "/imagine" : site ? "/api/world/v1" : "https://example.invalid/v1/chat/completions",
      );
      const scene = !lite
        ? data.world
        : JSON.parse(site ? data.scene : data.messages.at(-1).content.split("\n")[1]);
      scenes.push(scene);
      const output = respond
        ? respond()
        : '@@reply {"en":"Answer ' + scenes.length + '","cn":"合成回答"}\n@@world\n[]';
      if (!lite) return new Response(JSON.stringify({ done: true, final: output }) + "\n");
      return Response.json(
        site
          ? { version: 1, output }
          : {
              choices: [{ finish_reason: "stop", message: { content: output } }],
            },
      );
    };
    async function send(text, id = connectionId) {
      queue.enqueue(text, undefined, false, undefined, g.replyTo, { connectionId: id });
      for (let i = 0; g.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(!g.active);
      return w.archive.at(-1);
    }

    assert.equal(quick(w, native, "Continue."), "play");
    // Turn 1 starts clean: never sends persisted archive from disk in either edition.
    const first = await send("My favorite color is purple.");
    assert.equal(first.status, "chat");
    assert.deepEqual(scenes[0].conversation, []);
    assert.equal(g.replyTo, undefined, "Continuous dialogue should not force a reply banner");

    // Continuous dialogue runs naturally across 7+ turns and object selection changes
    // using a 6-turn sliding window without a 5-turn cutoff.
    const lines = [
      "What color?",
      "Actually, green instead.",
      "Which one now?",
      "Tell me more.",
      "Continue.",
      "What about the sea?",
      "Why is the sky blue?",
    ];
    for (const [i, text] of lines.entries()) {
      if (i === 2) {
        g.selected = "house";
        g.selectionVersion++;
      }
      const item = await send(text);
      assert.equal(item.status, "chat");
      assert.equal(item.answer, "Answer " + (i + 2));
      assert.equal(g.replyTo, undefined);
      const scene = scenes.at(-1);
      assert.equal(scene.selected, i >= 2 ? "house" : "guji");
      const expected = w.archive
        .slice(1, -1)
        .slice(-conversationLimit)
        .map(({ request, answer }) => ({ request, answer }));
      assert.deepEqual(scene.conversation, site ? [] : expected);
      assert(scene.conversation.length <= conversationLimit);
      if (lite) assert.deepEqual(scene.recent, []);
    }
    // After 8 total turns, the oldest turn ("My favorite color is purple.") slid out.
    assert.equal(queue.session.turns.length, conversationLimit);
    assert.equal(queue.session.turns[0].request, "Actually, green instead.");

    // Explicit quote reply attaches replyTo without duplicating the trailing turn,
    // and clears the quote banner after sending.
    const quoted = g.quote(w.archive.at(-1));
    g.replyTo = quoted;
    await send("Can you explain more?");
    assert.equal(g.replyTo, undefined);
    assert.deepEqual(scenes.at(-1).replyTo, quoted);
    if (!site) {
      assert.equal(scenes.at(-1).conversation.length, conversationLimit - 1);
      assert.notDeepEqual(scenes.at(-1).conversation.at(-1), {
        request: quoted.request,
        answer: quoted.answer,
      });
    }

    // New topic clears the sliding window and isolates old world events without
    // deleting persisted archive or forcing a deselection.
    queue.newTopic();
    assert.equal(queue.session.turns.length, 0);
    assert.equal(g.selected, "house");
    await send("Why do stars twinkle?");
    assert.deepEqual(scenes.at(-1).conversation, []);
    assert.deepEqual(scenes.at(-1).recent, []);

    // Failed turns never enter the sliding window; retry preserves clean history.
    const beforeFail = queue.session.turns.length;
    fail = true;
    await send("What happened?");
    assert(g.failed);
    assert.equal(queue.session.turns.length, beforeFail);
    fail = false;
    await send("What happened?");
    assert.equal(queue.session.turns.length, beforeFail + 1);
    assert.equal(queue.session.turns.at(-1).request, "What happened?");

    // A single oversized exchange must still honor the 2,500-char total budget
    // and deduplicate cleanly if quoted on the following turn.
    const huge = "Tell me why " + "x".repeat(10000) + "?";
    respond = () => '@@reply {"en":"Short.","cn":"简短回答。"}\n@@world\n[]';
    await send(huge);
    const totalChars = (list) => list.reduce((n, q) => n + q.request.length + q.answer.length, 0);
    assert.equal(queue.session.turns.length, 1);
    assert(totalChars(queue.session.turns) <= conversationChars);
    assert.equal(queue.session.turns[0].answer, "Short.");
    respond = undefined;
    await send("And then?");
    assert(totalChars(scenes.at(-1).conversation) <= conversationChars);
    if (!site) {
      assert.equal(scenes.at(-1).conversation.length, 1);
      assert.equal(scenes.at(-1).conversation[0].answer, "Short.");
    }
    respond = () => '@@reply {"en":"Short.","cn":"简短回答。"}\n@@world\n[]';
    await send(huge);
    respond = undefined;
    g.replyTo = g.quote(w.archive.at(-1));
    await send("Can you summarize?");
    assert.deepEqual(scenes.at(-1).conversation, []);
    assert.equal(queue.session.turns.length, 1);
    assert.equal(queue.session.turns[0].request, "Can you summarize?");
    // Oversized answer and oversized both sides also stay within the 2,500-char budget.
    const win = new DialogueWindow();
    win.push("Why?", "b".repeat(4000), connectionId);
    assert.equal(win.turns.length, 1);
    assert.equal(win.turns[0].request, "Why?");
    assert(totalChars(win.turns) <= conversationChars);
    win.push("a".repeat(4000), "b".repeat(4000), connectionId);
    assert.equal(win.turns.length, 1);
    assert(totalChars(win.turns) <= conversationChars);

    await checkIntent(load, connectionId, scenes, (fn) => {
      respond = fn;
    }, site);
    await checkMemoryDialogue({
      load,
      connectionId,
      scenes,
      setRespond: (fn) => {
        respond = fn;
      },
      lite,
      site,
      ai,
    });
    respond = undefined;

    // Exercise the real Game.commit() lifecycle (snapshot cloning + follow.rebind)
    // so roof brightening and ongoing action tracking survive unrelated dialogue commits.
    {
      const prevWindow = globalThis.window;
      const prevDocument = globalThis.document;
      const prevBroadcast = globalThis.BroadcastChannel;
      globalThis.BroadcastChannel = undefined;
      globalThis.window = {
        addEventListener() {},
        removeEventListener() {},
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
        location: { origin: "http://127.0.0.1:4398", hash: "" },
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      };
      globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
      try {
        const { Game } = await load("engine/game");
        const real = new Game();
        real.persist = async () => {};
        real.withPin = () => {};
        real.book = { id: "real-test", world: start("Real", "blank", 52) };
        make(real.w, native.cottage, -2, 1, { id: "house", name: "Nest" });
        make(real.w, native.puff, 2, -1, { id: "tofu", name: "Tofu", data: { speed: 0.18, fruit: 1 } });
        real.selected = "house";
        const runReal = async (text, replyText) => {
          respond = replyText ? () => replyText : undefined;
          real.enqueue(text, undefined, false, undefined, real.replyTo, { connectionId });
          for (let i = 0; real.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
          assert(!real.active);
          respond = undefined;
        };
        await runReal("Paint Nest green.");
        assert.equal(real.w.entities.find((e) => e.id === "house").data.color, "#77c745");
        assert(real.follow.roof);
        await runReal("Why is the sky blue?", '@@reply {"en":"Sunlight scatters.","cn":"阳光散射。"}\n@@world\n[]');
        assert(real.follow.roof, "Real Game.commit() must preserve roof follow-up across unrelated chat");
        await runReal("Make it brighter.");
        assert.equal(real.w.entities.find((e) => e.id === "house").data.color, "#92d26a");
        await runReal("What about the clouds?", '@@reply {"en":"Soft and white.","cn":"软软白白的。"}\n@@world\n[]');
        await runReal("What did we change?");
        assert.match(real.words.en, /Nest.*green.*brighter/i);
        real.selected = "tofu";
        await runReal(
          "Walk over to Nest.",
          '@@reply {"en":"On the way.","cn":"出发了。"}\n@@world\n[{"op":"move","id":"tofu","x":-2,"z":1}]',
        );
        assert(real.follow.action);
        await runReal("Why is the wind warm?", '@@reply {"en":"Summer breeze.","cn":"夏天的微风。"}\n@@world\n[]');
        assert(real.follow.action, "Real Game.commit() must preserve ongoing action tracking across unrelated chat");
        const beforeCheck = scenes.length;
        await runReal("Are we there yet?");
        assert.equal(scenes.length, beforeCheck, "Action progress check must stay local");
        assert.match(real.words.en, /queued|no steps/i);
        real.apply("改名", [{ op: "change", id: "house", name: "Cozy" }]);
        assert.equal(real.follow.roof, undefined);
      } finally {
        globalThis.window = prevWindow;
        globalThis.document = prevDocument;
        globalThis.BroadcastChannel = prevBroadcast;
      }
    }

    {
      // Verify readOnly editableModels scoping vs creative @@revise preservation with a custom @@asset.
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
        source:
          "const body = new THREE.Group(); root.add(body); /* fin:#7fe7ff */ return { update() {} };",
      };
      const whaleWorld = start("whale-world", "island", 12345);
      const whaleLib = { ...native, glass_whale: whaleSpec };
      make(whaleWorld, whaleSpec, 1.4, -2.1, { id: "whale_1", name: "Splash" });
      const cottageId = whaleWorld.entities.find((e) => e.kind === "cottage").id;
      const whaleGame = {
        w: whaleWorld,
        library: whaleLib,
        recipes: [],
        queue: [],
        selected: undefined,
        selectionVersion: 0,
        speed: 1,
        playing: 1,
        repair: { resolveMatching() {} },
        notify() {},
        toast() {},
        warn() {},
        draftText() {},
        cancelReply() {
          this.replyTo = undefined;
        },
        retain() {},
        quote({ request, answer, replyOnly }) {
          return {
            request,
            answer,
            original: replyOnly?.original || request,
            selected: replyOnly?.selected,
          };
        },
        commit(work, title, lib = whaleLib) {
          return edit(whaleWorld, lib, work, title);
        },
      };
      const whaleQueue = new CreationQueue(whaleGame);
      const askWhaleIsland = async (text, selectedId, replyQuote) => {
        const beforeCount = scenes.length;
        whaleGame.selected = selectedId;
        whaleGame.replyTo = replyQuote;
        whaleQueue.enqueue(text, undefined, false, selectedId, replyQuote, { connectionId });
        for (let i = 0; whaleGame.active && i < 300; i++)
          await new Promise((r) => setTimeout(r, 3));
        assert(!whaleGame.active);
        assert.equal(scenes.length, beforeCount + 1, text);
        return scenes.at(-1);
      };
      // 1. Read-only roof question & generic pronoun question: strip unrelated 3D source.
      assert.deepEqual((await askWhaleIsland("What color is the roof?")).editableModels, []);
      assert.deepEqual((await askWhaleIsland("Why is it orange?", cottageId)).editableModels, []);
      // 2. Selected custom whale read-only question (no name/tag in utterance): retain source.
      assert.equal(
        (await askWhaleIsland("What color are the fins?", "whale_1")).editableModels[0]?.version,
        "glass_whale",
      );
      // 3. Named / tag / alias read-only questions without selection: retain source.
      for (const question of [
        "What color are Splash's fins?",
        "Where is the leviathan?",
        "How big is the whale?",
      ]) {
        respond = () => '@@reply {"en":"About three meters long.","cn":"大约三米长。"}\n@@world\n[]';
        const captured = await askWhaleIsland(question);
        assert.equal(captured.editableModels.length, 1, question);
        assert.equal(captured.editableModels[0].version, "glass_whale", question);
      }
      const whaleTurn = whaleWorld.archive.at(-1);
      // 4. Consecutive 3+ turn pronoun/ellipsis follow-ups (!site) preserve the whale target even
      // when intermediate answers omit the name/species, while site mode keeps [] and topic switches
      // to native objects ("the roof" / "that roof" / "Why is it orange?") or newTopic() strip it.
      respond = () => '@@reply {"en":"They are cyan.","cn":"它们是青色的。"}\n@@world\n[]';
      const finFollow = await askWhaleIsland("What color are its fins?");
      respond = () => '@@reply {"en":"Translucent gold.","cn":"半透明金色。"}\n@@world\n[]';
      const tailFollow = await askWhaleIsland("What color is its tail?");
      respond = () => '@@reply {"en":"Softly at dusk.","cn":"黄昏时微微发光。"}\n@@world\n[]';
      const ellipsisFollow = await askWhaleIsland("And do they glow?");
      if (!site) {
        assert.deepEqual(
          finFollow.editableModels.map((m) => m.version),
          ["glass_whale"],
        );
        assert.deepEqual(
          tailFollow.editableModels.map((m) => m.version),
          ["glass_whale"],
        );
        assert.deepEqual(
          ellipsisFollow.editableModels.map((m) => m.version),
          ["glass_whale"],
        );
      } else {
        assert.deepEqual(finFollow.editableModels, []);
        assert.deepEqual(tailFollow.editableModels, []);
        assert.deepEqual(ellipsisFollow.editableModels, []);
      }
      respond = () =>
        '@@reply {"en":"The cottage roof is orange.","cn":"小屋屋顶是橙色的。"}\n@@world\n[]';
      assert.deepEqual((await askWhaleIsland("What color is the roof?")).editableModels, []);
      respond = () => '@@reply {"en":"Warm terracotta tiles.","cn":"温暖的陶瓦色。"}\n@@world\n[]';
      assert.deepEqual((await askWhaleIsland("Why is it orange?")).editableModels, []);
      respond = () => '@@reply {"en":"Floating near the shore.","cn":"漂在岸边。"}\n@@world\n[]';
      assert.equal(
        (await askWhaleIsland("How big is the whale?")).editableModels[0]?.version,
        "glass_whale",
      );
      respond = () => '@@reply {"en":"It is orange.","cn":"它是橙色的。"}\n@@world\n[]';
      assert.deepEqual((await askWhaleIsland("What color is that roof?")).editableModels, []);
      assert.deepEqual((await askWhaleIsland("Why is it orange?")).editableModels, []);
      respond = () => '@@reply {"en":"About three meters.","cn":"大约三米。"}\n@@world\n[]';
      assert.equal(
        (await askWhaleIsland("How big is the whale?")).editableModels[0]?.version,
        "glass_whale",
      );
      whaleQueue.newTopic();
      respond = undefined;
      assert.deepEqual((await askWhaleIsland("What color is its tail?")).editableModels, []);
      // 5. Explicit replyTo quoting a whale turn retains source across all transports (including site).
      const whaleReply = whaleGame.quote(whaleTurn);
      assert.equal(
        (await askWhaleIsland("What color are its fins?", undefined, whaleReply)).editableModels[0]
          ?.version,
        "glass_whale",
      );
      // 6. Single-custom-asset creative edit without name or pronoun ("Make the tail longer."): retain source!
      respond = () => '@@reply {"en":"How much longer?","cn":"要长多少？"}\n@@world\n[]';
      const creativeScene = await askWhaleIsland("Make the tail longer.");
      assert.equal(creativeScene.editableModels.length, 1);
      assert.equal(creativeScene.editableModels[0].version, "glass_whale");
      respond = undefined;
    }
    if (!lite) {
      const { studioStatus, requestRaw } = await load("bridge/protocol");
      assert.equal(typeof studioStatus, "function", "Bind follow-ups to this process");
      const controller = new AbortController();
      let instance = "a".repeat(32);
      let posts = 0;
      globalThis.fetch = async (url, init) => {
        if (url === "/status") {
          assert(!init.body);
          return Response.json({ creationInstance: instance });
        }
        assert.equal(url, "/imagine");
        assert.equal(init.headers["X-Guji-Instance"], "a".repeat(32));
        assert(!init.body.includes(instance));
        posts++;
        return new Response("", { status: 409 });
      };
      await studioStatus();
      const sendQuote = () =>
        requestRaw(w, native, "Why?", undefined, undefined, controller.signal, () => {}, [], undefined, quoted);
      await assert.rejects(sendQuote, /重新打开/);
      assert.equal(posts, 1);
      instance = "b".repeat(32);
      await assert.rejects(sendQuote, /重新打开/);
      assert.equal(posts, 1);

      // Full build with GENESIS_PROVIDER=off must answer saved memory questions locally
      // both on startup race (/imagine disabled error) and once /status reports provider:"off".
      const { canPropose } = await load("bridge/creation");
      const { IslandMemories } = await load("engine/memories");
      let statusProvider = "agent";
      let imagineCalls = 0;
      let releaseImagine;
      globalThis.fetch = async (url) => {
        if (url === "/status") return Response.json({ creationInstance: "a".repeat(32), provider: statusProvider });
        imagineCalls++;
        if (releaseImagine) await new Promise((resolve) => releaseImagine(resolve));
        return new Response(
          JSON.stringify({ error: "尚未接入 AI。可试试 Make it rain. 或按 README 配置创作服务。" }) + "\n",
        );
      };
      const offW = start("Offline", "blank", 52);
      const offToasts = [];
      const offG = {
        book: { id: "full-off-test" },
        w: offW,
        library: native,
        recipes: [],
        queue: [],
        selected: "guji",
        selectionVersion: 0,
        speed: 1,
        playing: 1,
        draft: "",
        words: undefined,
        repair: { resolveMatching() {} },
        notify() {},
        toast(msg) {
          offToasts.push(msg);
        },
        warn(msg) {
          this.error = msg;
        },
        say(en, cn, _no, localOnly) {
          this.words = { en, cn, localOnly };
        },
        draftText(t) {
          this.draft = t;
        },
        cancelReply() {
          this.replyTo = undefined;
        },
        retain() {},
        commit(work, title) {
          return edit(offW, native, work, title);
        },
      };
      offG.notes = new IslandMemories(offG);
      offG.notes.page = {
        version: 1,
        revision: 1,
        paused: false,
        items: [{ id: "pref", kind: "color", word: "purple", source: "setting", time: 1 }],
      };
      const offQ = new CreationQueue(offG);
      // 1) Startup race before /status reported "off": /imagine returns disabled error -> falls back locally
      // without deleting a new unsent draft typed while /imagine was pending.
      assert.equal(canPropose(), true);
      let finishImagine;
      releaseImagine = (resolve) => {
        finishImagine = resolve;
      };
      offG.draft = "What color do I like?";
      offQ.enqueue("What color do I like?");
      for (let i = 0; !finishImagine && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(finishImagine, "expected /imagine to be pending");
      assert.equal(offG.draft, "");
      offG.draft = "Make it rain.";
      finishImagine();
      releaseImagine = undefined;
      for (let i = 0; offG.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(!offG.active);
      assert.equal(imagineCalls, 1);
      assert.equal(offG.failed, undefined);
      assert.equal(offG.words?.en, "You like purple.");
      assert.equal(offG.words?.localOnly, true);
      assert.equal(offG.draft, "Make it rain.", "Offline fallback must preserve newly typed draft");
      assert.equal(canPropose(), false);
      // 1b) If New topic. runs while /imagine is pending, the async fallback must discard the stale turn.
      statusProvider = "agent";
      await studioStatus();
      assert.equal(canPropose(), true);
      offQ.session.push("Actually, green instead.", "Got it, green.");
      offG.words = undefined;
      offG.failed = undefined;
      finishImagine = undefined;
      releaseImagine = (resolve) => {
        finishImagine = resolve;
      };
      offQ.enqueue("What color do I like?");
      for (let i = 0; !finishImagine && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(finishImagine, "expected second /imagine to be pending");
      offQ.newTopic();
      finishImagine();
      releaseImagine = undefined;
      for (let i = 0; offG.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(!offG.active);
      assert.equal(imagineCalls, 2);
      assert.equal(offG.words, undefined, "Stale topic must not speak discarded color via async fallback");
      assert.equal(offG.failed, undefined);
      assert.equal(canPropose(), false);
      // 2) Once known disabled (via /status provider:"off"), subsequent memory questions never hit /imagine.
      statusProvider = "off";
      await studioStatus();
      assert.equal(canPropose(), false);
      offG.words = undefined;
      offG.draft = "What color do I like?";
      offQ.enqueue("What color do I like?");
      for (let i = 0; offG.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(!offG.active);
      assert.equal(imagineCalls, 2, "Disabled studio must answer locally without calling /imagine");
      assert.equal(offG.words?.en, "You like purple.");
      assert.equal(offG.draft, "");
      // 3) When memory is paused, disabled full build does not leak memory and shows README hint.
      offG.notes.page.paused = true;
      offG.words = undefined;
      offQ.enqueue("What color do I like?");
      for (let i = 0; offG.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(!offG.active);
      assert.equal(imagineCalls, 2);
      assert.equal(offG.words, undefined);
      assert.match(offToasts.at(-1) || "", /尚未接入 AI/);
    }

    if (lite) {
      // Connectionless local work (Collection / Book / Programs buttons) must not clear
      // or duplicate the active AI conversation window.
      assert(queue.session.turns.length > 0);
      const beforeLocal = structuredClone(queue.session.turns);
      queue.enqueue("Add a tree", undefined, false, blank("Added.", "已添加。", [{ op: "create", kind: "grove" }]));
      for (let i = 0; g.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
      assert(!g.active);
      assert.equal(queue.session.connection, connectionId);
      assert.deepEqual(queue.session.turns, beforeLocal);
      queue.enqueue("Make it windy.");
      assert.equal(queue.session.connection, connectionId);
      assert.equal(queue.session.turns[0].request, beforeLocal[0].request);
      await send("Still remember?");
      assert.equal(scenes.at(-1).conversation[0]?.request, site ? undefined : beforeLocal[0].request);

      // Initial mount and same-connection remount (e.g. entering/exiting immersive mode)
      // must preserve a restored or active quoted reply; only an actual connection change cancels it.
      {
        const restored = g.quote(w.archive.at(-1));
        const freshQ = new CreationQueue(g);
        g.replyTo = restored;
        freshQ.syncConnection(connectionId);
        assert.equal(g.replyTo, restored, "initial mount binding must preserve restored replyTo");
        freshQ.syncConnection(connectionId);
        assert.equal(g.replyTo, restored, "remounting with unchanged connection must preserve replyTo");
        // Remounting with the same connection while a quoted reply is in flight must not abort it.
        const beforeRemount = scenes.length;
        respond = () => {
          freshQ.syncConnection(connectionId);
          return '@@reply {"en":"Kept going.","cn":"继续回答。"}\n@@world\n[]';
        };
        freshQ.enqueue("Continue?", undefined, true, undefined, restored, { connectionId });
        for (let i = 0; g.active && i < 300; i++) await new Promise((r) => setTimeout(r, 3));
        assert(!g.active);
        respond = undefined;
        assert.equal(scenes.length, beforeRemount + 1);
        assert.equal(w.archive.at(-1).answer, "Kept going.");
        // Switching to a different connection cancels pending replies even if the window is empty.
        freshQ.newTopic();
        assert.equal(freshQ.session.turns.length, 0);
        g.replyTo = restored;
        freshQ.syncConnection(connectionId + 1);
        assert.equal(g.replyTo, undefined, "actual connection change must clear pending replyTo");
      }

      // Switching AI connection resets the sliding window so prior turns never leak across providers.
      assert(queue.session.turns.length > 0);
      await ai.configure("https://example.invalid/v1", "other", "", false);
      queue.syncConnection(2);
      assert.equal(queue.session.turns.length, 0);
      await send("Fresh start?", 2);
      assert.deepEqual(scenes.at(-1).conversation, []);
    }
  } finally {
    globalThis.fetch = original;
    await server.close();
  }
}
await check("production");
await check("lite");
await check("lite", true);
console.log("Dialogue: 6-turn sliding window, topic reset, provider isolation and retry passed.");
