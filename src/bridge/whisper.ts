// Consent is per page. Neither audio nor the short-lived reservation is persisted.
export const dictation = { choice: undefined as "whisper" | "browser" | undefined };
let retryAt = 0;

function request(slot: string, signal: AbortSignal, pcm?: Uint8Array<ArrayBuffer>) {
  return fetch("/api/asr", {
    method: "POST",
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    headers: {
      "X-Island-Dictation": slot,
      ...(pcm && { "Content-Type": "application/octet-stream" }),
    },
    body: pcm,
    signal: AbortSignal.any([signal, AbortSignal.timeout(pcm ? 15000 : 2500)]),
  });
}

export async function reserveSpeech(signal: AbortSignal) {
  if (Date.now() < retryAt || !navigator.mediaDevices?.getUserMedia || !window.AudioContext)
    return;
  try {
    const result = await request("check", signal);
    const slot = result.headers.get("X-Speech-Slot");
    if (result.status === 204 && slot && /^[a-f0-9-]{36}$/.test(slot)) return slot;
  } catch {
    signal.throwIfAborted();
  }
  retryAt = Date.now() + 60000;
}

export async function transcribe(slot: string, pcm: Uint8Array<ArrayBuffer>, signal: AbortSignal) {
  try {
    const result = await request(slot, signal, pcm);
    if (result.status === 422) return "";
    if (!result.ok) throw Error("Cloud dictation unavailable");
    const { text } = await result.json();
    if (typeof text !== "string" || !text.trim()) throw Error("No transcription");
    return text.trim();
  } catch (error) {
    if (!signal.aborted) retryAt = Date.now() + 60000;
    throw error;
  }
}
