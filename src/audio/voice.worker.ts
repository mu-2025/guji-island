import { env, InferenceSession, Tensor } from "onnxruntime-web/wasm";
import mjs from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";
import wasm from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import { phonemize } from "phonemizer";
import { vocab } from "./vocab";

env.wasm.numThreads = 1;
env.wasm.wasmPaths = {
  mjs: new URL(mjs, self.location.href).href,
  wasm: new URL(wasm, self.location.href).href,
};

const modelSize = 92361116,
  heartSize = 522240;
let received = 0,
  reported = 0;
async function part(cache: Cache | undefined, name: string, target: Uint8Array) {
  const url = "/assets/" + name + ".bin";
  const hit = await cache?.match(url).catch(() => undefined);
  const response = hit || (await fetch(url));
  if (!response.ok || !response.body) throw Error("voice asset");
  const stream = response.body.getReader();
  let offset = 0;
  for (;;) {
    const { value, done } = await stream.read();
    if (done) break;
    target.set(value, offset);
    offset += value.length;
    received += value.length;
    const percent = Math.floor((received * 100) / (modelSize + heartSize));
    if (percent > reported) {
      reported = percent;
      self.postMessage({ download: percent });
    }
  }
  if (offset !== target.length) throw Error("truncated voice asset");
  if (!hit) await cache?.put(url, new Response(target.slice())).catch(() => {});
}

async function load() {
  let cache: Cache | undefined;
  try {
    cache = await self.caches.open("guji-heart-v1");
  } catch {
    /* Private browsing. */
  }
  const data = new Uint8Array(modelSize),
    voice = new Float32Array(heartSize / 4);
  // Two streams overlap network latency without buffering all five responses.
  const parts = Array.from(
    { length: 5 },
    (_, i) => () =>
      part(cache, "voice" + i + "-fbae9257", data.subarray(i * 20000000, (i + 1) * 20000000)),
  );
  parts.push(() => part(cache, "voice0-d583ccff", new Uint8Array(voice.buffer)));
  async function consume() {
    while (parts.length) await parts.shift()!();
  }
  await Promise.all([consume(), consume()]);
  const session = await InferenceSession.create(data, {
    executionProviders: ["wasm"],
    enableCpuMemArena: false,
  });
  self.postMessage({ progress: 100 });
  return { session, voice };
}

const ready = load();
ready.catch(() => self.postMessage({ failed: true }));
async function speak(line: string, slow: boolean) {
  const { session, voice } = await ready;
  let phones = "";
  for (const piece of line.replace(/\bGuji\b/gi, "Goo-gee").split(/([,;:!?…]|(?<!\d)\.|\.(?!\d))/)) {
    if (!piece.trim()) continue;
    if (/^[,;:!?….]$/.test(piece)) phones += piece;
    else phones += " " + (await phonemize(piece.trim(), "en-us")).join(" ");
  }
  phones = phones
    .trim()
    .replace(/tʃ/g, "ʧ")
    .replace(/dʒ/g, "ʤ")
    .replace(/oʊ/g, "O")
    .replace(/eɪ/g, "A")
    .replace(/aɪ/g, "I")
    .replace(/aʊ/g, "W")
    .replace(/ɔɪ/g, "Y");
  const ids = Array.from(phones, (c) => vocab[c]).filter((n) => n > 0);
  if (!ids.length || ids.length > 510) throw Error("voice length");
  const result = await session.run({
    input_ids: new Tensor("int64", BigInt64Array.from([0, ...ids, 0], BigInt), [1, ids.length + 2]),
    style: new Tensor("float32", voice.slice((ids.length - 1) * 256, ids.length * 256), [1, 256]),
    speed: new Tensor("float32", Float32Array.of(slow ? 0.71 : 0.96), [1]),
  });
  const samples = result[session.outputNames[0]].data as Float32Array;
  if (!samples.some((n) => Math.abs(n) > 0.005)) throw Error("empty speech");
  return samples.slice();
}

const pending = new Set<number>();
let queue = Promise.resolve();
self.onmessage = ({ data: { id, line, slow, cancel } }) => {
  if (cancel) {
    pending.delete(id);
    return;
  }
  pending.add(id);
  queue = queue.then(async () => {
    try {
      if (!pending.has(id)) return;
      await ready;
      if (!pending.has(id)) return;
      const samples = await speak(line, slow);
      self.postMessage({ id, samples }, { transfer: [samples.buffer] });
    } catch {
      self.postMessage({ id });
    } finally {
      pending.delete(id);
    }
  });
};
