import type { Exchange } from "../engine/dialogue";
import type { MemorySummary } from "../engine/memories";
import { complete, usingSite } from "./browserAI";
import { lite } from "../edition";
import { capacity, native } from "../engine/library";
import { describe } from "../engine/rules";
import {
  clock,
  dayNo,
  isNight,
  type Library,
  type Recipe,
  type ReplyTo,
  sky,
  type World,
} from "../engine/types";
// Keep the original entry point for existing adapters.
export { blank, parse } from "../engine/proposal";

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .match(/[a-z]{3,}|[\u3400-\u9fff]/g)
      ?.map((x) => x.replace(/s$/, "")) || [],
  );
export type ContextOptions = {
  readOnly?: boolean;
  replyTo?: ReplyTo;
  conversation?: readonly Exchange[];
};
export function context(
  w: World,
  lib: Library,
  selected?: string,
  request = "",
  recipes: Recipe[] = [],
  options: ContextOptions = {},
) {
  const { readOnly = false, replyTo } = options;
  const query = words(request);
  const items = Object.values(lib);
  const live = new Set(w.entities.flatMap((e) => [e.kind, e.visual || e.kind]));
  const ranked = items
    .filter((t) => !native[t.kind])
    .map((s, i) => {
      const keys = words([s.title, s.en, ...s.tags, s.desc].join(" "));
      return {
        s,
        n:
          (live.has(s.kind) ? 10000 : 0) +
          [...query].filter((t) => keys.has(t)).length * 10 +
          i / items.length,
      };
    })
    .sort((a, b) => b.n - a.n);
  const library = [...Object.values(native), ...ranked.slice(0, 36).map((x) => x.s)].map(
    ({ source, ...item }) => item,
  );
  const round = (v: unknown) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v);
  const entities = w.entities.map((e) => {
    const { base, d, offers, ...visible } = describe(e);
    return {
      ...visible,
      ...(offers.length ? { offers } : {}),
      x: +e.x.toFixed(2) || 0,
      z: +e.z.toFixed(2) || 0,
      visual: e.visual,
      d: Object.fromEntries(
        Object.entries(d)
          .filter(([k, v]) => !(k === "size" && v === 1))
          .map(([k, v]) => [k, round(v)]),
      ),
    };
  });
  // Ship source only for likely edit targets. For raw audio prioritize selection and recent additions.
  const custom = w.entities.filter((e) => lib[e.visual ?? e.kind]?.source);
  const weight = (e: (typeof custom)[number]) => {
    const s = lib[e.visual ?? e.kind];
    return (
      (selected === e.id ? 8000 : 0) +
      (request.toLowerCase().includes(e.name.toLowerCase()) ? 5000 : 0) +
      [...words([s.en, ...s.tags, s.title].join(" "))].filter((k) => query.has(k)).length * 100 +
      (e.role === "walker" ? 2 : 0)
    );
  };
  const hasName = (text: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return false;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return /^[a-z0-9_](?:[a-z0-9 _-]*[a-z0-9_])?$/i.test(trimmed)
      ? new RegExp(`\\b${escaped}\\b`, "i").test(text)
      : text.toLowerCase().includes(trimmed.toLowerCase());
  };
  const customKeys = new Map(
    [...new Set(custom.map((e) => e.visual ?? e.kind))].map((kind) => {
      const s = lib[kind]!;
      return [kind, words([s.en, ...s.tags, ...(s.aliases ?? []), s.title].join(" "))];
    }),
  );
  const matchesCustom = (text: string) => {
    if (!text || !custom.length) return false;
    const tokens = words(text);
    return custom.some((e) => {
      const keys = customKeys.get(e.visual ?? e.kind);
      return (!!e.name && hasName(text, e.name)) || (!!keys && [...keys].some((k) => tokens.has(k)));
    });
  };
  const broadNativeTags = new Set([
    "animal",
    "creature",
    "water",
    "sky",
    "light",
    "land",
    "wood",
    "fruit",
  ]);
  const nativeEntities = readOnly
    ? w.entities.filter((e) => !lib[e.visual ?? e.kind]?.source)
    : [];
  const nativeKeys = new Set<string>();
  for (const e of nativeEntities) {
    const s = lib[e.visual ?? e.kind];
    if (!s) continue;
    for (const k of words(
      [
        s.kind,
        s.en,
        ...s.tags,
        ...(s.aliases ?? []),
        s.title,
        s.kind === "cottage" ? "roof 屋顶" : "",
      ].join(" "),
    )) {
      if (!broadNativeTags.has(k)) nativeKeys.add(k);
    }
  }
  const matchesNative = (text: string) => {
    const body = text.replace(/^(?:(?:please|hey)[, ]+)*guji[,! ]+/i, "").trim();
    if (!body || !nativeEntities.length) return false;
    const tokens = words(body);
    return (
      [...tokens].some((k) => nativeKeys.has(k)) ||
      nativeEntities.some(
        (e) =>
          !!e.name &&
          !(e.name.toLowerCase() === "mint" && /\bmint green\b/i.test(body)) &&
          hasName(body, e.name),
      )
    );
  };
  const isFollowUp = (text: string) => {
    const pronoun = /\b(it|them|him|her|its|their|they)\b/i.exec(text);
    return pronoun
      ? !matchesNative(text.slice(0, pronoun.index))
      : (/\b(this|that)\b/i.test(text) ||
          /^(?:and|what about|how about|also)\b/i.test(text.trim())) &&
          !matchesNative(text);
  };
  let followTurn: Exchange | undefined;
  let followText = "";
  if (
    readOnly &&
    !selected &&
    !replyTo &&
    !matchesCustom(request) &&
    isFollowUp(request) &&
    options.conversation?.length
  ) {
    for (let i = options.conversation.length - 1; i >= 0; i--) {
      const turn = options.conversation[i];
      if (matchesCustom(turn.request)) {
        followTurn = turn;
        followText = turn.request;
        break;
      }
      if (!matchesNative(turn.request) && matchesCustom(turn.answer)) {
        followTurn = turn;
        followText = turn.answer;
        break;
      }
      if (isFollowUp(turn.request)) continue;
      break;
    }
  }
  const replyText = replyTo
    ? [replyTo.original, replyTo.request, replyTo.answer].filter(Boolean).join(" ")
    : followTurn
      ? followText
      : "";
  const replyWords = replyText ? words(replyText) : undefined;
  const editableModels = [];
  let budget = 30000;
  const seen = new Set<string>();
  for (const e of custom.reverse().sort((a, b) => weight(b) - weight(a))) {
    const s = lib[e.visual ?? e.kind];
    if (
      seen.has(s.kind) ||
      !s.source ||
      (s.source.length > budget && e.id !== selected && e.id !== replyTo?.selected)
    )
      continue;
    const instances = custom.filter((q) => (q.visual ?? q.kind) === s.kind);
    if (readOnly) {
      const speciesKeys = customKeys.get(s.kind)!;
      const aliasHit = [...words((s.aliases ?? []).join(" "))].some((k) => query.has(k));
      const matched =
        instances.some(
          (q) =>
            q.id === selected ||
            q.id === replyTo?.selected ||
            weight(q) >= 100 ||
            aliasHit ||
            (!!q.name && !!replyText && hasName(replyText, q.name)),
        ) || (!!replyWords && [...speciesKeys].some((k) => replyWords.has(k)));
      if (!matched) continue;
    } else if (
      request &&
      weight(e) < 100 &&
      custom.length > 1 &&
      e.id !== selected &&
      !/\b(it|them|him|her|this|its)\b/i.test(request)
    )
      continue;
    budget -= s.source.length;
    seen.add(s.kind);
    editableModels.push({
      targets: instances.map((q) => q.id),
      version: s.kind,
      source: s.source,
    });
    if (editableModels.length >= 3 || budget < 1) break;
  }
  return {
    ecology: {
      sky: "weather cycle",
      life: "residents forage, rest and shelter",
      garden: "growth, nectar and ripening",
      travel: "wings pollinate plants and spread seeds",
      balance: "plant vigor and wild offspring lifecycle",
      enabled: w.traits,
    },
    library,
    mode: w.mode,
    name: w.name,
    day: dayNo(w.minute),
    now: w.minute,
    time: clock(w.minute),
    night: isNight(w.minute),
    ...sky(w),
    selected: selected || null,
    capacity: capacity(w),
    entities,
    editableModels,
    reusable: recipes
      .filter((r) => !w.laws.some((l) => l.code === r.code))
      .map(({ code, ...r }) => r)
      .sort((a, b) => {
        const score = (s: typeof a) =>
          [...words(s.en + " " + s.title + " " + s.needs.join(" "))].filter((t) => query.has(t)).length;
        return score(b) - score(a);
      })
      .slice(0, 22),
    programs: w.programs?.map(({ id, kind, name, on, spec }) => ({ id, kind, name, on, spec })),
    laws: w.laws.map(({ id, en, on, count, title, last, affected, warning, cues }) => ({
      id,
      en,
      on,
      count,
      title,
      last,
      affected,
      warning,
      cues,
    })),
    // Resident observations are local. Do not backfill older history when
    // a settlement event is excluded from the current creation context.
    recent: w.history.slice(-16).filter((t) => !t.portEvent && !t.cropEvent),
    conversation: w.archive
      .filter((i) => i.origin !== "control")
      .slice(-5)
      .map(({ request, answer }) => ({ request, answer })),
    moreKinds: ranked.slice(36, 200).map(({ s }) => [s.kind, s.en, s.tags.slice(0, 5)]),
  };
}
// Never send the persisted browser archive. Only the current page's live
// in-memory sliding window (and an explicit quote) can supply recent exchanges.
// The site v1 endpoint accepts a single quote without conversation history.
export async function browserTurn(
  id: number,
  w: World,
  lib: Library,
  text: string,
  selected: string | undefined,
  signal: AbortSignal,
  replyTo?: ReplyTo,
  history: Exchange[] = [],
  memories?: MemorySummary,
  readOnly = false,
) {
  const target = replyTo ? replyTo.selected : selected;
  const site = usingSite();
  const conversation = site ? [] : history;
  const active: Library = { ...native };
  for (const e of w.entities) {
    active[e.kind] = lib[e.kind];
    if (e.visual) active[e.visual] = lib[e.visual];
  }
  const scene = context(w, active, target, text, [], { readOnly, replyTo, conversation });
  return complete(
    id,
    text,
    {
      ...scene,
      name: undefined,
      conversation,
      recent: [],
      replyTo,
      ...(!site && memories ? { memories } : {}),
    },
    signal,
  );
}

