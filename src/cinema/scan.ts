import type { Take } from "./memory";
import type { Library } from "../engine/types";
import type { Path } from "./path";
export function tracePath(take: Take, library: Library, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<Path>((resolve, reject) => {
    const worker = new Worker(new URL("./path.worker.ts", import.meta.url), { type: "module" });
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      worker.terminate();
    }
    function stop() {
      cleanup();
      reject(Error("已取消回放。"));
    }
    function unavailable() {
      cleanup();
      reject(Error("回放资源未加载。请检查网络后重新载入。"));
    }
    const timer = window.setTimeout(() => {
      cleanup();
      reject(Error("回放计算超时。请重新载入或返回对话。"));
    }, 35000);
    signal.addEventListener("abort", stop, { once: true });
    worker.onerror = unavailable;
    worker.onmessageerror = unavailable;
    worker.onmessage = ({ data }) => {
      if (data.unavailable) return unavailable();
      cleanup();
      if (data.error) reject(Error(data.error));
      else resolve(data.result);
    };
    const lib = Object.fromEntries(
      Object.entries(library).map(([k, s]) => [k, { ...s, source: s.source ? "custom" : undefined }]),
    );
    try {
      worker.postMessage({ take, lib });
    } catch (err) {
      cleanup();
      reject(err);
    }
  });
}
