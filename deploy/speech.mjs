// The site budgets are estimates. Only Workers Free provides the account-wide
// hard stop. Never enable either model without the deployment's Free attestation.
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const stop = (status) => new Response(null, { status, headers });
const bytesPerSecond = 16000 * 2;
const maxBytes = 30 * bytesPerSecond;
// Round up from 46.63 neurons/minute and 2727.27 neurons/1000 input characters.
const listenCost = (bytes) => Math.ceil((Math.ceil(bytes / bytesPerSecond) * 47) / 60);
const readCost = (bytes) => Math.ceil(bytes * 2.728);
const slotCost = listenCost(maxBytes);

// One object across all locations. Hold the longest possible clip before opening
// the microphone. Unused slots expire, charged calls are never refunded.
export class SpeechQuota {
  constructor(state) {
    this.storage = state.storage;
  }
  async fetch(request) {
    const [, action, amount, id] = new URL(request.url).pathname.split("/");
    const bytes = Number(amount);
    const slot = crypto.randomUUID();
    const accepted = await this.storage.transaction(async (tx) => {
      const last = await tx.get("usage");
      const now = Date.now();
      const day = new Date(now).toISOString().slice(0, 10);
      const usage = last?.day === day ? last : {};
      if (usage.exhausted) return false;
      if (action === "exhausted") {
        await tx.put("usage", { day, exhausted: true });
        return true;
      }
      // Include reservations made by the previous TTS-only Worker today.
      let tts = usage.tts ?? readCost(usage.used ?? 0);
      let asr = usage.asr ?? 0;
      // A clip may span midnight. Carry active holds into the new budget,
      // charging only the day on which the actual inference is requested.
      const slots = Object.fromEntries(
        Object.entries(last?.slots ?? {}).filter(([, expiry]) => expiry > now),
      );
      if (action === "check") {
        slots[slot] = now + 90000;
      } else if (action === "asr") {
        if (!Object.hasOwn(slots, id) || !Number.isInteger(bytes) || bytes < 1 || bytes > maxBytes)
          return false;
        delete slots[id];
        asr += listenCost(bytes);
      } else if (action === "tts") {
        if (!Number.isInteger(bytes) || bytes < 20 || bytes > 900) return false;
        tts += readCost(bytes);
        if (tts > 4000) return false;
      } else return false;
      const reserved = asr + Object.keys(slots).length * slotCost;
      if (reserved > 5500 || tts + reserved > 9500) return false;
      await tx.put("usage", { day, tts, asr, slots });
      return true;
    });
    if (!accepted) return stop(429);
    return action === "check"
      ? new Response(null, { status: 204, headers: { ...headers, "X-Speech-Slot": slot } })
      : stop(204);
  }
}

// Accept only raw 16 kHz mono PCM16. The server determines duration and builds
// the WAV container itself, so client metadata cannot understate the charge.
function wav(pcm) {
  const bytes = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("RIFF    WAVEfmt "));
  view.setUint32(4, bytes.length - 8, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, bytesPerSecond, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  bytes.set(new TextEncoder().encode("data"), 36);
  view.setUint32(40, pcm.byteLength, true);
  bytes.set(new Uint8Array(pcm), 44);
  if (bytes.toBase64) return bytes.toBase64();
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

async function listen(request, run, quota) {
  const slot = request.headers.get("X-Island-Dictation");
  if (slot === "check") return quota.fetch("https://quota/check");
  if (!/^[a-f0-9-]{36}$/.test(slot ?? "")) return stop(403);
  if (request.headers.get("Content-Type") !== "application/octet-stream") return stop(415);
  const length = Number(request.headers.get("Content-Length"));
  if (!Number.isInteger(length) || length < 6400 || length > maxBytes || length % 2) return stop(413);
  const pcm = await request.arrayBuffer();
  if (pcm.byteLength !== length) return stop(400);
  const reservation = await quota.fetch(`https://quota/asr/${length}/${slot}`);
  if (reservation.status !== 204) return stop(reservation.status === 429 ? 429 : 503);
  const result = await run("@cf/openai/whisper-large-v3-turbo", {
    audio: wav(pcm),
    task: "transcribe",
    language: "en",
    vad_filter: true,
    initial_prompt: "Guji Island, Guji, dolphin, waterfall, lighthouse, coral reef.",
    condition_on_previous_text: false,
  });
  if (typeof result?.text !== "string") return stop(502);
  const text = result.text.trim();
  if (!text || text.length > 1500 || !/[a-z]/i.test(text)) return stop(422);
  return Response.json({ text }, { headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!["/api/tts", "/api/asr"].includes(url.pathname) || url.search) return stop(404);
    if (request.method !== "POST") return stop(405);
    if (request.headers.get("Origin") !== url.origin || request.headers.has("Content-Encoding"))
      return stop(403);
    if (env.SPEECH_PLAN !== "workers-free" || !env.AI) return stop(503);
    try {
      const key = request.headers.get("CF-Connecting-IP") || "local";
      const asr = url.pathname === "/api/asr";
      const rate = asr ? env.DICTATION_RATE : env.SPEECH_RATE;
      if (!(await rate.limit({ key })).success) return stop(429);
      const quota = env.SPEECH_QUOTA.get(env.SPEECH_QUOTA.idFromName("island"));
      const run = async (model, input) => {
        try {
          return await env.AI.run(model, input);
        } catch (error) {
          // Workers AI 3036 also covers consumption by other apps on this account.
          if (Number(error?.code) === 3036 || /\b3036\b|daily free allocation/i.test(error?.message))
            await quota.fetch("https://quota/exhausted");
          throw error;
        }
      };
      if (asr) return await listen(request, run, quota);
      const version = request.headers.get("X-Island-Reader");
      if (version !== "v1" && version !== "v2") return stop(403);
      if (request.headers.get("Content-Type") !== "text/plain;charset=UTF-8") return stop(415);
      const length = Number(request.headers.get("Content-Length"));
      if (!Number.isInteger(length) || length < 1 || length > 900) return stop(413);
      const text = (await request.text()).trim();
      if (text.length > 225 || !/[a-z0-9]/i.test(text) || /[<>\x00-\x1f]/.test(text)) return stop(400);
      const charge = Math.max(20, new TextEncoder().encode(text).length);
      const reservation = await quota.fetch("https://quota/tts/" + charge);
      if (reservation.status !== 204) return stop(reservation.status === 429 ? 429 : 503);
      const audio = await run("@cf/deepgram/aura-2-en", {
        text,
        speaker: "luna",
        ...(version === "v2"
          ? { encoding: "linear16", container: "none", sample_rate: 24000 }
          : { encoding: "mp3" }),
      });
      if (!(audio instanceof ReadableStream)) return stop(502);
      const type = version === "v2" ? "audio/pcm;rate=24000" : "audio/mpeg";
      return new Response(audio, { headers: { ...headers, "Content-Type": type } });
    } catch {
      return stop(503);
    }
  },
};
