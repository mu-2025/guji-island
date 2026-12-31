import assert from "node:assert/strict";
import * as T from "three";
import { createServer } from "vite";

class FakeNode {
  constructor(parent = null) {
    this.parentElement = parent;
    this.listeners = new Map();
    this.dataset = {};
    this.captured = new Set();
  }
  addEventListener(type, fn, opts) {
    const capture = typeof opts === "boolean" ? opts : !!opts?.capture;
    const signal = typeof opts === "object" ? opts?.signal : undefined;
    if (signal?.aborted) return;
    const entry = { fn, capture };
    const list = this.listeners.get(type) ?? [];
    list.push(entry);
    this.listeners.set(type, list);
    signal?.addEventListener("abort", () => {
      const cur = this.listeners.get(type);
      if (!cur) return;
      const idx = cur.indexOf(entry);
      if (idx >= 0) cur.splice(idx, 1);
    });
  }
  setPointerCapture(id) {
    this.captured.add(id);
  }
  hasPointerCapture(id) {
    return this.captured.has(id);
  }
  releasePointerCapture(id) {
    this.captured.delete(id);
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 };
  }
}

function dispatch(chain, target, type, init = {}) {
  let stopped = false;
  let immediate = false;
  let prevented = false;
  const event = {
    type,
    target,
    isPrimary: true,
    button: 0,
    buttons: type === "pointermove" ? 1 : 0,
    pointerId: 1,
    pointerType: "mouse",
    clientX: 400,
    clientY: 300,
    shiftKey: false,
    timeStamp: 100,
    cancelable: true,
    ...init,
    stopPropagation() {
      stopped = true;
    },
    stopImmediatePropagation() {
      stopped = true;
      immediate = true;
    },
    preventDefault() {
      prevented = true;
    },
  };
  const invoke = (node, capture) => {
    const list = [...(node.listeners.get(type) ?? [])];
    for (const entry of list) {
      if (capture !== null && entry.capture !== capture) continue;
      entry.fn(event);
      if (immediate) break;
    }
  };
  for (const node of chain) {
    if (node === target) {
      // At target, listeners run in registration order regardless of capture flag.
      invoke(node, null);
    } else {
      invoke(node, true);
    }
    if (stopped) return { event, stopped, prevented };
  }
  for (let i = chain.length - 2; i >= 0; i--) {
    invoke(chain[i], false);
    if (stopped) return { event, stopped, prevented };
  }
  return { event, stopped, prevented };
}

const win = new FakeNode();
const doc = new FakeNode(win);
const sceneEl = new FakeNode(doc);
const canvas = new FakeNode(sceneEl);
canvas.clientWidth = 800;
canvas.clientHeight = 600;
const chain = [win, doc, sceneEl, canvas];

globalThis.window = win;
globalThis.document = doc;

const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});

