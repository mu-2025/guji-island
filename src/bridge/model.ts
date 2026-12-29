import type { Material } from "three";
import { Shape, type Packet } from "./shape";
export class Creation extends Shape {
  private worker?: Worker = new Worker(new URL("./vm.worker.ts", import.meta.url), {
    type: "module",
  });
  frame: Record<string, unknown> = {};
  time = 0;
  pending = false;
  closed = false;
  private ticking = false;
  loadMs?: number;
  sentAt = 0;
  lastReply = 0;
  private base?: { states: ArrayBuffer; alpha: boolean[] };
  private effect?: string;
  get fixed() {
    return !!this.base;
  }
  // A fixed model has no subsequent packet to undo a temporary tint, glow or opacity.
  // Restore its original materials only when the host-side effect changes.
  repaint(mark: string) {
    if (!this.base) return true;
    if (this.effect === mark) return false;
    if (this.effect !== undefined) {
      this.unpack({ entries: [], arrays: [this.base.states] });
      const { alpha } = this.base;
      this.nodes.forEach((node, i) => {
        const m = node.material as Material;
        if (m.transparent !== alpha[i]) {
          m.transparent = alpha[i];
          m.needsUpdate = true;
        }
        delete m.userData.previous;
        delete m.userData.tuned;
      });
    }
    this.effect = mark;
    return true;
  }
  private timer = 0;
  private fail?: (message: string) => void;

  onFailure: (m: string) => void = () => {};
  private paintDone?: () => void;
  painted() {
    if (this.pending && !this.closed)
      return new Promise<void>((resolve) => {
        this.paintDone = resolve;
      });
  }
  private settled() {
    this.paintDone?.();
    this.paintDone = undefined;
  }
  private releaseWorker() {
    this.worker?.terminate();
    this.worker = undefined;
    this.fail = undefined;
  }
  async load(source: string, signal: AbortSignal) {
    const worker = this.worker;
    if (!worker) throw Error("造物已关闭。");
    const start = performance.now();
    return new Promise<this>((resolve, reject) => {
      const abort = () => {
        this.dispose();
        reject(Error("已取消"));
      };
      if (signal.aborted) return abort();
      signal.addEventListener("abort", abort, { once: true });
      const fail = (m: string) => {
        if (this.closed || this.fixed) return;
        this.pending = false;
        clearTimeout(this.timer);
        this.releaseWorker();
        this.closed = true;
        this.settled();
        signal.removeEventListener("abort", abort);
        if (!this.ticking) {
          this.dispose();
          reject(Error(m));
        } else this.onFailure(m);
      };
      this.fail = fail;
      worker.onerror = (e) => {
        e.preventDefault();
        fail(e.message || "代码运行环境加载失败");
      };
      worker.onmessageerror = () => fail("造物响应无法读取。");
      worker.onmessage = ({ data }: MessageEvent<Packet>) => {
        if (this.closed || this.fixed) return;
        this.pending = false;
        clearTimeout(this.timer);
        try {
          if (data.error) throw Error(data.error);
          this.unpack(data);
          this.lastReply = performance.now();
          this.settled();
          // A single validated mesh packet is sufficient to show the creation.
          if (this.first) {
            this.first = false;
            this.loadMs = this.lastReply - start;
            if (data.fixed) {
              this.base = {
                states: data.arrays[0],
                alpha: this.nodes.map((node) => (node.material as Material).transparent),
              };
              this.releaseWorker();
            } else this.ticking = true;
            signal.removeEventListener("abort", abort);
            resolve(this);
          }
        } catch (e) {
          fail(String(e).slice(0, 240));
        }
      };
      this.timer = window.setTimeout(() => fail("场景构建超时，已终止代码。"), 15000);
      try {
        worker.postMessage({ source });
      } catch {
        fail("无法发送造物脚本。");
      }
    });
  }
  tick(dt: number) {
    if (!this.worker || this.closed || this.pending) return;
    this.sentAt = performance.now();
    this.time += dt;
    this.pending = true;
    try {
      this.worker.postMessage({ t: this.time, dt: this.frame });
    } catch {
      this.fail?.("无法发送动画状态，已暂停。");
      return;
    }
    this.timer = window.setTimeout(
      () => this.fail?.("动画计算超时，已暂停。"),
      this.ticking ? 3500 : 6000,
    );
  }
  dispose() {
    this.settled();
    this.closed = true;
    this.pending = false;
    this.base = undefined;
    clearTimeout(this.timer);
    this.releaseWorker();
    super.dispose();
  }
}
