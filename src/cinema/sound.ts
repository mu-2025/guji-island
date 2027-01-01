import { lite } from "../edition";
import { speakable } from "../audio/spoken";
import { cap, dice } from "../engine/types";
import type { timing } from "./path";
export type Cadence = { raw: Float32Array; duration: number; starts: number[]; words: string[] };
export const HZ = 48000;
export async function narrate(text: string, voice: string, signal: AbortSignal): Promise<Cadence> {
  if (lite) throw Error("轻量版不连接本机服务。");
  const speaker = new OfflineAudioContext(1, 1, HZ);
  const response = await fetch("/speak", {
    method: "POST",
    headers: { "X-Genesis": "world-v1", "Content-Type": "application/json" },
    body: JSON.stringify({ text: speakable(text), voice, slow: false }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
  });
  if (!response.ok) throw Error("离线配音暂不可用");
  const audio = await speaker.decodeAudioData(await response.arrayBuffer());
  return envelope(text, audio, false);
}
export async function original(text: string, file: Blob): Promise<Cadence> {
  if (!file.size || file.size > 30 * 1024 * 1024) throw Error("录音文件太大，请选 30 MB 以内的音频。");
  const decoder = new OfflineAudioContext(1, 1, HZ);
  const audio = await decoder.decodeAudioData(await file.arrayBuffer());
  if (audio.duration > 120.1) throw Error("请选两分钟以内的录音。");
  return envelope(text, audio, true);
}
function envelope(text: string, audio: AudioBuffer, keep: boolean) {
  const words = text.trim().split(/\s+/);
  const units = words.map((w) => Math.min(9, 2 + w.length * 0.74) + (/[.!?,;]$/.test(w) ? 2.6 : 0));
  const sum = units.reduce((n, a) => n + a, 0);
  const data = audio.getChannelData(0);
  let a = 0,
    b = data.length;
  while (a < b && Math.abs(data[a]) < (keep ? 0.0001 : 0.006)) a++;
  while (b > a && Math.abs(data[b - 1]) < (keep ? 0.0001 : 0.006)) b--;
  if (b - a < 1000) throw Error("没有听到配音");
  const trim = keep ? data : data.slice(Math.max(0, a - 1100), Math.min(data.length, b + 2400));
  let peak = 0.001;
  for (const x of trim) peak = Math.max(peak, Math.abs(x));
  const gain = keep ? 1 : Math.min(3, 0.87 / peak);
  const raw = new Float32Array(trim.length + 7200);
  for (let i = 0; i < trim.length; i++) raw[7200 + i] = trim[i] * gain;
  // Estimate reading positions from the actual voice envelope, excluding pauses.
  const curve: number[] = [];
  let energy = 0;
  for (let i = 0; i < trim.length; i += 480) {
    let rms = 0;
    for (let j = i; j < Math.min(i + 480, trim.length); j++) rms += trim[j] * trim[j];
    energy += Math.min(1, Math.sqrt(rms / 480) * 85) + 0.13;
    curve.push(energy);
  }
  let previous = 0;
  const starts = units.map((k) => {
    const p = previous / sum;
    previous += k;
    return (
      0.15 +
      Math.max(
        0,
        curve.findIndex((x) => x >= p * energy),
      ) *
        0.01
    );
  });
  return { raw, duration: raw.length / HZ, starts, words };
}
export function unvoiced(text: string): Cadence {
  const words = text.trim().split(/\s+/);
  const duration = Math.max(1.35, words.length * 0.35);
  return {
    raw: new Float32Array(0),
    words,
    starts: words.map((_, i) => (duration * i) / words.length),
    duration,
  };
}
export function mixTrack(t: ReturnType<typeof timing>, read: Cadence, voice: boolean) {
  const data = new Float32Array(Math.ceil(t.total * HZ));
  if (voice) data.set(read.raw.subarray(0, data.length));
  const rand = dice(417);
  // Original non-musical Foley. A rising gust, a short impact, then air around the lens.
  function gust(at: number, seconds: number, volume: number, cutoff: number) {
    const offset = Math.round(at * HZ),
      n = Math.round(seconds * HZ);
    let a = 0,
      b = 0;
    for (let i = 0; i < n; i++) {
      const x = i / n,
        amp = Math.pow(Math.sin(x * Math.PI), 2.8);
      const v = rand() * 2 - 1;
      a += (v - a) * cutoff * (0.13 + 0.87 * x * x);
      b += (a - b) * 0.008;
      const p = offset + i;
      if (p >= 0 && p < data.length) data[p] += (a - b) * amp * volume;
    }
  }
  function impact(at: number, gain: number) {
    const offset = Math.round(at * HZ);
    let phase = 0;
    for (let i = 0; i < 0.6 * HZ; i++) {
      const t = i / HZ,
        p = offset + i;
      phase += (Math.PI * 2 * (50 + 270 * Math.exp(-28 * t))) / HZ;
      if (p >= 0 && p < data.length)
        data[p] +=
          gain *
          (Math.sin(phase) * Math.exp(-11 * t) + 0.25 * (rand() * 2 - 1) * Math.exp(-85 * t)) *
          Math.min(1, i / 112);
    }
  }
  gust(t.reveal - 0.66, 0.96, 0.49, 0.16);
  impact(t.reveal, 0.21);
  gust(t.reveal, 0.76, 0.085, 0.92);
  if (t.thaw > t.freeze) {
    gust(t.freeze - 0.48, 0.66, 0.36, 0.23);
    impact(t.freeze, 0.135);
    gust(t.freeze + 0.1, t.thaw - t.freeze - 0.1, 0.26, 0.105);
    gust(t.thaw - 0.44, 0.73, 0.25, 0.26);
  }
  for (let i = 0; i < data.length; i++) data[i] = cap(data[i], -0.98, 0.98);
  return data;
}