try {
  const { Drag } = await server.ssrLoadModule("/src/art/drag.ts");
  const { native, start } = await server.ssrLoadModule("/src/engine/library.ts");
  const { floorAt } = await server.ssrLoadModule("/src/engine/position.ts");

  const world = start("synthetic", "blank", 7);
  const guji = world.entities.find((e) => e.id === "guji");
  assert.ok(guji, "starter world has guji");
  guji.x = 0;
  guji.z = 0;

  const camera = new T.OrthographicCamera(-6, 6, 4.5, -4.5, 0.1, 100);
  camera.position.set(0, 10, 12);
  camera.lookAt(0, 0.5, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  // Build a thin multi-material mesh at (0, floor, 0) so we test both Material[] and ring fallback.
  const floor = floorAt(world, guji, 0, 0);
  const root = new T.Group();
  const group = new T.Group();
  group.userData.actor = guji.id;
  group.position.set(0, floor, 0);
  const mesh = new T.Mesh(
    new T.BoxGeometry(0.18, 0.8, 0.18),
    Array.from({ length: 6 }, () => new T.MeshBasicMaterial({ opacity: 1 })),
  );
  mesh.position.set(0, 0.4, 0);
  root.add(mesh);
  group.add(root);
  group.updateMatrixWorld(true);

  const actors = new Map([
    [
      guji.id,
      {
        key: guji.id,
        kind: guji.kind,
        x: 0,
        y: floor,
        z: 0,
        s: 1,
        group,
        figure: { root },
      },
    ],
  ]);

  const project = (x, y, z) => {
    const p = new T.Vector3(x, y, z).project(camera);
    return { x: ((p.x + 1) * 800) / 2, y: ((1 - p.y) * 600) / 2 };
  };

  // Register a simulated OrbitControls listener BEFORE Drag (just like Stage does).
  const orbitEvents = [];
  let docCaptureSawDown = 0;
  doc.addEventListener("pointerdown", () => docCaptureSawDown++, { capture: true });
  canvas.addEventListener("pointerdown", (e) => orbitEvents.push(["down", e.pointerType, e.pointerId]));
  win.addEventListener("pointermove", (e) => orbitEvents.push(["move", e.pointerType, e.pointerId]));

  let editing = true;
  let selected = guji.id;
  const drops = [];
  const inspected = [];
  const drag = new Drag(
    canvas,
    camera,
    actors,
    {
      world: () => world,
      catalog: () => native,
      selected: () => selected,
      allowDrag: () => editing,
      onDrag: () => {},
      onDrop: (op) => drops.push(op),
      hint: () => {},
      onInspect: (id) => inspected.push(id),
      onTap: () => {},
    },
    () => {},
  );

  // 1. Multi-material direct mouse drag blocks OrbitControls on pointerdown & commits drop,
  // while document capture (Tooltip) still observes pointerdown.
  const center = project(0, floor + 0.4, 0);
  dispatch(chain, canvas, "pointerdown", { clientX: center.x, clientY: center.y, pointerId: 1 });
  assert.equal(docCaptureSawDown, 1, "document capture should run before canvas drag intercept");
  assert.equal(orbitEvents.length, 0, "OrbitControls must not see editable mouse pointerdown");
  assert.equal(canvas.hasPointerCapture(1), true, "canvas should capture editable mouse pointer");
  dispatch(chain, canvas, "pointermove", { clientX: center.x + 120, clientY: center.y - 40, pointerId: 1 });
  assert.equal(drag.active, true);
  assert.equal(orbitEvents.length, 0, "OrbitControls must not see drag pointermove");
  dispatch(chain, canvas, "pointerup", { clientX: center.x + 120, clientY: center.y - 40, pointerId: 1 });
  assert.equal(drops.length, 1);
  assert.equal(canvas.hasPointerCapture(1), false);
  // 1b. Immediately re-dragging at the exact drop pixel (before any animation frame runs!)
  // must immediately hit the snapped actor and survive lostpointercapture firing before pointerup.
  guji.x = drops[0].x;
  guji.z = drops[0].z;
  assert.equal(canvas.dataset.hit, "free", "cursor hit state should stay 'free' right after drop");
  orbitEvents.length = 0;
  const dropSpot = { x: center.x + 120, y: center.y - 40 };
  dispatch(chain, canvas, "pointerdown", { clientX: dropSpot.x, clientY: dropSpot.y, pointerId: 1 });
  assert.equal(orbitEvents.length, 0, "immediate re-drag at drop spot must not fall through to OrbitControls");
  dispatch(chain, canvas, "pointermove", { clientX: dropSpot.x - 120, clientY: dropSpot.y + 40, pointerId: 1 });
  assert.equal(drag.active, true);
  // Simulate Chrome on macOS releasing pointer capture and firing lostpointercapture BEFORE pointerup.
  canvas.releasePointerCapture(1);
  dispatch(chain, canvas, "lostpointercapture", { pointerId: 1, clientX: dropSpot.x - 120, clientY: dropSpot.y + 40 });
  assert.equal(drag.active, true, "lostpointercapture before pointerup must not cancel an active drag");
  dispatch(chain, canvas, "pointerup", { clientX: dropSpot.x - 120, clientY: dropSpot.y + 40, pointerId: 1 });
  assert.equal(drops.length, 2, "drag must still commit on pointerup after lostpointercapture");
  guji.x = drops[1].x;
  guji.z = drops[1].z;

  // 2. Off-mesh ground ring point misses when unselected, hits via fallback when selected.
  const ringEdge = project(guji.x + 0.46, floor, guji.z);
  selected = undefined;
  orbitEvents.length = 0;
  dispatch(chain, canvas, "pointerdown", { clientX: ringEdge.x, clientY: ringEdge.y, pointerId: 2 });
  assert.equal(orbitEvents.length, 1, "unselected off-mesh click should pass to OrbitControls");
  dispatch(chain, canvas, "pointerup", { clientX: ringEdge.x, clientY: ringEdge.y, pointerId: 2 });

  selected = guji.id;
  orbitEvents.length = 0;
  dispatch(chain, canvas, "pointerdown", { clientX: ringEdge.x, clientY: ringEdge.y, pointerId: 3 });
  assert.equal(orbitEvents.length, 0, "selected ring click must be claimed by Drag, not OrbitControls");
  dispatch(chain, canvas, "pointermove", { clientX: ringEdge.x + 35, clientY: ringEdge.y, pointerId: 3 });
  assert.equal(drag.active, true, "ring fallback drag should activate");
  dispatch(chain, canvas, "pointerup", { clientX: ringEdge.x + 35, clientY: ringEdge.y, pointerId: 3 });
  assert.equal(drops.length, 3);
  guji.x = drops[2].x;
  guji.z = drops[2].z;
  const currentCenter = project(guji.x, floor + 0.4, guji.z);

  // 3. Cancelling mid-drag (Esc / commit / mode exit) swallows remaining moves until pointerup.
  orbitEvents.length = 0;
  dispatch(chain, canvas, "pointerdown", {
    clientX: currentCenter.x,
    clientY: currentCenter.y,
    pointerId: 4,
    pointerType: "touch",
  });
  assert.equal(orbitEvents.length, 1, "touch pointerdown flows through for two-finger pinch");
  dispatch(chain, canvas, "pointermove", {
    clientX: currentCenter.x + 30,
    clientY: currentCenter.y,
    pointerId: 4,
    pointerType: "touch",
  });
  assert.equal(drag.active, true);
  drag.cancel();
  assert.equal(drag.active, false);
  dispatch(chain, canvas, "pointermove", {
    clientX: currentCenter.x + 90,
    clientY: currentCenter.y,
    pointerId: 4,
    pointerType: "touch",
  });
  assert.equal(orbitEvents.length, 1, "cancelled drag must swallow subsequent moves until pointerup");
  dispatch(chain, canvas, "pointerup", {
    clientX: currentCenter.x + 90,
    clientY: currentCenter.y,
    pointerId: 4,
    pointerType: "touch",
  });

  // 4. Second touch finger cancels without swallowing so OrbitControls can pinch.
  orbitEvents.length = 0;
  dispatch(chain, canvas, "pointerdown", {
    clientX: currentCenter.x,
    clientY: currentCenter.y,
    pointerId: 5,
    pointerType: "touch",
  });
  dispatch(chain, canvas, "pointermove", {
    clientX: currentCenter.x + 25,
    clientY: currentCenter.y,
    pointerId: 5,
    pointerType: "touch",
  });
  assert.equal(drag.active, true);
  dispatch(chain, canvas, "pointerdown", {
    clientX: currentCenter.x + 80,
    clientY: currentCenter.y,
    pointerId: 6,
    isPrimary: false,
    pointerType: "touch",
  });
  assert.equal(drag.active, false);
  dispatch(chain, canvas, "pointermove", {
    clientX: currentCenter.x + 40,
    clientY: currentCenter.y,
    pointerId: 5,
    pointerType: "touch",
  });
  assert.equal(
    orbitEvents.some(([kind, , id]) => kind === "move" && id === 5),
    true,
    "multi-touch takeover must not swallow pointermove",
  );

  // 5. Drag handle (.object-tag / .tag-name) click inspects; drag moves without OrbitControls.
  const handleEl = new FakeNode(sceneEl);
  orbitEvents.length = 0;
  drag.handle({ isPrimary: true, button: 0, pointerId: 7, clientX: 200, clientY: 200 }, guji.id, "ground", handleEl);
  assert.equal(handleEl.hasPointerCapture(7), true);
  dispatch(chain, canvas, "pointerup", { clientX: 201, clientY: 200, pointerId: 7 });
  assert.deepEqual(inspected, [guji.id]);
  assert.equal(handleEl.hasPointerCapture(7), false);

  // 6. Outside edit mode, dragging directly on the selected object passes to OrbitControls.
  editing = false;
  orbitEvents.length = 0;
  dispatch(chain, canvas, "pointerdown", { clientX: currentCenter.x, clientY: currentCenter.y, pointerId: 8 });
  dispatch(chain, canvas, "pointermove", { clientX: currentCenter.x + 40, clientY: currentCenter.y, pointerId: 8 });
  dispatch(chain, canvas, "pointerup", { clientX: currentCenter.x + 40, clientY: currentCenter.y, pointerId: 8 });
  assert.equal(drag.active, false);
  assert.equal(drops.length, 3);
  assert.ok(orbitEvents.length >= 2, "view-mode drag must reach OrbitControls");

  drag.dispose();
  console.log("Edit drag, ring fallback, OrbitControls isolation and cancellation passed.");
} finally {
  await server.close();
}
