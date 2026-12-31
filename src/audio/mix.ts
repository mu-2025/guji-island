import { useSyncExternalStore } from "react";
import { clearAudioFailures, loadBundledAudio } from "./bundled";
import { profileId } from "../engine/settings";
import type { Sky } from "../engine/types";
import cove from "./cove.mp3";
import grove from "./grove.mp3";
import dusk from "./dusk.mp3";
import wind from "./wind.mp3";
import rain from "./rain.mp3";
import waves from "./waves.mp3";
import thunder from "./thunder.mp3";
import bolt from "./bolt.mp3";
import snow from "./snow.mp3";

const key = "guji-audio-" + profileId;
export const defaults = { voice: 100, music: 15, rain: 6, wind: 3, snow: 5, thunder: 9, waves: 3 };
export type Channel = keyof typeof defaults;
export const channels = Object.keys(defaults) as Channel[];
let settings = { muted: false, volume: { ...defaults }, off: [] as Channel[] };
try {
  const saved = JSON.parse(localStorage.getItem(key) || "{}");
  settings.muted = saved.muted === true;
  for (const name of channels) {
    const value = saved.volume?.[name];
    if (Number.isInteger(value) && value >= 0 && value <= 100) settings.volume[name] = value;
    if (
      saved.off?.includes?.(name) ||
      (name === "music" && saved.music === false) ||
      (name !== "voice" && name !== "music" && saved.effects === false)
    )
      settings.off.push(name);
  }
} catch {
  /* Storage can be disabled. */
}
const listeners = new Set<() => void>();
export function subscribeSound(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function useSound() {
  return useSyncExternalStore(subscribeSound, () => settings);
}
export const muted = () => settings.muted;
export function volume(channel: Channel) {
  return settings.muted || settings.off.includes(channel) ? 0 : settings.volume[channel] / 100;
}
function save(next: typeof settings) {
  settings = next;
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    /* Session only. */
  }
  listeners.forEach((fn) => fn());
  if (!settings.muted) unlockSound();
  sync();
}
export function toggleSound(channel: Channel | "muted") {
  if (channel === "muted") return save({ ...settings, muted: !settings.muted });
  const off = settings.off.includes(channel)
    ? settings.off.filter((c) => c !== channel)
    : [...settings.off, channel];
  save({ ...settings, off });
}
export function setVolume(channel: Channel, value: number) {
  save({
    ...settings,
    volume: { ...settings.volume, [channel]: value },
    off: settings.off.filter((c) => c !== channel),
  });
}
export function resetVolumes() {
  save({ ...settings, volume: { ...defaults }, off: [] });
}

const files = { cove, grove, dusk, wind, rain, snow, waves, thunder, bolt };
type Track = keyof typeof files;
const live = new Map<Track, { node: AudioBufferSourceNode; level: GainNode }>();
const loading = new Set<Track>();
let context: AudioContext | undefined;
let master: GainNode | undefined;
let scene: { weather: Sky; wind: number; night: boolean; quiet: boolean; paused: boolean } | undefined;
let speaking = false;
let nextDayTrack: Track = "cove";

export function unlockSound() {
  if (scene?.paused || settings.muted || !window.AudioContext) return;
  if (context?.state === "running") return;
  try {
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.connect(context.destination);
    }
    if (context.state === "suspended") void context.resume().catch(() => {});
    sync();
  } catch {
    /* Play remains available without Web Audio. */
  }
}

export function landscape(weather: Sky, wind: number, night: boolean, quiet: boolean, paused: boolean) {
  const wasPaused = !!scene?.paused;
  scene = { weather, wind, night, quiet, paused };
  // Freeze the mixer clock, including tracks still decoding, without replacing the sources.
  if (paused !== wasPaused) {
    if (context) void (paused ? context.suspend() : context.resume()).catch(() => {});
    else if (!paused) unlockSound();
  }
  sync();
  warmThunder();
}
function warmThunder() {
  if (context && canStrike()) {
    void decode(context, "thunder").catch(() => {});
    void decode(context, "bolt").catch(() => {});
  }
}
export function wantsPrompts() {
  return !!scene && !scene.quiet && !!volume("voice");
}
export function leaveIsland() {
  clearAudioFailures();
  staged.clear();
  scene = undefined;
  sync();
}
export function duck(on: boolean) {
  speaking = on;
  sync();
}

export function levels(weather: Sky, strength: number, night: boolean, dayTrack: Track) {
  const music = night ? "dusk" : dayTrack;
  const targets: Partial<Record<Track, number>> = {};
  const put = (track: Track, level: number) => {
    if (level > 0) targets[track] = level;
  };
  put(music, volume("music") * (weather === "storm" ? 0.65 : 1));
  if (weather === "rain" || weather === "storm")
    put("rain", volume("rain") * (weather === "storm" ? 1 : 0.8));
  if (weather === "clear" || weather === "fog") put("waves", volume("waves"));
  if (weather === "snow") put("snow", volume("snow"));
  if (strength >= 1 || weather === "storm")
    put("wind", volume("wind") * (weather === "storm" ? 1 : Math.min(1, strength / 2)));
  return targets;
}

