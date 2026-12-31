import assert from "node:assert/strict";
import { Scene } from "three";

// Exercise the real QuickJS packet, model and actor lifecycle using synthetic factories.
// Only the canvas texture and the asynchronous worker transport are simulated.
export async function checkSleep(use, mod) {
  const { Actor } = await use("art/figures");
  const { start, make, native } = await use("engine/library");
  const { openScene } = await use("bridge/art-vm");
  const world = start("Rest", "blank", 12);
  const workers = new Set();
  const errors = [];
  let ticks = 0;
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    Worker: globalThis.Worker,
  };
  globalThis.window = globalThis;
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
    }),
  };
  globalThis.Worker = class {
    constructor() {
      workers.add(this);
    }
    postMessage(frame) {
      if (frame.source) this.scene = openScene(mod, frame.source);
      else ticks++;
      const data = frame.source ? this.scene.render({ t: 0, dt: 0 }, true) : this.scene.render(frame);
      queueMicrotask(() => this.onmessage({ data: { ...data, id: frame.id } }));
    }
    terminate() {
      if (workers.delete(this)) this.scene?.close();
    }
  };
  function create(callback, hidden = false, replay = false) {
    const s = {
      ...native.grove,
      kind: "test",
      source:
        "const a=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());root.add(a);" +
        callback,
    };
    const e = make(world, s, 0, 0, { data: { hidden } });
    const actor = new Actor(world, e, s, new Scene(), 0, true, (m) => errors.push(m), replay);
    const f = actor.figure;
    const step = async (t) => {
      actor.step(world, e, t, 1 / 30, t, 0, 0, t);
      await f.loaded;
      await f.painted();
    };
    return { actor, e, f, step, mesh: () => f.modelRoot().children[0] };
  }
  try {
    const fixed = create("");
    await fixed.f.loaded;
    assert.equal(fixed.f.status().state, "fixed");
    assert.equal(workers.size, 0);
    await fixed.step(0);
    assert.equal(fixed.actor.halo.visible, false);
    const paint = fixed.mesh().material;
    const original = paint.color.clone();
    Object.assign(fixed.e.fx, { tint: "#ff2244", glow: 0.8, opacity: 0.4 });
    await fixed.step(1);
    assert.equal(fixed.actor.halo.visible, true);
    assert.equal(paint.opacity, 0.4);
    assert.ok(!paint.color.equals(original));
    fixed.e.fx = {};
    await fixed.step(2);
    assert.equal(fixed.actor.halo.visible, false);
    assert.equal(paint.opacity, 1);
    assert.ok(!paint.transparent && paint.color.equals(original));
    assert.equal(ticks, 0);
    fixed.actor.dispose();

    const animated = create(
      "let i=0;return {update(t,night,d){a.position.x=++i;a.position.y=d.level||0}}",
      true,
    );
    await animated.step(0);
    assert.equal(workers.size, 0);
    assert.equal(animated.f.status().state, "sleeping");
    animated.e.data.hidden = false;
    await animated.step(1);
    await animated.step(2);
    assert.equal(animated.f.status().state, "animated");
    const prior = animated.mesh().matrix.elements[12];
    const sent = ticks;
    animated.e.fx.visible = false;
    await animated.step(2);
    await animated.step(3);
    assert.equal(ticks, sent);
    animated.e.fx = { level: 7 };
    await animated.step(2);
    assert.equal(ticks, sent + 1);
    assert.equal(animated.mesh().matrix.elements[12], prior + 1);
    assert.equal(animated.mesh().matrix.elements[13], 7);
    const worker = [...workers][0];
    animated.f.step(4, animated.e, 0, 0, 0, 0, 0);
    worker.onmessageerror();
    worker.onmessageerror();
    assert.equal(animated.f.status().state, "failed");
    assert.equal(errors.length, 1);
    assert.equal(workers.size, 0);
    animated.actor.dispose();

    const replay = create("return t=>{if(t>5)a.position.y=3}", true, true);
    await replay.f.loaded;
    await replay.step(6);
    assert.equal(replay.mesh().matrix.elements[13], 3);
    replay.actor.dispose();
    assert.equal(workers.size, 0);
  } finally {
    for (const w of workers) w.terminate();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
}