export async function requestRaw(
  w: World,
  lib: Library,
  text: string,
  selected: string | undefined,
  audio: string | undefined,
  signal: AbortSignal,
  progress: (n: number, h: string, preview: string) => void,
  recipes: Recipe[] = [],
  repair?: Record<string, unknown>,
  replyTo?: ReplyTo,
  history?: Exchange[],
  isolated = false,
  memories?: MemorySummary,
  readOnly = false,
) {
  if (lite) throw Error("轻量版不连接 AI 服务。");
  const target = replyTo ? replyTo.selected : selected;
  const query = replyTo ? [replyTo.original, replyTo.answer, text].join(" ") : text;
  const activeReadOnly = !repair && !audio && readOnly;
  const fallbackConversation =
    history ??
    (!isolated
      ? w.archive
          .filter((i) => i.origin !== "control")
          .slice(-5)
          .map(({ request, answer }) => ({ request, answer }))
      : undefined);
  const scene = context(w, lib, target, repair ? String(repair.original) : query, recipes, {
    readOnly: activeReadOnly,
    replyTo,
    conversation: activeReadOnly ? fallbackConversation : undefined,
  });
  if (history !== undefined) scene.conversation = history;
  if (isolated) scene.recent = [];
  if (repair) {
    scene.conversation = [];
    scene.recent = [];
    if (repair.kind === "art")
      scene.editableModels = scene.editableModels.filter(
        (item) => selected && item.targets.includes(selected),
      );
  }
  return streamCreation(
    text,
    { ...scene, ...(!repair && memories ? { memories } : {}), repair, replyTo },
    signal,
    progress,
    audio,
  );
}

