// Synthetic model responses and transport only. Factories run in real QuickJS.
import assert from "node:assert/strict";

export async function checkAutomatic(use, mod) {
  const { CreationQueue } = await use("engine/queue");
  const { RepairDesk } = await use("repair/desk");
  const { start, native } = await use("engine/library");
  const { edit } = await use("engine/changes");
  const { simulate } = await use("repair/simulate");
  const { openScene } = await use("bridge/art-vm");
  const { dropDrafts } = await use("art/figures");
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    Worker: globalThis.Worker,
    fetch: globalThis.fetch,
  };
  globalThis.window = globalThis;
  globalThis.document = new EventTarget();
  const trials = [];
  globalThis.Worker = class {
    postMessage(job) {
      if (job.models) {
        trials.push(job);
        const facts = simulate(mod, job);
        queueMicrotask(() => this.onmessage({ data: { facts } }));
      } else if (job.source) {
        this.scene = openScene(mod, job.source);
        const packet = this.scene.render({ t: 0, dt: 0 }, true);
        queueMicrotask(() => this.onmessage({ data: { ...packet, id: job.id } }));
      }
    }
    terminate() {
      this.scene?.close();
    }
  };
  const mesh =
    "const m = new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());root.add(m);";
  const bad = mesh + "m.position.x=NaN;";
  const atNight = mesh + "return {update(t,night){if(night)throw Error('night fault')}};";
  const good = mesh + "return {update(t){m.rotation.y=Math.sin(t)}};";
  const header = '@@reply {"en":"Here you go!","cn":"完成"}\n';
  const asset =
    '@@asset {"kind":"toy","title":"玩具","en":"Toy","role":"object","radius":0.3,"height":1}\n';
  const draw = (source) =>
    header + asset + source + '\n@@world\n[{"op":"create","id":"first","kind":"toy","count":2}]';
  const fix = (source, ops = "[]") => header + asset + source + "\n@@world\n" + ops;
  let calls, responses, g, q, commits;
  const frame = { t: 2.75, dt: { night: false, d: { moving: 0, travel: 0 } }, modelError: true };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/imagine");
    const body = JSON.parse(options.body);
    calls.push(body);
    const response = responses.shift();
    const final = typeof response === "function" ? await response(body) : response;
    return new Response(JSON.stringify({ done: true, final }) + "\n");
  };
  function setup(...answers) {
    dropDrafts();
    trials.length = 0;
    calls = [];
    commits = [];
    responses = answers;
    g = {
      w: start("private-world", "blank", 5),
      library: { ...native },
      book: { id: "demo" },
      queue: [],
      recipes: [],
      notify() {},
      newRecording() {},
      toast() {},
      persist() {},
      retain() {},
      draftText() {},
      warn(s) {
        this.error = s;
      },
      commit(work, title, library) {
        const copy = structuredClone(this.w);
        edit(copy, library, work, title);
        this.w = copy;
        this.library = library;
        commits.push(work);
      },
    };
    g.repair = new RepairDesk(g);
    q = new CreationQueue(g);
  }
  async function drain() {
    for (let i = 0; i < 100 && g.active; i++) await new Promise((resolve) => setTimeout(resolve, 1));
    assert(!g.active);
  }
  async function submit() {
    q.enqueue("Make a new toy.", undefined, true);
    await drain();
  }
  try {
    setup("heard Make a new toy.\n" + draw(bad), fix(good));
    q.enqueue("", "synthetic-audio", true);
    await drain();
    assert.equal(calls.length, 2);
    assert.equal(calls[1].audio, undefined);
    assert.deepEqual(Object.keys(calls[1].world), ["repair"]);
    assert.equal(calls[1].world.repair.models.length, 1);
    assert.equal(calls[1].world.repair.models[0].source, bad);
    assert(!JSON.stringify(calls[1]).includes("private-world"));
    assert.equal(trials.length, 2);
    assert.equal(commits.length, 1);
    assert.equal(commits[0].origin, "voice");
    assert.equal(g.library.toy.source, good);
    assert.equal(g.w.entities.length, 3);
    q.artFailure("first", "late failure", frame);
    assert.equal(calls.length, 2);
    for (const answer of [
      fix(atNight),
      fix(bad),
      fix(good, '[{"op":"remove","id":"guji"}]'),
      fix(good).replace('"toy"', '"other"'),
      "invalid",
    ]) {
      setup(draw(bad), answer);
      await submit();
      assert.equal(calls.length, 2);
      assert.equal(commits.length, 0);
      assert.equal(g.w.entities.length, 1);
      assert.equal(g.book.unfinished[0].raw, draw(bad));
      assert.match(g.error, /原来的世界已保留/);
    }
    setup(draw(atNight), fix(good));
    await submit();
    assert.match(calls[1].world.repair.models[0].error, /night fault/);
    assert.equal(commits.length, 1);
    // A subsequent makeover gets an immutable visual, preserving siblings and
    // the old source. The repair cannot rename or reposition the original.
    const original = structuredClone(g.w.entities[1]);
    responses.push(header + '@@revise {"id":"first"}\n' + bad + "\n@@world\n[]", (body) =>
      fix(mesh).replace('"toy"', JSON.stringify(body.world.repair.models[0].kind)),
    );
    await submit();
    assert.equal(commits.length, 2);
    const edited = g.w.entities[1];
    assert.equal(edited.x, original.x);
    assert.equal(edited.name, original.name);
    assert.equal(g.library[edited.visual].source, mesh);
    assert.equal(g.w.entities[2].visual, undefined);
    assert.equal(g.library.toy.source, good);
    // A custom action may stay idle until a player triggers it. Do not charge
    // a repair for a motion claim that our built-in rig samples cannot test.
    const conditional = mesh + "m.name='jaw';return {update(t,n,d){m.rotation.x=d.bite?1:0}};";
    setup(draw(conditional).replace('"radius":0.3', '"checks":{"moving":["jaw"]},"radius":0.3'));
    await submit();
    assert.equal(calls.length, 1);
    assert.equal(commits.length, 1);
    setup(draw(good));
    await submit();
    q.artFailure("first", "worker transport", { ...frame, modelError: false });
    assert.equal(calls.length, 1);
    setup(draw(good), () => {
      g.w = structuredClone(g.w);
      return fix(mesh);
    });
    await submit();
    q.artFailure("first", "changed world", frame);
    await drain();
    assert.equal(commits.length, 1);
    assert.equal(g.error, "");
    setup(draw(good), fix(mesh));
    await submit();
    assert.equal(calls.length, 1);
    q.artFailure("first", "late failure", frame);
    q.artFailure("first_2", "late failure", frame);
    await drain();
    assert.equal(calls.length, 2);
    assert.equal(trials.at(-1).frame.t, 2.75);
    assert.equal(commits.length, 2);
    assert.equal(g.w.archive.length, 1);
    assert.equal(g.w.entities[1].visual, g.w.entities[2].visual);
    assert.equal(g.library[g.w.entities[1].visual].source, mesh);
    assert.equal(g.library.toy.source, good);
    setup(draw(good), fix(mesh + "return t=>{if(t===2.75)throw Error('same fault')}"));
    await submit();
    q.artFailure("first", "late failure", frame);
    await drain();
    assert.equal(commits.length, 1);
    assert.equal(calls.length, 2);
    assert.match(g.error, /动画暂停/);
    setup(draw(good));
    await submit();
    g.w = structuredClone(g.w);
    q.artFailure("first", "restored", frame);
    assert.equal(calls.length, 1);
    setup(draw(bad), () => {
      q.cancel(g.active);
      return fix(good);
    });
    await submit();
    assert.equal(calls.length, 2);
    assert.equal(commits.length, 0);
    assert.equal(g.error, "");
    console.log("Automatic model repair: scoped, verified, cancellable, single attempt.");
  } finally {
    dropDrafts();
    Object.assign(globalThis, previous);
  }
}
