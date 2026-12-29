// Synthetic transport failures are injected outside QuickJS. The isolation test
// uses the same module and fresh runtimes as the real animation Worker.
import assert from "node:assert/strict";

export async function checkPool(use, mod) {
  const { ModelChannel } = await use("bridge/model-pool");
  const { openScene } = await use("bridge/art-vm");
  const mesh = "root.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));";
  const a = openScene(
    mod,
    mesh + "globalThis.flag=1; THREE.Group.prototype.flag=1; return t=>{if(t)throw Error('expected')}",
  );
  const b = openScene(
    mod,
    mesh + "return t=>{if(globalThis.flag || root.flag)throw Error('crossed');root.position.x=t}",
  );
  try {
    a.render({ t: 0, dt: 0 }, true);
    b.render({ t: 0, dt: 0 }, true);
    assert.throws(() => a.render({ t: 1, dt: 0 }), /expected/);
    assert.equal(new Float32Array(b.render({ t: 7, dt: 0 }).arrays[0])[12], 7);
  } finally {
    a.close();
    b.close();
  }

  const previous = {
    Worker: globalThis.Worker,
    window: globalThis.window,
    document: globalThis.document,
  };
  const threads = [];
  const listeners = new EventTarget();
  listeners.hidden = false;
  globalThis.document = listeners;
  globalThis.window = globalThis;
  globalThis.Worker = class {
    messages = [];
    stopped = false;
    constructor() {
      threads.push(this);
    }
    postMessage(m) {
      this.messages.push(m);
    }
    answer(id, value) {
      this.onmessage({ data: { id, value } });
    }
    terminate() {
      this.stopped = true;
    }
  };
  const replies = [],
    errors = [],
    channels = [];
  function create(i) {
    const c = new ModelChannel(
      "source" + i,
      (p) => replies.push([i, p.value]),
      (message) => {
        errors.push([i, message]);
        c.close();
      },
    );
    channels.push(c);
    c.send();
    return c;
  }
  function background(value) {
    listeners.hidden = value;
    listeners.dispatchEvent(new Event("visibilitychange"));
  }
  try {
    for (let i = 0; i < 33; i++) create(i);
    assert.equal(threads.length, 16);
    const lane = threads[0],
      first = channels[0],
      second = channels[16],
      third = channels[32];
    assert.equal(lane.messages.length, 1);
    background(true);
    lane.answer(first.id, 1);
    assert.equal(lane.messages.length, 1);
    background(false);
    assert.equal(lane.messages.at(-1).id, second.id);
    lane.answer(second.id, 2);
    lane.answer(third.id, 3);
    first.send({ t: 1, dt: {} });
    second.send({ t: 2, dt: {} });
    // A lost worker must only fail its head. Restore an outstanding sibling
    // from its own source. Discard any replies still queued on the old port.
    lane.onmessageerror();
    assert.ok(lane.stopped);
    assert.equal(errors.length, 1);
    assert.equal(errors[0][0], 0);
    const replacement = threads.at(-1);
    assert.equal(replacement.messages[0].source, "source16");
    assert.equal(replacement.messages[0].t, 2);
    lane.answer(second.id, 99);
    replacement.answer(second.id, 4);
    third.send({ t: 3, dt: {} });
    assert.equal(replacement.messages.at(-1).source, "source32");
    third.close();
    replacement.answer(third.id, 5);
    assert.deepEqual(replies, [
      [0, 1],
      [16, 2],
      [32, 3],
      [16, 4],
    ]);
    second.send({ t: 4, dt: {} });
    assert.equal(replacement.messages.at(-1).source, undefined);
    replacement.answer(second.id, 6);
    assert.deepEqual(replies.at(-1), [16, 6]);
    // Cancel a queued load before dispatch.
    channels[17].close();
    threads[1].answer(channels[1].id, 7);
    assert.equal(threads[1].messages.length, 1);
  } finally {
    for (const c of channels) c.close();
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  }
  assert.ok(threads.every((t) => t.stopped));
}