// A follow-up must stay on the original connection. Only the failed factories
// and diagnostics belong in this request, never the recording or a fresh world.
export function requestModelFix(
  id: number | undefined,
  text: string,
  repair: object,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (lite) return complete(id!, text, { repair }, signal);
  return streamCreation(text, { repair }, signal, () => {});
}

// One label per loaded page, never per player. A browser reconnect or
// remount must not silently adopt a replacement process at the same URL.
let observing = false;
let instance: string | null | undefined;
let studioProvider: string | undefined;
export class StudioChanged extends Error {
  constructor() {
    super("本机创作服务已更换。请重新打开小岛，确认服务后再说。");
  }
}
export function studioAvailable() {
  return studioProvider !== "off";
}
export function markStudioDisabled() {
  studioProvider = "off";
}
export async function studioStatus(signal?: AbortSignal) {
  observing = true;
  const response = await fetch("/status", { signal, cache: "no-store" });
  if (!response.ok) throw Error("无法核对本机创作服务。");
  const info = await response.json();
  signal?.throwIfAborted();
  const label = info.creationInstance ?? null;
  if (label !== null && (typeof label !== "string" || !/^[a-f0-9]{32}$/.test(label)))
    throw Error("无法核对本机创作服务。");
  if (instance !== undefined && instance !== label) throw new StudioChanged();
  instance = label;
  if (typeof info.provider === "string") studioProvider = info.provider;
  return info;
}

