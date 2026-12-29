import type { Packet } from "./shape";

type Frame = { t: number; dt: Record<string, unknown> };
type Job = { client: ModelChannel; frame?: Frame };
type Reply = Packet & { id: number };

const limit = 16;
const lanes = new Set<Lane>();
let nextId = 0;
let suspended = false;

export function modelWorkerCount() {
  let count = 0;
  for (const lane of lanes) if (lane.running) count++;
  return count;
}

function visibility() {
  suspended = document.hidden;
  for (const lane of lanes) lane.visibility();
}

function allocate() {
  if (!lanes.size && typeof document !== "undefined") {
    suspended = document.hidden;
    document.addEventListener?.("visibilitychange", visibility);
  }
  if (lanes.size < limit) {
    const lane = new Lane();
    lanes.add(lane);
    return lane;
  }
  let best: Lane | undefined;
  for (const lane of lanes) {
    if (!best || lane.clients.size < best.clients.size) best = lane;
  }
  return best!;
}

// Each client owns a separate VM and at most one outstanding request. An id is
// never reused, even if the same entity is deleted and recreated in a new world.
export class ModelChannel {
  readonly id = ++nextId;
  private lane = allocate();
  generation = 0;
  constructor(
    readonly source: string,
    readonly receive: (packet: Packet) => void,
    readonly fail: (message: string) => void,
  ) {
    this.lane.clients.add(this);
  }
  send(frame?: Frame) {
    this.lane.enqueue({ client: this, frame });
  }
  close() {
    this.lane.release(this);
  }
}

class Lane {
  readonly clients = new Set<ModelChannel>();
  private worker?: Worker;
  private generation = 0;
  private queue: Job[] = [];
  private sent = new Map<number, Job>();
  private timer?: number;
  private loading = false;

  get running() {
    return !!this.worker;
  }

  private start() {
    const worker = new Worker(new URL("./vm.worker.ts", import.meta.url), { type: "module" });
    this.worker = worker;
    this.generation++;
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (this.worker !== worker) return;
      const job = this.sent.get(data.id);
      if (!job) return;
      const head = this.head();
      this.sent.delete(data.id);
      // Drain waiting poses between builds. A new arrival must not keep
      // an already visible sibling still for the whole loading queue.
      if (this.loading) this.queue.sort((a, b) => Number(!!b.frame) - Number(!!a.frame));
      this.loading = false;
      if (job === head) this.watch();
      if (this.clients.has(job.client)) job.client.receive(data);
      this.pump();
    };
    worker.onerror = (e) => {
      e.preventDefault();
      if (this.worker === worker) this.restart(e.message || "代码运行环境加载失败");
    };
    worker.onmessageerror = () => {
      if (this.worker === worker) this.restart("造物响应无法读取。");
    };
    return worker;
  }

  enqueue(job: Job) {
    this.queue.push(job);
    this.pump();
  }

  private pump() {
    // Pipeline animation messages. Only one expensive initialization per lane
    // may run at a time, so queueing never spends another model's timeout.
    while (!suspended && !this.loading && this.queue.length) {
      const job = this.queue[0];
      const { client, frame } = job;
      if (!this.clients.has(client)) {
        this.queue.shift();
        continue;
      }
      const build = !this.worker || client.generation !== this.generation;
      if (build && this.sent.size) return;
      this.queue.shift();
      try {
        const worker = this.worker ?? this.start();
        worker.postMessage({ id: client.id, source: build ? client.source : undefined, ...frame });
        client.generation = this.generation;
        this.loading = build;
        this.sent.set(client.id, job);
        if (this.sent.size === 1) this.watch();
      } catch {
        client.fail(frame ? "无法发送动画状态，已暂停。" : "无法发送造物脚本。");
      }
    }
  }

  private head() {
    return this.sent.values().next().value;
  }

  private watch() {
    clearTimeout(this.timer);
    const job = this.head();
    if (!job || suspended) return;
    const building = this.loading;
    this.timer = window.setTimeout(
      () => {
        if (this.head() !== job) return;
        this.restart(building ? "场景构建超时，已终止代码。" : "动画计算超时，已暂停。");
      },
      building ? 15000 : 3500,
    );
  }

  visibility() {
    this.watch();
    this.pump();
  }

  private stop() {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = undefined;
    this.sent.clear();
    this.loading = false;
  }

  // Script errors arrive as ordinary tagged replies. Only a transport failure
  // or a stuck worker needs replacement. Recreate siblings lazily on their own
  // next frame; never retry the job that blocked the worker.
  private restart(reason: string) {
    const [failed, ...others] = this.sent.values();
    this.stop();
    this.queue.unshift(...others);
    if (failed && this.clients.has(failed.client)) failed.client.fail(reason);
    this.pump();
  }

  release(client: ModelChannel) {
    if (!this.clients.delete(client)) return;
    // A hidden tab may stay suspended indefinitely. Drop queued source/frame
    // references immediately, but keep the watchdog for any in-flight work.
    this.queue = this.queue.filter((job) => job.client !== client);
    if (!this.clients.size) {
      this.stop();
      this.queue = [];
      lanes.delete(this);
      if (!lanes.size && typeof document !== "undefined")
        document.removeEventListener?.("visibilitychange", visibility);
    } else if (this.worker && client.generation === this.generation) {
      this.worker.postMessage({ id: client.id, close: true });
    }
  }
}
