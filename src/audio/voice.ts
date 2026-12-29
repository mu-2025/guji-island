import { useSyncExternalStore } from "react";
import { profileId } from "../engine/settings";
import prompts from "./prompts.mp3";
import { promptLines } from "./prompts";

type Mode = "ask" | "device" | "click" | "auto";
const key = "guji-cloud-voice-v1-" + profileId;
let mode: Mode = "ask";
try {
  const saved = localStorage.getItem(key);
  if (saved === "device" || saved === "click" || saved === "auto") mode = saved;
} catch {
  /* Use session settings. */
}
const listeners = new Set<() => void>();
export function subscribeVoice(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function useVoiceMode() {
  return useSyncExternalStore(subscribeVoice, () => mode);
}
export function setVoiceMode(next: Mode) {
  mode = next;
  try {
    localStorage.setItem(key, next);
  } catch {
    /* Session only. */
  }
  listeners.forEach((fn) => fn());
}
export function requestVoice() {
  if (mode !== "ask") return;
  setVoiceMode(
    window.confirm(
      "开启云端朗读和字幕预合成？咕叽岛会把要朗读的动态英文发送到 Cloudflare Workers AI。字幕出现时会自动发送首句，即使不点击也会发送。不发送录音。取消将使用浏览器朗读。可在声音管理中更改。",
    )
      ? "auto"
      : "device",
  );
}
export function hasClip(line: string) {
  return Object.hasOwn(promptLines, line.toLowerCase());
}
export function mayPrepare(line: string) {
  return hasClip(line) || mode === "auto";
}

let sheet: Promise<AudioBuffer> | undefined;
export function warmPrompts(ctx: AudioContext) {
  return (sheet ??= fetch(prompts, { signal: AbortSignal.timeout(20000) })
    .then((r) => {
      if (!r.ok) throw Error("prompt clips");
      return r.arrayBuffer();
    })
    .then((bytes) => ctx.decodeAudioData(bytes))
    .catch((e) => {
      sheet = undefined;
      throw e;
    }));
}

export async function islandVoice(
  line: string,
  slow: boolean,
  ctx: AudioContext,
  signal: AbortSignal,
  emit?: (part: AudioBuffer) => void,
) {
  signal.throwIfAborted();
  if (!slow && hasClip(line)) {
    const sound = await warmPrompts(ctx);
    const [start, length] = promptLines[line.toLowerCase()];
    const ratio = sound.sampleRate / 24000;
    const buffer = ctx.createBuffer(1, Math.round(length * ratio), sound.sampleRate);
    sound.copyFromChannel(buffer.getChannelData(0), 0, Math.round(start * ratio));
    return buffer;
  }
  if (slow || mode === "device" || mode === "ask") throw Error("device");
  const timeout = new AbortController();
  let timer: number | undefined;
  const reset = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => timeout.abort(), 6000);
  };
  try {
    reset();
    const response = await fetch("/api/tts", {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      headers: { "Content-Type": "text/plain;charset=UTF-8", "X-Island-Reader": "v2" },
      body: line,
      signal: AbortSignal.any([signal, timeout.signal]),
    });
    if (!response.ok || !response.body || response.headers.get("Content-Type") !== "audio/pcm;rate=24000")
      throw Error(response.status === 429 ? "quota" : "cloud");
    return await readPCM(response.body, ctx, signal, emit, reset);
  } finally {
    window.clearTimeout(timer);
    timeout.abort();
  }
}

// Mono signed little-endian PCM. Network packets can end in the middle of a sample.
async function readPCM(
  body: ReadableStream<Uint8Array>,
  ctx: AudioContext,
  signal: AbortSignal,
  emit: ((part: AudioBuffer) => void) | undefined,
  reset: () => void,
) {
  const rate = 24000;
  const reader = body.getReader();
  const parts: AudioBuffer[] = [];
  let samples = 0;
  let tail = new Uint8Array(0);
  let audible = false;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      const bytes = new Uint8Array(tail.length + (value?.length ?? 0));
      bytes.set(tail);
      if (value) bytes.set(value, tail.length);
      if (done && bytes.length % 2) throw Error("incomplete sample");
      // Buffer at least 160 ms to absorb network jitter.
      const count = Math.floor(bytes.length / 2);
      if (count && (done || count >= rate * 0.16)) {
        // Never interpret a wrapped audio file as raw samples.
        if (!samples && /^(RIFF|OggS|ID3|fLaC)/.test(String.fromCharCode(...bytes.subarray(0, 4))))
          throw Error("unexpected audio format");
        reset();
        samples += count;
        if (samples > rate * 45) throw Error("oversize speech");
        const view = new DataView(bytes.buffer);
        const part = ctx.createBuffer(1, count, rate);
        const data = part.getChannelData(0);
        for (let i = 0; i < count; i++) data[i] = view.getInt16(i * 2, true) / 32768;
        audible ||= data.some((n) => Math.abs(n) > 0.001);
        parts.push(part);
        emit?.(part);
        tail = bytes.slice(count * 2);
      } else tail = bytes;
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
  if (!audible) throw Error("empty audio");
  if (parts.length === 1) return parts[0];
  const clip = ctx.createBuffer(1, samples, rate);
  let offset = 0;
  for (const part of parts) {
    clip.copyToChannel(part.getChannelData(0), 0, offset);
    offset += part.length;
  }
  return clip;
}
