import type { QuickJSWASMModule } from "quickjs-emscripten-core";
import library from "../../scripts/library.txt?raw";
import bridge from "./guest.js?raw";

export function openScene(mod: QuickJSWASMModule, source: string) {
  const vm = mod.newContext();
  vm.runtime.setMemoryLimit(65 * 1024 * 1024);
  vm.runtime.setMaxStackSize(768 * 1024);
  // Cold WASM startup and mesh construction can coincide with browser tab
  // throttling. Keep an independent bound on the steady-state animation.
  let deadline = performance.now() + 8500;
  vm.runtime.setInterruptHandler(() => performance.now() > deadline);
  function run(script: string) {
    const ret = vm.evalCode(script, "scene.js", { type: "global" });
    if (ret.error) {
      let msg = "Scene program failed";
      try {
        msg = vm.dump(ret.error)?.message || msg;
      } finally {
        ret.error.dispose();
      }
      throw Error(String(msg).slice(0, 220));
    }
    return ret.value;
  }
  try {
    run(library).dispose();
    run(bridge + "\nconst art=build(" + JSON.stringify(source) + ")").dispose();
  } catch (e) {
    vm.dispose();
    throw e;
  }
  const render = (
    tick: {
      t: number;
      dt: unknown;
    },
    first = false,
  ) => {
    deadline = performance.now() + (first ? 3300 : tick.t < 0.5 ? 1400 : 600);
    const handle = run("art.pack(" + [tick.t, JSON.stringify(tick.dt), first].join(",") + ")");
    const str = vm.getString(handle);
    handle.dispose();
    if (str.length > (first ? 950000 : 190000)) throw Error("Scene metadata too large");
    const { entries, specs, fixed } = JSON.parse(str);
    if (!Array.isArray(entries) || entries.length > 1700) throw Error("Invalid geometry");
    const arrays: ArrayBuffer[] = [];
    let bytes = 0;
    for (let i = 0; i <= entries.length; i++) {
      const h = run("art.data(" + i + ")");
      const v = vm.getArrayBuffer(h);
      try {
        bytes += v.value.byteLength;
        if (bytes > 20000000 || (!first && bytes > 3600000)) throw Error("Mesh data too large");
        const a = new Uint8Array(v.value.byteLength);
        a.set(v.value);
        arrays.push(a.buffer);
      } finally {
        v.dispose();
        h.dispose();
      }
    }
    return { entries, specs, arrays, fixed: first && fixed === true };
  };
  return { render, close: () => vm.dispose() };
}
