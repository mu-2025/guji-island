import { lite } from "../edition";
import weather from "./weather.mp3";
import { weatherLines } from "./weather";

let worker: Worker | undefined;
let serial = 0;
let progress = 0;
export const startingVoice = -2;
const listeners = new Set<() => void>();
export function voiceProgress() {
  return progress;
}
export function subscribeVoice(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function update(value: number) {
  progress = value;
  listeners.forEach((fn) => fn());
}
const jobs = new Map<number, (samples?: Float32Array<ArrayBuffer>) => void>();
let timer: number;
function failed() {
  worker?.terminate();
  worker = undefined;
  window.clearTimeout(timer);
  update(-1);
  jobs.forEach((done) => done());
}

export function prepareVoice() {
  if (!lite || worker) return;
  try {
    worker = new Worker(new URL("./voice.worker.ts", import.meta.url), { type: "module" });
    update(startingVoice);
    timer = window.setTimeout(failed, 120000);
    const active = worker;
    worker.onerror = () => {
      if (worker === active) failed();
    };
    worker.onmessage = ({ data }) => {
      if (worker !== active) return;
      if (data.download) {
        window.clearTimeout(timer);
        timer = window.setTimeout(failed, 120000);
        update(Math.min(99, data.download));
        return;
      }
      if (data.failed) return failed();
      if (data.progress) {
        update(data.progress);
        if (data.progress === 100) window.clearTimeout(timer);
      } else jobs.get(data.id)?.(data.samples);
    };
  } catch {
    failed();
  }
}

let sheet: Promise<AudioBuffer> | undefined;
export function warmWeather(ctx: AudioContext) {
  return (sheet ??= fetch(weather, { signal: AbortSignal.timeout(25000) })
    .then((r) => {
      if (!r.ok) throw Error("weather clips");
      return r.arrayBuffer();
    })
    .then((bytes) => ctx.decodeAudioData(bytes))
    .catch((e) => {
      sheet = undefined;
      throw e;
    }));
}
export async function islandVoice(line: string, slow: boolean, ctx: AudioContext, signal: AbortSignal) {
  if (!slow && Object.hasOwn(weatherLines, line)) {
    try {
      const sound = await warmWeather(ctx);
      const [start, length] = weatherLines[line];
      const ratio = sound.sampleRate / 24000;
      const buffer = ctx.createBuffer(1, Math.round(length * ratio), sound.sampleRate);
      sound.copyFromChannel(buffer.getChannelData(0), 0, Math.round(start * ratio));
      return buffer;
    } catch {
      /* Use the model if a clip is unavailable. */
    }
  }
  signal.throwIfAborted();
  if (progress !== -1) prepareVoice();
  if (!worker) throw Error("voice unavailable");
  const active = worker;
  const id = ++serial;
  const samples = await new Promise<Float32Array<ArrayBuffer>>((resolve, reject) => {
    const cancel = () => {
      active.postMessage({ id, cancel: true });
      done();
    };
    const timeout = window.setTimeout(cancel, 30000);
    function done(value?: Float32Array<ArrayBuffer>) {
      jobs.delete(id);
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      if (value) resolve(value);
      else reject(Error("voice interrupted"));
    }
    signal.addEventListener("abort", cancel, { once: true });
    jobs.set(id, done);
    active.postMessage({ id, line, slow });
  });
  const buffer = ctx.createBuffer(1, samples.length, 24000);
  buffer.copyToChannel(samples, 0);
  return buffer;
}
