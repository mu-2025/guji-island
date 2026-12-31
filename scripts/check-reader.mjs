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
  globalThis.SpeechSynthesisUtterance = class {};
  globalThis.window = Object.assign(new EventTarget(), {
    speechSynthesis: synth, SpeechSynthesisUtterance, setTimeout, clearTimeout,
    confirm: () => { prompts++; return false; },
  });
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
    assert.equal(spoken.length, 4);
  } finally {
    globalThis.fetch = originalFetch;
    silence();
  }
  console.log("Reader voice selection, cancellation and consent passed.");
} finally {
  await server.close();
}
