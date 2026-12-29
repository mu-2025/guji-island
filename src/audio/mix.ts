import { useSyncExternalStore } from "react";
import { profileId } from "../engine/settings";
import type { Sky } from "../engine/types";
import cove from "./cove.mp3";
import grove from "./grove.mp3";
import dusk from "./dusk.mp3";
import wind from "./wind.mp3";
import rain from "./rain.mp3";
import snow from "./snow.mp3";

const key = "guji-audio-" + profileId;
let settings = { muted: false, music: true, effects: true };
try {
  const saved = JSON.parse(localStorage.getItem(key) || "{}");
  settings = {
    muted: saved.muted === true,
    music: saved.music !== false,
    effects: saved.effects !== false,
  };
} catch {
  /* Storage can be disabled. */
}
const listeners = new Set<() => void>();
export function useSound() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => settings,
  );
}
export const muted = () => settings.muted;
export function toggleSound(field: keyof typeof settings) {
  settings = { ...settings, [field]: !settings[field] };
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    /* Session only. */
  }
  listeners.forEach((fn) => fn());
  if (!settings.muted) unlockSound();
  sync();
}

const files = { cove, grove, dusk, wind, rain, snow };
type Track = keyof typeof files;
const live = new Map<Track, { node: AudioBufferSourceNode; level: GainNode }>();
const loading = new Set<Track>();
let context: AudioContext | undefined;
let master: GainNode | undefined;
let scene: { weather: Sky; wind: number; night: boolean; quiet: boolean } | undefined;
let speaking = false;
let nextDayTrack: Track = "cove";

export function unlockSound() {
  if (settings.muted || !window.AudioContext) return;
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

export function landscape(weather: Sky, wind: number, night: boolean, quiet: boolean) {
  scene = { weather, wind, night, quiet };
  sync();
}
export function leaveIsland() {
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
  if (settings.music) targets[music] = weather === "storm" ? 0.09 : 0.19;
  if (settings.effects) {
    if (weather === "rain" || weather === "storm") targets.rain = weather === "storm" ? 0.38 : 0.24;
    if (weather === "snow") targets.snow = 0.15;
    if (strength >= 0.8 || weather === "storm")
      targets.wind = weather === "storm" ? 0.19 : Math.min(0.24, strength * 0.12);
  }
  return targets;
}

function mix() {
  if (!scene || scene.quiet || document.hidden || settings.muted) return {};
  return levels(scene.weather, scene.wind, scene.night, nextDayTrack);
}

async function start(ctx: AudioContext, track: Track) {
  loading.add(track);
  try {
    const bytes = await (await fetch(files[track])).arrayBuffer();
    const buffer = await ctx.decodeAudioData(bytes);
    const target = mix()[track];
    if (!target || !master) return;
    const node = ctx.createBufferSource();
    const level = ctx.createGain();
    node.buffer = buffer;
    node.loop = track !== "cove" && track !== "grove";
    node.connect(level).connect(master);
    level.gain.value = 0;
    level.gain.setTargetAtTime(target, ctx.currentTime, 0.35);
    node.onended = () => {
      node.disconnect();
      level.disconnect();
      if (live.get(track)?.node !== node) return;
      live.delete(track);
      nextDayTrack = track === "cove" ? "grove" : "cove";
      sync();
    };
    node.start();
    live.set(track, { node, level });
  } catch {
    /* Missing ambience must never block the game. */
  } finally {
    loading.delete(track);
  }
}

function sync() {
  if (!context || !master) return;
  const wanted = mix();
  const now = context.currentTime;
  const silent = !scene || scene.quiet || document.hidden || settings.muted;
  master.gain.cancelScheduledValues(now);
  if (silent) master.gain.setValueAtTime(0, now);
  else master.gain.setTargetAtTime(speaking ? 0.12 : 1, now, speaking ? 0.03 : 0.25);
  for (const [track, { node, level }] of live) {
    const amount = wanted[track];
    level.gain.setTargetAtTime(amount || 0, now, 0.2);
    if (!amount) {
      live.delete(track);
      node.stop(now + (silent ? 0 : 1.2));
    }
  }
  for (const track of Object.keys(wanted) as Track[])
    if (!live.has(track) && !loading.has(track)) void start(context, track);
}
document.addEventListener("visibilitychange", sync);
window.addEventListener("pagehide", leaveIsland);
