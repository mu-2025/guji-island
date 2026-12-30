import type { Take } from "./memory";
import type { Entity, World, Library, Env } from "../engine/types";
import { cap, one, size, visible, visual, attr } from "../engine/types";
import { worldY } from "../engine/position";
export interface Frame {
  minute: number;
  entities: Entity[];
  env: Env;
  travel: Record<string, number>;
}
export interface Path {
  frames: Frame[];
  targets: string[];
  fired: boolean;
  start: number;
  fault?: string;
}
export type Plan = {
  focus: string;
  peak: number;
  from: number;
  to: number;
  ascending: boolean;
  wide: boolean;
};
export type Style = "orbit" | "track" | "wide";
export type Options = {
  style: Style;
  vertical: boolean;
  captions: boolean;
  voice: boolean;
  focus?: string;
  peak?: number;
};
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export const range = (x: number, a = 0, b = 1) => cap((x - a) / (b - a), 0, 1);
export const ease = (u: number) => u * u * (3 - 2 * u);
export const frameWorld = (base: World, f: Frame): World => ({
  ...base,
  minute: f.minute,
  entities: f.entities,
  env: f.env,
  envFx: {},
});
export function selectors(take: Take, path: Path) {
  const choices = new Map<string, string>();
  for (const id of [...path.targets, ...take.targets, "guji"]) {
    const e =
      path.frames.find((f) => f.entities.some((a) => a.id === id))?.entities.find((q) => q.id === id) ??
      one(take.before, id);
    if (e && !choices.has(id)) choices.set(id, e.name);
  }
  return choices;
}
// Prefer the actor whose trajectory actually has an apex over static companions.
// For non-jumping creations pick a pose near the first visible change.
export function planFor(take: Take, path: Path, lib: Library, options: Options): Plan {
  const { frames } = path,
    end = frames.length - 1;
  let champion = -Infinity,
    focus = "guji",
    peak = Math.min(end, 7),
    ascending = false,
    first = 0,
    last = end;
  const candidates = options.focus ? [options.focus] : [...selectors(take, path).keys()];
  for (const id of candidates) {
    let min = Infinity,
      max = -Infinity,
      high = 0,
      travel = 0,
      show = -1,
      hide = -1,
      weight = 0;
    let accessory = false;
    const heights: number[] = [];
    for (const [k, f] of frames.entries()) {
      const w = frameWorld(take.after, f),
        e = one(w, id);
      if (!e || !visible(e)) {
        heights.push(-Infinity);
        continue;
      }
      if (show === -1) show = k;
      hide = k;
      accessory ||= !!attr(e, "anchor");
      const y = worldY(w, e);
      heights.push(y);
      if (y > max + 0.0001) {
        max = y;
        high = k;
      }
      min = Math.min(min, y);
      weight = Math.max(
        weight,
        Math.min(1, lib[visual(e)].height * size(e)) + (attr(e, "anchor") ? -0.65 : 0),
      );
      travel = Math.max(travel, f.travel[id] || 0);
    }
    if (show === -1) continue;
    const gain = max - min;
    const arc = gain > 0.22 && high > show && high < end;
    if (arc) {
      // Choose the first real crest, even when the action repeats.
      for (let n = show + 1; n < end; n++)
        if (heights[n] >= max - 0.015 && heights[n] >= heights[n - 1] && heights[n] >= heights[n + 1]) {
          high = n;
          break;
        }
    }
    const a = one(take.after, id),
      b = one(take.before, id);
    const fresh = !!a && (!b || visual(b) !== visual(a));
    const score =
      (accessory ? -7 : 0) +
      (fresh ? 5 : 0) +
      (path.targets.includes(id) ? 4 : 0) +
      (take.targets.includes(id) ? 2 : 0) +
      (arc ? 8 : 0) +
      Math.min(2, gain) +
      Math.min(2, travel) +
      weight;
    if (score > champion) {
      champion = score;
      focus = id;
      ascending = arc;
      first = show;
      last = hide;
      peak = arc ? high : cap(Math.round(show + (hide - show) * 0.36), show, Math.min(hide, show + 32));
    }
  }
  const chosen = options.peak != null ? cap(options.peak, first, last) : peak;
  const from = 0;
  const to = take.targets.some((id) => one(take.after, id)?.hunt)
    ? end
    : Math.min(end, Math.max(chosen + Math.max(9, Math.min(36, chosen)), 18));
  return {
    focus,
    peak: chosen,
    from,
    to,
    ascending,
    wide: !options.focus && !take.targets.length && !path.targets.length,
  };
}
export type View = {
  index: number;
  sceneTime: number;
  orbit: number;
  show: number;
  zoom: number;
  execute: number;
  phase: "speech" | "build" | "show" | "hold" | "end";
};
export function timing(plan: Plan, voiceDuration: number, seconds: number, style: Style) {
  const speech = voiceDuration + 0.3;
  const build = cap(0.57 + Math.log2(1 + seconds) * 0.14, 0.55, 1.55);
  const reveal = speech + build;
  const approach = cap((plan.peak - plan.from) * 0.23, 1.18, 2.55);
  const freeze = reveal + approach;
  const hold = style === "orbit" ? 2.45 : 0;
  const thaw = freeze + hold;
  const total = thaw + 1.85;
  function at(t: number): View {
    if (t < reveal) {
      const exec = range(t, speech, reveal);
      return {
        index: -1,
        sceneTime: t + exec * Math.min(8, seconds),
        zoom: 0.06 * range(t, 0, speech) + 0.43 * ease(exec),
        show: 0,
        execute: exec,
        orbit: 0,
        phase: t < speech ? "speech" : "build",
      };
    }
    const up = range(t, reveal, freeze),
      down = range(t, thaw, total);
    const around = hold ? range(t, freeze, thaw) : 0;
    const i =
      t <= freeze
        ? mix(plan.from, plan.peak, 1 - (1 - up) ** 1.65)
        : mix(plan.peak, plan.to, down ** 1.65);
    const sceneTime = reveal + Math.min(8, seconds) + i / 4;
    return {
      index: i,
      sceneTime,
      zoom: 0.49 + 0.51 * ease(up) - 0.34 * ease(down),
      show: range(t, reveal, reveal + 0.65),
      execute: 1,
      orbit: around,
      phase: t < freeze ? "show" : t < thaw ? "hold" : "end",
    };
  }
  return { speech, reveal, freeze, thaw, total, at };
}
