// No credentials or real model. Exercise the same handler used by the Worker.
import assert from "node:assert/strict";
import worker, { SpeechQuota } from "../deploy/speech.mjs";

let usage,
  calls = 0;
const storage = {
  transaction: (fn) => fn(storage),
  get: async () => usage,
  put: async (key, value) => {
    assert.equal(key, "usage");
    usage = value;
  },
};
const quota = new SpeechQuota({ storage });
const env = {
  SPEECH_PLAN: "workers-free",
  DICTATION_RATE: { limit: async () => ({ success: true }) },
  SPEECH_QUOTA: {
    idFromName: (name) => name,
    get: () => ({ fetch: (url) => quota.fetch(new Request(url)) }),
  },
  SPEECH_RATE: { limit: async () => ({ success: true }) },
  AI: {
    run: async (model, body) => {
      assert.equal(model, "@cf/deepgram/aura-2-en");
      if (body.encoding === "linear16") {
        assert.equal(body.container, "none");
        assert.equal(body.sample_rate, 24000);
      } else assert.equal(body.encoding, "mp3");
      calls++;
      return new Response("audio").body;
    },
  },
};
function speak(body, headers = {}, method = "POST") {
  return worker.fetch(
    new Request("https://island.test/api/tts", {
      method,
      body,
      headers: {
        Origin: "https://island.test",
        "X-Island-Reader": "v1",
        "Content-Length": String(body?.length ?? 0),
        ...headers,
      },
    }),
    env,
  );
}
assert.equal((await speak(undefined, {}, "GET")).status, 405);
assert.equal((await speak("hello", { Origin: "https://other.test" })).status, 403);
assert.equal((await speak("hello", { "Content-Type": "application/json" })).status, 415);
assert.equal((await speak("x".repeat(226))).status, 400);
assert.equal((await speak("x".repeat(901))).status, 413);
assert.equal((await speak("<speak>hello</speak>")).status, 400);
assert.equal(calls, 0);
const result = await speak("A new island.");
assert.equal(await result.text(), "audio");
assert.equal(result.headers.get("content-type"), "audio/mpeg");
assert.match(result.headers.get("cache-control"), /no-store/);
assert.equal(usage.tts, 55);
assert.deepEqual(Object.keys(usage).sort(), ["asr", "day", "slots", "tts"]);
const stream = await speak("A new island.", { "X-Island-Reader": "v2" });
assert.equal(stream.headers.get("content-type"), "audio/pcm;rate=24000");
assert.equal((await speak("hello", { "X-Island-Reader": "unknown" })).status, 403);
usage.tts = 3980;
assert.equal((await speak("hello")).status, 429);
assert.equal(calls, 2);
usage.day = "2020-01-01";
assert.equal((await speak("hello")).status, 200);
env.AI.run = async () => {
  throw Error("private provider details");
};
const failed = await speak("hello");
assert.equal(failed.status, 503);
assert.equal(await failed.text(), "");
env.SPEECH_RATE.limit = async () => ({ success: false });
assert.equal((await speak("hello")).status, 429);

function listen(slot = "check", body, headers = {}) {
  return worker.fetch(
    new Request("https://island.test/api/asr", {
      method: "POST",
      body,
      headers: {
        Origin: "https://island.test",
        "X-Island-Dictation": slot,
        "Content-Type": "application/octet-stream",
        "Content-Length": String(body?.byteLength ?? 0),
        ...headers,
      },
    }),
    env,
  );
}
env.SPEECH_RATE.limit = async () => ({ success: true });
let transcriptions = 0;
env.AI.run = async (model, input) => {
  transcriptions++;
  assert.equal(model, "@cf/openai/whisper-large-v3-turbo");
  assert.equal(input.language, "en");
  assert.equal(input.vad_filter, true);
  const wav = Buffer.from(input.audio, "base64");
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(40), wav.length - 44);
  assert.equal(wav[44], 19);
  return { text: "  Make it rain. ", segments: ["discard"] };
};
const pcm = new Uint8Array(5 * 32000).fill(19);
const day = new Date().toISOString().slice(0, 10);
for (const plan of [undefined, "disabled", "paid"]) {
  env.SPEECH_PLAN = plan;
  assert.equal((await listen()).status, 503);
  assert.equal((await speak("hello")).status, 503);
}
env.SPEECH_PLAN = "workers-free";
assert.equal((await listen("check", undefined, { Origin: "https://other.test" })).status, 403);
usage = { day, used: 3500 };
assert.equal((await listen()).status, 429); // legacy TTS budget is already spent
usage = { day, used: 1000 };
const ticket = async () => {
  const response = await listen();
  assert.equal(response.status, 204);
  return response.headers.get("X-Speech-Slot");
};
const slot = await ticket();
assert.equal(usage.tts, 2728);
assert.equal((await listen(slot, pcm, { "Content-Type": "audio/webm" })).status, 415);
assert.equal((await listen(slot, pcm, { "Content-Length": "8000" })).status, 400);
for (const length of [0, 6401, 960002])
  assert.equal((await listen(slot, new Uint8Array(length))).status, 413);
assert.equal(transcriptions, 0);
const resultASR = await listen(slot, pcm);
assert.equal(resultASR.status, 200);
assert.match(resultASR.headers.get("Cache-Control"), /no-store/);
assert.deepEqual(await resultASR.json(), { text: "Make it rain." });
assert.equal(usage.asr, 4);
assert.deepEqual(usage.slots, {});
assert.equal((await listen(slot, pcm)).status, 429);
assert.equal(transcriptions, 1);
const beforeMidnight = await ticket();
usage.day = "2020-01-01";
const afterMidnight = await ticket();
assert.equal(usage.asr, 0);
assert.equal(usage.tts, 0);
assert.deepEqual(Object.keys(usage.slots).sort(), [beforeMidnight, afterMidnight].sort());
assert.equal((await listen(beforeMidnight, pcm)).status, 200);
assert.equal((await listen(afterMidnight, pcm)).status, 200);
assert.equal(usage.asr, 8);
usage.asr = 5476;
const last = await ticket();
assert.equal((await listen()).status, 429);
usage.slots[last] = Date.now() - 1;
assert.equal((await listen(last, pcm)).status, 429);
const reserved = await ticket();
assert.equal((await listen(reserved, new Uint8Array(960000).fill(19))).status, 200);
assert.equal(usage.asr, 5500);
assert.equal((await listen()).status, 429);
usage.day = "2020-01-01";
env.AI.run = async () => ({ text: "" });
assert.equal((await listen(await ticket(), pcm)).status, 422);
assert.equal(usage.asr, 4);
env.AI.run = async () => { throw Error("3036: daily free allocation"); };
assert.equal((await listen(await ticket(), pcm)).status, 503);
assert.equal(usage.exhausted, true);
assert.equal((await speak("Hello")).status, 429);
assert.equal((await listen()).status, 429);
usage.day = "2020-01-01";
assert.equal((await listen()).status, 204);
env.DICTATION_RATE.limit = async () => ({ success: false });
assert.equal((await listen()).status, 429);
console.log("Speech Worker: Free gate, TTS, Whisper, reservations, limits and rollover passed.");
