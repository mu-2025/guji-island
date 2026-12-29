import { boot } from "./quick";
import { openScene } from "./art-vm";

// The WASM module is shared. openScene creates a fresh runtime and context
// (including independent globals, memory limits and execution deadline) per id.
const scenes = new Map<number, ReturnType<typeof openScene>>();
function closeScene(id: number) {
  const scene = scenes.get(id);
  scenes.delete(id);
  scene?.close();
}

self.onmessage = async ({ data }) => {
  const { id, source, t, dt } = data;
  try {
    const mod = await boot;
    if (data.close) {
      closeScene(id);
      return;
    }
    let scene = scenes.get(id);
    if (source !== undefined) {
      scene = openScene(mod, source);
      scenes.set(id, scene);
    }
    if (!scene) throw Error("造物已关闭。");
    // After replacement the host still has the validated geometry. Prime the
    // fresh VM's buffers before sampling the current pose.
    if (source !== undefined && t !== undefined) scene.render({ t: 0, dt: 0 }, true);
    const out = t === undefined ? scene.render({ t: 0, dt: 0 }, true) : scene.render({ t, dt });
    if (out.fixed) closeScene(id);
    postMessage({ ...out, id }, { transfer: out.arrays });
  } catch (e) {
    closeScene(id);
    postMessage({ id, error: e instanceof Error ? e.message : "Scene error" });
  }
};
