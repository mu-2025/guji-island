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
      "使用云端朗读？点击播放时，咕叽岛会把要朗读的动态英文发送到 Cloudflare Workers AI，不发送录音。取消将使用浏览器朗读。可在声音管理中更改。",
    )
      ? "click"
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

export async function islandVoice(line: string, slow: boolean, ctx: AudioContext, signal: AbortSignal) {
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
  const response = await fetch("/api/tts", {
    method: "POST",
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    headers: { "Content-Type": "text/plain;charset=UTF-8", "X-Island-Reader": "v1" },
    body: line,
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  });
  if (!response.ok || !response.headers.get("Content-Type")?.startsWith("audio/mpeg"))
    throw Error(response.status === 429 ? "quota" : "cloud");
  const audio = await ctx.decodeAudioData(await response.arrayBuffer());
  if (!audio.duration || !audio.getChannelData(0).some((n) => Math.abs(n) > 0.001))
    throw Error("empty audio");
  return audio;
}