function mix() {
  if (!scene || scene.quiet || document.hidden || settings.muted) return {};
  const targets = levels(scene.weather, scene.wind, scene.night, nextDayTrack);
  if (strike && canStrike()) targets[strike] = volume("thunder");
  return targets;
}

// Keep the short thunder samples ready for subsequent strikes.
const staged = new Map<Track, Promise<AudioBuffer>>();
function decode(ctx: AudioContext, track: Track) {
  const cached = staged.get(track);
  if (cached) return cached;
  const request = loadBundledAudio(ctx, files[track], 25000, () =>
    track === "thunder" || track === "bolt" ? !!canStrike() : !!mix()[track],
  ).catch((error) => {
    if (staged.get(track) === request) staged.delete(track);
    throw error;
  });
  staged.set(track, request);
  return request;
}

export function retryTracks() {
  clearAudioFailures();
  unlockSound();
  sync();
  warmThunder();
}
export function captureAudio() {
  if (settings.muted || !window.AudioContext) return;
  unlockSound();
  if (!context || !master) return;
  const destination = context.createMediaStreamDestination();
  master.connect(destination);
  const stream = destination.stream;
  return {
    stream,
    stop: () => {
      try {
        master?.disconnect(destination);
      } catch {
        /* The node may already be disconnected during page teardown. */
      }
      stream.getTracks().forEach((track) => track.stop());
    },
  };
}
// A flash lasts several frames. Space out strikes in real time even at fast game speeds.
let strike: "thunder" | "bolt" | undefined;
let nextStrike = 0;
let distant = true;
export function onLightning() {
  if (!context || context.state !== "running" || scene?.paused || !canStrike() || speaking || strike) return;
  if (context.currentTime < nextStrike) return;
  nextStrike = context.currentTime + 9;
  strike = distant ? "thunder" : "bolt";
  distant = !distant;
  sync();
}
function canStrike() {
  return scene?.weather === "storm" && !scene.quiet && !document.hidden && volume("thunder");
}

async function start(ctx: AudioContext, track: Track) {
  loading.add(track);
  try {
    const buffer = await decode(ctx, track);
    const once = track === "thunder" || track === "bolt";
    if (!once) staged.delete(track);
    const target = mix()[track];
    if (!target || !master) return;
    const node = ctx.createBufferSource();
    const level = ctx.createGain();
    node.buffer = buffer;
    node.loop = !once && track !== "cove" && track !== "grove";
    node.connect(level).connect(master);
    level.gain.value = once ? target : 0;
    level.gain.setTargetAtTime(target, ctx.currentTime, 0.35);
    node.onended = () => {
      node.disconnect();
      level.disconnect();
      if (live.get(track)?.node !== node) return;
      live.delete(track);
      if (once) strike = undefined;
      else if (track === "cove" || track === "grove")
        nextDayTrack = track === "cove" ? "grove" : "cove";
      sync();
    };
    node.start(ctx.currentTime + (track === "thunder" ? 0.55 : track === "bolt" ? 0.15 : 0));
    live.set(track, { node, level });
  } catch {
    if (track === strike) strike = undefined;
    /* Missing ambience must never block the game. */
  } finally {
    loading.delete(track);
  }
}

function sync() {
  if (!context || !master) return;
  if (!canStrike()) strike = undefined;
  const wanted = mix();
  const now = context.currentTime;
  const silent = !scene || scene.quiet || document.hidden || settings.muted;
  master.gain.cancelScheduledValues(now);
  if (silent) master.gain.setValueAtTime(0, now);
  else master.gain.setTargetAtTime(speaking ? 0.12 : 1, now, speaking ? 0.03 : 0.25);
  for (const [track, { node, level }] of live) {
    const amount = wanted[track];
    const disabled = !volume(
      track === "cove" || track === "dusk" || track === "grove" ? "music" : track === "bolt" ? "thunder" : track,
    );
    level.gain.setTargetAtTime(amount || 0, now, disabled ? 0.01 : 0.2);
    if (!amount) {
      live.delete(track);
      node.stop(now + (silent ? 0 : disabled ? 0.05 : 1.2));
    }
  }
  for (const track of Object.keys(wanted) as Track[])
    if (!live.has(track) && !loading.has(track)) void start(context, track);
}
document.addEventListener("visibilitychange", () => {
  // A paused context is already silent. Keep its playhead when switching tabs.
  if (!scene?.paused || !document.hidden) sync();
});
window.addEventListener("pagehide", leaveIsland);
