import type { Evidence, Trial, Update } from "./types";
// All probes use a disposable worker, independent of the playable scene.
export function inspect(trial: Trial, signal: AbortSignal, update: Update) {
  signal.throwIfAborted();
  return new Promise<Evidence>((resolve, reject) => {
    const worker = new Worker(new URL("./inspect.worker.ts", import.meta.url), { type: "module" });
    function close() {
      signal.removeEventListener("abort", abort);
      clearTimeout(timer);
      worker.terminate();
    }
    function fail(s: string) {
      close();
      reject(Error(s));
    }
    function abort() {
      close();
      reject(signal.reason);
    }
    const timer = window.setTimeout(() => fail("本机验证超时，未能确认结果。"), 45000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }) => {
      if (data.status) {
        update(data.status);
        return;
      }
      if (data.error) {
        fail(data.error);
        return;
      }
      close();
      resolve(data.facts);
    };
    worker.onerror = (ev) => {
      ev.preventDefault();
      fail("本机验证没有完成。请刷新后重试。");
    };
    worker.onmessageerror = () => fail("无法读取验证结果。");
    try {
      worker.postMessage(trial);
    } catch (e) {
      close();
      reject(e);
    }
  });
}
