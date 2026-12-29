// Static assets are served first. Only the English reader uses this Worker.
const dailyLimit = 3500;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const stop = (status) => new Response(null, { status, headers });

// A single SQLite-backed object counts reservations across Cloudflare locations.
// Only the date and count are stored, never IP addresses, captions or audio.
export class SpeechQuota {
  constructor(state) {
    this.storage = state.storage;
  }
  async fetch(request) {
    const cost = Number(new URL(request.url).pathname.slice(1));
    if (!Number.isInteger(cost) || cost < 1 || cost > 900) return stop(400);
    const day = new Date().toISOString().slice(0, 10);
    const accepted = await this.storage.transaction(async (tx) => {
      const last = await tx.get("usage");
      const used = last?.day === day ? last.used : 0;
      if (used + cost > dailyLimit) return false;
      await tx.put("usage", { day, used: used + cost });
      return true;
    });
    return stop(accepted ? 204 : 429);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/tts" || url.search) return stop(404);
    if (request.method !== "POST") return stop(405);
    const version = request.headers.get("X-Island-Reader");
    if (request.headers.get("Origin") !== url.origin || (version !== "v1" && version !== "v2"))
      return stop(403);
    if (request.headers.get("Content-Type") !== "text/plain;charset=UTF-8") return stop(415);
    const length = Number(request.headers.get("Content-Length"));
    if (!Number.isInteger(length) || length < 1 || length > 900) return stop(413);
    try {
      const text = (await request.text()).trim();
      if (text.length > 225 || !/[a-z0-9]/i.test(text) || /[<>\x00-\x1f]/.test(text)) return stop(400);
      const key = request.headers.get("CF-Connecting-IP") || "local";
      if (!(await env.SPEECH_RATE.limit({ key })).success) return stop(429);
      const quota = env.SPEECH_QUOTA.get(env.SPEECH_QUOTA.idFromName("island"));
      const charge = Math.max(20, new TextEncoder().encode(text).length);
      const reservation = await quota.fetch("https://quota/" + charge);
      if (!reservation.ok) return stop(reservation.status === 429 ? 429 : 503);
      const audio = await env.AI.run("@cf/deepgram/aura-2-en", {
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