// The text-only editor never uses the creation snapshot or streaming preview.
export async function studioRule(input:string, signal:AbortSignal) {
 if(lite)throw Error("轻量版不使用本机创作服务。");
 const info=await studioStatus(signal);
 if(!instance || !info.provider || info.provider==="off")throw Error("未连接创作服务。");
 return streamCreation("",{},signal,()=>{},undefined,input);
}
async function streamCreation(
  text: string,
  world: object,
  signal: AbortSignal,
  progress: (n: number, h: string, preview: string) => void,
  audio?: string,
  rule?: string,
) {
  // No request body on the preflight. The Python handler also checks the
  // header if a restart happens between this check and the POST.
  if (observing && !rule) await studioStatus(signal);
  signal.throwIfAborted();
  const r = await fetch(rule?"/law":"/imagine", {
    method: "POST",
    headers: {
      "X-Genesis": "world-v1",
      "Content-Type": "application/json",
      ...(instance ? { "X-Guji-Instance": instance } : {}),
    },
    signal,
    body: JSON.stringify(rule?{rule}:{ text, world, audio }),
    ...(rule && {cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"} as const),
  });
  if (r.status === 409) throw new StudioChanged();
  if (!r.ok || !r.body)
    throw Error(
      r.status === 429
        ? "另一项创作还没完成，请稍后重试。"
        : r.status === 413
          ? "这次内容过长，请分两步描述。"
          : "没有连接到本机创作服务。",
    );
  let buffer = "",
    full = "",
    done = false;
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (!done) {
      const item = await reader.read();
      if (item.done) break;
      buffer += item.value;
      if(rule && buffer.length>64000)throw Error("法则建议过长。");
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const s of lines) {
        if (!s) continue;
        const event = JSON.parse(s);
        if (event.error) throw Error(event.error);
        if (event.delta) full += event.delta;
        if (rule && full.length>16000)throw Error("法则建议过长。");
        if (event.done) {
          done = true;
          full = event.final || full;
          break;
        }
      }
      const heard = full.match(/^heard[: ]+([^\n]+)\n/im)?.[1] || "";
      const preview =
        full.match(/^@@asset .*?"title"\s*:\s*"([^"]+)"/m)?.[1] ||
        full.match(/^@@rule .*?"title"\s*:\s*"([^"]+)"/m)?.[1] ||
        "";
      progress(full.length, heard, preview);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (!done) throw Error("生成中断，上一版仍在。");
  return full;
}
export async function hear(audio: string, signal: AbortSignal) {
  if (lite || !audio || audio.length > 512000) return "";
  try {
    const body = Uint8Array.from(atob(audio), (x) => x.charCodeAt(0));
    const res = await fetch("/voice", {
      method: "POST",
      headers: {
        "X-Genesis": "world-v1",
        "Content-Type": "application/octet-stream",
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(1750)]),
      body,
    });
    return res.ok ? String((await res.json()).heard || "").trim() : "";
  } catch {
    return "";
  }
}
