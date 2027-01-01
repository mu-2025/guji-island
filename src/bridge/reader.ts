import { duck, volume, subscribeSound } from "../audio/mix";
import { speakable } from "../audio/spoken";
import {
  islandVoice,
  warmPrompts,
  hasClip,
  requestVoice,
  subscribeVoice,
} from "../audio/voice";
import { lite } from "../edition";
import { useSyncExternalStore } from "react";
import { getVoice } from "../engine/storage";
import { writeSetting } from "../engine/settings";
export type Tone = "light" | "warm" | "calm";
const channel = new Set<() => void>();
let status = {
  phase: "idle" as "idle" | "loading" | "playing",
  text: "",
  slow: false,
  tone: "light" as Tone,
  focus: "",
};
let controller: AbortController | undefined;
let audio: AudioContext | undefined;
let readerGain: GainNode | undefined;
let readingPaused = false;
let pauseSpeech: ((paused: boolean) => void) | undefined;

// Only hold the current reading. A new listen request while paused is intentional.
export function pauseReading(paused: boolean) {
  if (!controller || paused === readingPaused) return;
  readingPaused = paused;
  if (pauseSpeech) pauseSpeech(paused);
  else if (audio) void (paused ? audio.suspend() : audio.resume()).catch(() => {});
}

subscribeSound(() => {
  if (!volume("voice")) {
    stopDraft();
    silence();
  } else if (readerGain) readerGain.gain.value = volume("voice");
});
function context() {
  if (!audio || audio.state === "closed") {
    audio = new AudioContext();
    readerGain = audio.createGain();
    readerGain.gain.value = volume("voice");
    readerGain.connect(audio.destination);
  }
  return audio;
}
export function preparePrompts() {
  return warmPrompts(context());
}
const history = new Map<string, AudioBuffer>();
function publish(patch: Partial<typeof status>) {
  status = { ...status, ...patch };
  duck(status.phase !== "idle");
  channel.forEach((fn) => fn());
}
export function useReader() {
  return useSyncExternalStore(
    (cb) => {
      channel.add(cb);
      return () => {
        channel.delete(cb);
      };
    },
    () => status,
  );
}
export function silence() {
  controller?.abort();
  controller = undefined;
  if (window.speechSynthesis?.speaking || window.speechSynthesis?.pending)
    window.speechSynthesis.cancel();
  if (pauseSpeech && window.speechSynthesis.paused) window.speechSynthesis.resume();
  pauseSpeech = undefined;
  readingPaused = false;
  publish({ phase: "idle", text: "", slow: false, focus: "" });
}
export function restoreTone(v?: Tone) {
  if (v !== "light" && v !== "warm" && v !== "calm") return;
  publish({ tone: v });
}
export async function pickVoice(v: Tone) {
  silence();
  restoreTone(v);
  await writeSetting("tone", v);
}
function lines(input: string) {
  // Start the first complete clause quickly, then prepare later sections while playing it.
  const chunks: string[] = [];
  for (const line of input.split(/(?<=[!?。])\s+|(?<=\.)\s+(?=[A-Z])/)) {
    let str = line.trim();
    if (lite && str.length > 85) {
      const pause = str.slice(26, 84).search(/[,;:]\s/);
      if (pause >= 0) {
        chunks.push(str.slice(0, 27 + pause));
        str = str.slice(27 + pause).trim();
      }
    }
    while (str.length > 225) {
      const split = str.lastIndexOf(" ", 222);
      const i = split < 80 ? 220 : split;
      chunks.push(str.slice(0, i));
      str = str.slice(i).trim();
    }
    if (str) chunks.push(str);
  }
  return chunks;
}
// Only bundled clips may be prepared before a click.
subscribeVoice(() => {
  stopDraft();
  silence();
  history.clear();
});
// A click takes ownership of a matching job, even if the caption then changes.
type Stream = { parts: AudioBuffer[]; emit?: (part: AudioBuffer) => void };
let draft: {
  id: string;
  controller: AbortController;
  promise: Promise<AudioBuffer>;
  stream: Stream;
} | undefined;
function stopDraft() {
  draft?.controller.abort();
  draft = undefined;
}
function cacheKey(line: string, slow: boolean) {
  return JSON.stringify([line, status.tone, slow]);
}
function remember(id: string, buffer: AudioBuffer) {
  if (history.size >= 14) history.delete(history.keys().next().value!);
  history.set(id, buffer);
  return buffer;
}
export function prepareCaption(text: string) {
  if (!lite || !volume("voice") || !window.AudioContext) return;
  const line = lines(text)[0];
  if (!line || !hasClip(line)) return;
  const id = cacheKey(line, false);
  if (history.has(id)) return;
  if (draft?.id === id) return draft.promise;
  stopDraft();
  const ac = new AbortController();
  const stream: Stream = { parts: [] };
  const promise = islandVoice(line, false, context(), ac.signal, (part) => {
    if (stream.emit) stream.emit(part);
    else stream.parts.push(part);
  })
    .then((buffer) => {
      ac.signal.throwIfAborted();
      return remember(id, buffer);
    })
    .finally(() => {
      if (draft?.controller === ac) draft = undefined;
    });
  draft = { id, controller: ac, promise, stream };
  return promise;
}
export function cueCaption(text: string) {
  if (!lite) return;
  // Skip work for immediately superseded captions.
  const timer = window.setTimeout(() => {
    if (document.hidden || (status.text === text && !status.slow)) return;
    void prepareCaption(text)?.catch(() => {});
  }, 0);
  return () => {
    window.clearTimeout(timer);
    if (draft?.id === cacheKey(lines(text)[0], false)) stopDraft();
  };
}
async function synth(
  line: string,
  slow: boolean,
  ctx: AudioContext,
  signal: AbortSignal,
  emit: (part: AudioBuffer) => void,
) {
  const id = cacheKey(line, slow);
  const cached = history.get(id);
  if (cached) return cached;
  if (draft?.id === id) {
    const job = draft;
    draft = undefined;
    const cancel = () => job.controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      job.stream.emit = emit;
      for (const part of job.stream.parts) emit(part);
      job.stream.parts.length = 0;
      return await job.promise;
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }
  const buffer = lite
    ? await islandVoice(line, slow, ctx, signal, emit)
    : await localVoice(line, status.tone, slow, ctx, signal);
  signal.throwIfAborted();
  return remember(id, buffer);
}
async function localVoice(
  line: string,
  tone: Tone,
  slow: boolean,
  ctx: AudioContext,
  signal: AbortSignal,
) {
  const res = await fetch("/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Genesis": "world-v1" },
    body: JSON.stringify({ voice: tone, text: speakable(line), slow }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(22000)]),
  });
  if (!res.ok) throw Error("speech service unavailable");
  const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
  if (!buffer.duration || !buffer.getChannelData(0).some((v) => Math.abs(v) > 0.0005))
    throw Error("empty speech");
  return buffer;
}
function play(ctx: AudioContext, buffer: AudioBuffer, signal: AbortSignal, when = 0) {
  signal.throwIfAborted();
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.connect(readerGain!);
  // Start synchronously so a scheduling error reaches the reader immediately,
  // even when only the final packet's completion is awaited.
  try {
    node.start(when);
  } catch (err) {
    node.disconnect();
    throw err;
  }
  if (status.phase !== "playing") publish({ phase: "playing" });
  return new Promise<void>((resolve) => {
    const end = () => {
      signal.removeEventListener("abort", cancel);
      node.disconnect();
      node.onended = null;
      resolve();
    };
    const cancel = () => {
      node.stop();
      end();
    };
    signal.addEventListener("abort", cancel, { once: true });
    node.onended = end;
  });
}
export async function playOriginal(id: string, problem: (s: string) => void) {
  const stop = status.focus === id && status.phase !== "idle";
  silence();
  if (stop) return;
  if (!volume("voice")) return problem("请在声音管理中打开朗读。");
  const ac = (controller = new AbortController());
  try {
    audio = context();
    await audio.resume();
    publish({ phase: "loading", focus: id, text: "", slow: false });
    const blob = await getVoice(id);
    if (!blob) throw Error("missing");
    const buffer = await audio.decodeAudioData(await blob.arrayBuffer());
    ac.signal.throwIfAborted();
    publish({ phase: "playing" });
    await play(audio, buffer, ac.signal);
  } catch {
    if (!ac.signal.aborted) problem("原声没有播放成功。");
  } finally {
    if (controller === ac) silence();
  }
}
let remoteVoiceAllowed = false;
// macOS can put novelty voices such as Albert first, even for ordinary English.
const effects =
  /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Fred|Good News|Hysterical|Jester|Junior|Kathy|Organ|Princess|Ralph|Superstar|Trinoids|Whisper|Wobble|Zarvox|Grandma|Grandpa)\b/i;
