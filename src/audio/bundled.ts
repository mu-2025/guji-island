import { useSyncExternalStore } from "react";

// A failed file must not be requested on every mixer update or new caption.
const failed = new Set<string>();
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function useAudioFailure() {
  return useSyncExternalStore(subscribe, () => failed.size > 0);
}
export function clearAudioFailures() {
  if (!failed.size) return;
  failed.clear();
  listeners.forEach((fn) => fn());
}

async function download(url: string, timeout: number) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw Error("audio " + response.status);
    return await response.arrayBuffer();
  } finally {
    window.clearTimeout(timer);
  }
}

export async function loadBundledAudio(
  ctx: AudioContext,
  url: string,
  timeout: number,
  wanted: () => boolean,
) {
  if (failed.has(url)) throw Error("audio unavailable");
  const load = async () => ctx.decodeAudioData(await download(url, timeout));
  try {
    return await load();
  } catch (error) {
    if (!wanted()) throw error;
    await new Promise((resolve) => window.setTimeout(resolve, 1200));
    if (!wanted()) throw error;
    try {
      return await load();
    } catch (retryError) {
      if (wanted()) {
        failed.add(url);
        listeners.forEach((fn) => fn());
      }
      throw retryError;
    }
  }
}
