import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
try {
  const voice = (name, localService = true, lang = "en-US") => ({ name, localService, lang });
  const effects = [voice("Albert"), voice("Bells"), voice("Zarvox")];
  const online = voice("Jenny Natural", false);
  let voices = [];
  const spoken = [], errors = [];
  let prompts = 0;
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => voices,
    speak: (utterance) => spoken.push(utterance),
  });
  globalThis.document = new EventTarget();
  globalThis.SpeechSynthesisUtterance = class {};
  globalThis.window = Object.assign(new EventTarget(), {
    speechSynthesis: synth, SpeechSynthesisUtterance, setTimeout, clearTimeout,
    confirm: () => { prompts++; return false; },
  });
  const { readAloud, restoreTone, silence } = await server.ssrLoadModule("/src/bridge/reader.ts");
  const read = (slow = false) => readAloud("The weather changed from clear to storm.", slow, (s) => errors.push(s));
  const first = read();
  voices = [...effects, online, voice("Samantha"), voice("Daniel", true, "en_GB"),
    voice("Karen", true, "en-AU"), voice("Samantha (Enhanced)"), voice("Ava", true, "fr-FR")];
  synth.dispatchEvent(new Event("voiceschanged"));
  await first;
  assert.equal(spoken.at(-1).voice.name, "Samantha (Enhanced)");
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
  console.log("Reader voice selection, cancellation and consent passed.");
} finally {
  await server.close();
}