const preferred: Record<Tone, RegExp> = {
  light: /\b(Samantha|Ava|Aria|Jenny|Zira)\b/i,
  warm: /\b(Karen|Moira|Serena|Sonia|Hazel)\b/i,
  calm: /\b(Daniel|Alex|David|Mark|Guy|Ryan)\b/i,
};

function englishVoices(synth: SpeechSynthesis) {
  function score(v: SpeechSynthesisVoice) {
    const quality = /\b(premium|natural|neural|siri)\b|优质|高品质/i.test(v.name)
      ? 20
      : /\benhanced\b|增强/i.test(v.name)
        ? 10
        : 0;
    const match = preferred[status.tone].test(v.name) ? 30 : 0;
    return match + quality + (v.default ? 4 : 0) + (/^en[-_]US$/i.test(v.lang) ? 2 : 0);
  }
  return synth
    .getVoices()
    .filter((v) => /^en(?:[-_]|$)/i.test(v.lang) && !effects.test(v.name))
    .sort((a, b) => score(b) - score(a));
}

function waitForVoices(synth: SpeechSynthesis, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      synth.removeEventListener("voiceschanged", done);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = window.setTimeout(done, 800);
    synth.addEventListener("voiceschanged", done);
    signal.addEventListener("abort", done);
  });
}

