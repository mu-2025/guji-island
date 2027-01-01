import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
try {
  const voice = (name, localService = true, lang = "en-US") => ({ name, localService, lang });
  const effects = [voice("Albert"), voice("Bells"), voice("Zarvox")];
  const online = voice("Jenny Natural", false);
  let voices = [];
  const spoken = [], errors = [], playback = [];
  let prompts = 0;
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => voices,
    speak: (utterance) => spoken.push(utterance),
    pause: () => playback.push("pause"),
    resume: () => playback.push("resume"),
  });
  globalThis.document = new EventTarget();
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  globalThis.window = Object.assign(new EventTarget(), {
    speechSynthesis: synth, SpeechSynthesisUtterance, setTimeout, clearTimeout,
    confirm: () => { prompts++; return false; },
  });
  const { speakable } = await server.ssrLoadModule("/src/audio/spoken.ts");
  assert.equal(speakable("I have 34 apples and 144 pears."),
    "I have thirty-four apples and one hundred forty-four pears.");
  assert.equal(speakable("0 7 15 40 99 100"), "zero seven fifteen forty ninety-nine one hundred");
  assert.equal(speakable("1,234,567 coins"), "one million two hundred thirty-four thousand five hundred sixty-seven coins");
  assert.equal(speakable("2026 -7 3.14 0.05"), "two thousand twenty-six minus seven three point one four zero point zero five");
  assert.equal(speakable("1st 2nd 3rd 4th 21st 100th 101st"),
    "first second third fourth twenty-first one hundredth one hundred first");
  assert.equal(speakable("007 and 999999999999999"),
    "zero zero seven and nine hundred ninety-nine trillion nine hundred ninety-nine billion nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine");
  assert.equal(speakable("v2.0 A1 3D 19:09 3-5 2026-01-01 1234567890123456"),
    "v2.0 A1 3D 19:09 3-5 2026-01-01 1234567890123456");
  assert.equal(speakable("It took 3.5 hours."), "It took three point five hours.");
  const { readAloud, restoreTone, silence, pauseReading } = await server.ssrLoadModule("/src/bridge/reader.ts");
  const read = (slow = false) => readAloud("The weather changed from clear to storm.", slow, (s) => errors.push(s));
  const first = read();
  pauseReading(true);
  voices = [...effects, online, voice("Samantha"), voice("Daniel", true, "en_GB"),
    voice("Karen", true, "en-AU"), voice("Samantha (Enhanced)"), voice("Ava", true, "fr-FR")];
  synth.dispatchEvent(new Event("voiceschanged"));
  await first;
  assert.equal(spoken.length, 0);
  pauseReading(false);
  assert.equal(spoken.at(-1).voice.name, "Samantha (Enhanced)");
  pauseReading(true);
  pauseReading(false);
  assert.deepEqual(playback, ["pause", "resume"]);
  assert.equal(spoken.length, 1);
  spoken.at(-1).onend();
  restoreTone("warm");
  await read(true);
  assert.equal(spoken.at(-1).voice.name, "Karen");
  assert.equal(spoken.at(-1).rate, 0.75);
  spoken.at(-1).onend();
  restoreTone("calm");
  await read();
  assert.equal(spoken.at(-1).voice.name, "Daniel");
  spoken.at(-1).onend();
  voices = [];
  const stopped = read();
  silence();
  await stopped;
  assert.equal(prompts, 0);
  assert.deepEqual(errors, []);
  voices = [online];
  const remote = read();
  synth.dispatchEvent(new Event("voiceschanged"));
  await remote;
  assert.equal(prompts, 1);
  voices = effects;
  const novelty = read();
  synth.dispatchEvent(new Event("voiceschanged"));
  await novelty;
  assert.match(errors[0], /特效/);
  assert.equal(spoken.length, 3);
  voices = [voice("Tingting", true, "zh-CN")];
  const noEnglish = read();
  synth.dispatchEvent(new Event("voiceschanged"));
  await noEnglish;
  assert.match(errors.at(-1), /没有检测到英语朗读音色/);
  assert.equal(spoken.length, 3);
  voices = [];
  const confirm = window.confirm;
  window.confirm = () => true;
  const delays = [];
  const timer = window.setTimeout;
  window.setTimeout = (fn, ms, ...args) => {
    delays.push(ms);
    return timer(fn, ms, ...args);
  };
  const sample = "There are 34 sheep, 144 birds, 250 frogs and 360 fish.";
  const expected = "There are thirty-four sheep, one hundred forty-four birds, two hundred fifty frogs and three hundred sixty fish.";
  const digits = readAloud(sample, false, (s) => errors.push(s));
  synth.dispatchEvent(new Event("voiceschanged"));
  await digits;
  window.confirm = confirm;
  window.setTimeout = timer;
  assert.equal(spoken.length, 4);
  assert.equal(spoken.at(-1).text, expected);
  assert.equal(spoken.at(-1).lang, "en-US");
  assert.equal(delays.at(-1), expected.length * 200);
  spoken.at(-1).onend();
  const { levels,volume,toggleSound,setVolume,resetVolumes } = await server.ssrLoadModule("/src/audio/mix.ts");
  assert.deepEqual(levels("clear", 0.9, false, "cove"), {cove:0.15,waves:0.03});
  assert.equal(levels("storm",2,true,"cove").waves,undefined);
  toggleSound("waves");
  assert.equal(levels("fog",0,true,"cove").waves,undefined);
  toggleSound("waves");
  assert.equal(levels("storm",2,true,"cove").wind,0.03);
  assert.equal(levels("storm",2,true,"cove").rain,0.06);
  toggleSound("wind");
  assert.equal(levels("storm",2,true,"cove").wind,undefined);
  setVolume("rain",17);
  assert.equal(levels("storm",2,true,"cove").rain,0.17);
  assert.equal(levels("snow",2,true,"cove").snow,0.05);
  toggleSound("muted");
  assert.deepEqual(levels("storm",2,true,"cove"),{});
  assert.equal(volume("voice"),0);
  toggleSound("muted");
  assert.equal(volume("rain"),0.17);
  toggleSound("voice");
  await read();
  assert.match(errors.at(-1),/声音管理/);
  resetVolumes();
  assert.equal(volume("voice"),1);
  // Keep the full-caption stop toggle when only the unread tail switches to device speech.
  voices = [voice("Samantha")];
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  globalThis.AudioContext = window.AudioContext = class {
    createGain() { return { gain: {}, connect() {} }; }
    resume() {}
    decodeAudioData() { return { sampleRate: 24000, copyFromChannel() {} }; }
    createBuffer() { return { getChannelData() {} }; }
    createBufferSource() {
      return { connect() {}, disconnect() {}, start() { queueMicrotask(() => this.onended()); } };
    }
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("clip");
  try {
    const caption = "Here comes the rain! A blue cat is dancing.";
    await readAloud(caption, false, assert.fail);
    assert.equal(spoken.at(-1).text, "A blue cat is dancing.");
    await readAloud(caption, false, assert.fail);
    assert.equal(spoken.length, 5);
    const voiceMod = await server.ssrLoadModule("/src/audio/voice.ts");
    assert.equal(voiceMod.hasClip("there are 2 new arrivals!"), true);
    const sent = [];
    globalThis.fetch = async (url, init) => {
      sent.push({ url, body: init?.body });
      return new Response(null, { status: 503 });
    };
    voiceMod.setVoiceMode("click");
    await assert.rejects(
      () => voiceMod.islandVoice("3 ".repeat(80).trim(), false, {}, new AbortController().signal),
      /device/,
    );
    assert.equal(sent.length, 0);
    await assert.rejects(() => voiceMod.islandVoice("There are 34 birds.", false, {}, new AbortController().signal));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, "/api/tts");
    assert.equal(sent[0].body, "There are thirty-four birds.");
    const full = await createServer({
      mode: "development",
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: "custom",
      optimizeDeps: { noDiscovery: true },
    });
    try {
      const calls = [];
      globalThis.fetch = async (url, init) => {
        calls.push({ url, body: init?.body });
        return new Response("clip");
      };
      globalThis.AudioContext = window.AudioContext = class {
        createGain() { return { gain: {}, connect() {} }; }
        resume() {}
        decodeAudioData() { return { duration: 1, getChannelData: () => [0.5] }; }
        createBufferSource() {
          return { connect() {}, disconnect() {}, start() { queueMicrotask(() => this.onended()); } };
        }
      };
      const fullReader = await full.ssrLoadModule("/src/bridge/reader.ts");
      await fullReader.readAloud("There are 34 birds.", false, assert.fail);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, "/speak");
      assert.equal(JSON.parse(calls[0].body).text, "There are thirty-four birds.");
      fullReader.silence();
      globalThis.OfflineAudioContext = class {
        decodeAudioData() { return { duration: 1, getChannelData: () => new Float32Array(48000).fill(0.5) }; }
      };
      const sound = await full.ssrLoadModule("/src/cinema/sound.ts");
      calls.length = 0;
      const cadence = await sound.narrate("Add 34 birds", "light", new AbortController().signal);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, "/speak");
      assert.equal(JSON.parse(calls[0].body).text, "Add thirty-four birds");
      assert.deepEqual(cadence.words, ["Add", "34", "birds"]);
    } finally {
      await full.close();
    }
  } finally {
    globalThis.fetch = originalFetch;
    silence();
  }
  console.log("Reader voice selection, cancellation and consent passed.");
} finally {
  await server.close();
}
