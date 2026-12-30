import { ModelChannel } from "./model-pool";
import type { Material } from "three";
import { Shape, type Packet } from "./shape";
// Distinguish invalid guest output from a broken Worker or a cancelled load.
export class ModelError extends Error {}
export class Creation extends Shape {
  private channel?: ModelChannel;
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

  onFailure: (m: string, modelError: boolean) => void = () => {};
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
    this.channel?.close();
    this.channel = undefined;
  }
  async load(source: string, signal: AbortSignal) {
    if (this.channel || this.closed || this.fixed) throw Error("造物已加载或已关闭。");
    const start = performance.now();
    return new Promise<this>((resolve, reject) => {
      const abort = () => {
        this.dispose();
        reject(Error("已取消"));
      };
      if (signal.aborted) return abort();
      signal.addEventListener("abort", abort, { once: true });
      const fail = (m: string, modelError = false) => {
        if (this.closed || this.fixed) return;
        this.pending = false;
        this.releaseWorker();
        this.closed = true;
        this.settled();
        signal.removeEventListener("abort", abort);
        if (!this.ticking) {
          this.dispose();
          reject(modelError ? new ModelError(m) : Error(m));
        } else this.onFailure(m, modelError);
      };
      const receive = (data: Packet) => {
        if (this.closed || this.fixed) return;
        this.pending = false;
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
          fail((e instanceof Error ? e.message : String(e)).slice(0, 240), true);
        }
      };
      this.channel = new ModelChannel(source, receive, fail);
      this.channel.send();
    });
  }
  tick(dt: number) {
    if (!this.channel || !this.ticking || this.closed || this.pending) return;
    this.sentAt = performance.now();
    this.time += dt;
    this.pending = true;
    this.channel.send({ t: this.time, dt: this.frame });
  }
  dispose() {
    this.settled();
    this.closed = true;
    this.pending = false;
    this.base = undefined;
    this.releaseWorker();
    super.dispose();
  }
}
