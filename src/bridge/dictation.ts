import { useSyncExternalStore } from "react";
import { lite } from "../edition";

export type Provider = Readonly<{ id: string; name: string }>;
export const whisper: Provider = { id: "whisper", name: "Cloudflare Whisper" };
export const browser: Provider = { id: "browser", name: "浏览器听写" };
const root = "/api/asr/v1";
const valid = /^[a-z][a-z0-9-]{0,31}$/;
const slotPattern = /^[a-f0-9-]{36}$/;
const options = { mode: "same-origin", redirect: "error", credentials: "omit", cache: "no-store" } as const;

// Consent lasts only for this page. A reservation can never change its destination.
let current: Provider | undefined;
const listeners = new Set<() => void>();
function subscribe(update: () => void) {
  listeners.add(update);
  return () => listeners.delete(update);
}
export function useDictation() {
  return useSyncExternalStore(subscribe, () => current);
}
export function choose(provider?: Provider) {
  current = provider;
  listeners.forEach((update) => update());
}

export async function discover(signal: AbortSignal): Promise<Provider[]> {
  if (lite && import.meta.env.VITE_ASR_SERVICE !== "v1") return [];
  try {
    const response = await fetch(root, {
      ...options, signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
    });
    if (!response.ok) return [];
    const { providers } = await response.json();
    if (!Array.isArray(providers) || providers.length > 12) return [];
    const seen = new Set(["whisper", "browser", "default"]);
    return providers.map(({ id, name }) => {
      if (typeof id !== "string" || !valid.test(id) || seen.has(id) ||
          typeof name !== "string" || !name.trim() || name.length > 40 ||
          /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name)) throw Error("Invalid ASR service");
      seen.add(id);
      return { id, name: name.trim() };
    });
  } catch {
    return [];
  }
}

export type Ticket = Readonly<{ provider: Provider; slot: string }>;
let retryWhisperAt = 0;
function request(provider: Provider, slot: string, signal: AbortSignal, pcm?: Uint8Array<ArrayBuffer>) {
  if (current !== provider || !valid.test(provider.id) || provider.id === "browser")
    throw Error("Dictation choice changed");
  return fetch(provider === whisper ? "/api/asr" : root + "/" + provider.id, {
    ...options,
    method: "POST",
    headers: {
      "X-Island-Dictation": slot,
      ...(!lite && { "X-Genesis": "world-v1" }),
      ...(pcm && { "Content-Type": "application/octet-stream" }),
    },
    body: pcm,
    signal: AbortSignal.any([signal, AbortSignal.timeout(pcm ? 15000 : 2500)]),
  });
}

export async function reserveSpeech(provider: Provider, signal: AbortSignal): Promise<Ticket | undefined> {
  if ((provider === whisper && Date.now() < retryWhisperAt) ||
      !navigator.mediaDevices?.getUserMedia || !window.AudioContext) return;
  try {
    const result = await request(provider, "check", signal);
    const slot = result.headers.get("X-Speech-Slot");
    if (result.status === 204 && slot && slotPattern.test(slot)) return { provider, slot };
  } catch {
    signal.throwIfAborted();
  }
  if (provider === whisper) retryWhisperAt = Date.now() + 60000;
}

export async function transcribe({ provider, slot }: Ticket, pcm: Uint8Array<ArrayBuffer>, signal: AbortSignal) {
  try {
    const result = await request(provider, slot, signal, pcm);
    if (result.status === 422) return "";
    if (!result.ok) throw Error("Cloud dictation unavailable");
    const { text } = await result.json();
    if (typeof text !== "string" || !text.trim() || text.length > 1500) throw Error("No transcription");
    return text.trim();
  } catch (error) {
    if (!signal.aborted && provider === whisper) retryWhisperAt = Date.now() + 60000;
    throw error;
  }
}