async function browserRead(
  text: string,
  slow: boolean,
  problem: (s: string) => void,
  focus: string,
  remaining = text,
  paused = false,
) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance)
    return problem("此浏览器不支持朗读，可以直接阅读英语文字。");
  const synth = window.speechSynthesis;
  const job = (controller = new AbortController());
  readingPaused = paused;
  try {
    let voices = englishVoices(synth);
    if (!voices.some((v) => v.localService)) {
      publish({ phase: "loading", text, slow, focus });
      await waitForVoices(synth, job.signal);
      if (job.signal.aborted) return;
      voices = englishVoices(synth);
    }
    const installed = synth.getVoices();
    if (!voices.length && installed.length) {
      silence();
      return problem(
        installed.some((v) => /^en(?:[-_]|$)/i.test(v.lang))
          ? "只检测到特效音色，请在系统设置中添加英语朗读音色。"
          : "没有检测到英语朗读音色，请在系统设置中添加英语音色。",
      );
    }
    const local = voices.find((v) => v.localService);
    if (!local && !remoteVoiceAllowed) {
      if (
        !window.confirm(
          "没有检测到本机英语音色。浏览器可能把要朗读的文字交给在线语音服务。本页允许使用这种朗读方式吗？",
        )
      )
        return silence();
      remoteVoiceAllowed = true;
    }
    const spoken = speakable(remaining);
    const utterance = new SpeechSynthesisUtterance(spoken);
    const voice = local || voices[0];
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || "en-US";
    utterance.volume = volume("voice");
    utterance.rate = slow ? 0.75 : 0.96;
    const finish = (error = false) => {
      if (controller !== job) return;
      silence();
      if (error) problem("朗读失败，请检查英语音色或浏览器语音设置。");
    };
    let timeout: number | undefined;
    let started = false;
    pauseSpeech = (hold) => {
      window.clearTimeout(timeout);
      if (hold) {
        if (started) synth.pause();
        return;
      }
      timeout = window.setTimeout(() => finish(true), Math.max(15000, spoken.length * 200));
      if (started) synth.resume();
      else {
        started = true;
        synth.speak(utterance);
      }
    };
    job.signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
    utterance.onend = () => finish();
    utterance.onerror = () => finish(true);
    publish({ phase: "playing", text, slow, focus });
    pauseSpeech(readingPaused);
  } catch {
    silence();
    problem("此设备暂时无法朗读英语。");
  }
}
export async function readAloud(text: string, slow: boolean, problem: (s: string) => void, focus = "") {
  const isActive = status.phase !== "idle" && status.text === text && status.slow === slow;
  silence();
  if (isActive || !text.trim()) return;
  if (!volume("voice")) return problem("请在声音管理中打开朗读。");
  if (lite && !window.AudioContext) return browserRead(text, slow, problem, focus);
  const chunks = lines(text);
  if (lite && !slow && chunks.some((line) => !hasClip(line))) requestVoice();
  const job = (controller = new AbortController());
  const signal = job.signal;
  let completed = 0;
  let pending: Promise<void> | undefined;
  publish({ phase: "loading", text, slow, focus });
  try {
    // Resume synchronously in the button handler, before awaiting the first HTTP response.
    const ctx = context();
    await ctx.resume();
    for (const line of chunks) {
      signal.throwIfAborted();
      // Fetch the next sentence while the previous one plays. Queue its early packets
      // until the previous sentence ends, then schedule samples on a single clock.
      let next = 0;
      let last: Promise<void> | undefined;
      const queued: AudioBuffer[] = [];
      const schedule = (part: AudioBuffer) => {
        next = Math.max(next, ctx.currentTime + 0.01);
        last = play(ctx, part, signal, next);
        next += part.duration;
      };
      const result = synth(line, slow, ctx, signal, (part) => {
        if (pending) queued.push(part);
        else schedule(part);
      });
      if (pending) {
        void result.catch(() => {});
        await pending;
        pending = undefined;
        completed++;
        signal.throwIfAborted();
        for (const part of queued) schedule(part);
      }
      const buf = await result;
      signal.throwIfAborted();
      pending = last ?? play(ctx, buf, signal);
    }
    await pending;
  } catch (error) {
    if (!signal.aborted && lite) {
      // Let the current sentence finish before switching the unread suffix to the device.
      if (pending) {
        const finished = await pending.then(
          () => true,
          () => false,
        );
        if (signal.aborted) return;
        if (finished) completed++;
      }
      const paused = readingPaused;
      silence();
      const message = error instanceof Error ? error.message : "";
      if (message !== "device")
        problem(
          message === "quota"
            ? "云端额度不足或请求过快，改用浏览器朗读。"
            : "云端或音频暂不可用，改用浏览器朗读。",
        );
      return browserRead(text, slow, problem, focus, chunks.slice(completed).join(" "), paused);
    }
    if (!signal.aborted) problem("本机朗读暂不可用，请检查咕叽岛服务后再试。");
  } finally {
    if (controller === job) silence();
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopDraft();
    if (!readingPaused) silence();
  }
});
window.addEventListener("pagehide", silence);
