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
assert.equal(usage.used, 20);
assert.deepEqual(Object.keys(usage).sort(), ["day", "used"]);
const stream = await speak("A new island.", { "X-Island-Reader": "v2" });
assert.equal(stream.headers.get("content-type"), "audio/pcm;rate=24000");
assert.equal((await speak("hello", { "X-Island-Reader": "unknown" })).status, 403);
usage.used = 3499;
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
console.log("Speech Worker: same origin, limits, daily reset, audio and failure behavior passed.");
