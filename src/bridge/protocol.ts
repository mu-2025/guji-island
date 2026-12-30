import { compileBlueprint } from "../engine/living/body-plan";
import type { Blueprint } from "../engine/living/blueprint";
import { complete } from "./browserAI";
import { lite } from "../edition";
import { coaching } from "../engine/english";
import { clean } from "../engine/changes";
import { capacity, native } from "../engine/library";
import { describe } from "../engine/rules";
import {
  type Change,
  clock,
  dayNo,
  isNight,
  type Library,
  type Recipe,
  type ReplyTo,
  sky,
  type Work,
  type World,
} from "../engine/types";
export function blank(en: string, cn: string, ops: Change[] = []): Work {
  return { en, cn, ops, laws: [], species: [] };
}
const decode = (src: string) => {
  try {
    return JSON.parse(src.trim());
  } catch {
    try {
      return JSON.parse(
        src
          .trim()
          .replace(/,\s*([\]}])/g, "$1")
          .replace(/([:,\[]\s*)\.(\d)/g, "$10.$2"),
      );
    } catch {
      throw Error("有一处创作数据不完整。可重试或分步描述。");
    }
  }
};
// Coaching is optional. Never relax the asset, law or operation parsers for it.
function decodeReply(payload: string) {
  try {
    return decode(payload);
  } catch (err) {
    const start = /,\s*"coach"\s*:/.exec(payload);
    if (!start) throw err;
    // Accept only valid completed top-level lines ahead of a malformed coaching tail.
    const required = JSON.parse(payload.slice(0, start.index) + "}");
    if (!required.en || typeof required.en !== "string" || typeof required.cn !== "string") throw err;
    const tail = payload
      .slice(start.index)
      .replace(
        /(\{\s*"text"\s*:\s*"(?:[^"\\]|\\.)*"\s*,\s*)("(?:[^"\\]|\\.)*")(\s*\})/g,
        '$1"meaning":$2$3',
      );
    try {
      const repaired = JSON.parse(payload.slice(0, start.index) + tail);
      return { ...required, coach: repaired.coach };
    } catch {
      return required;
    }
  }
}
export function parse(text: string): Work {
  const lines = text
    .trim()
    .replace(/\r/g, "")
    .replace(/^```\w*|\s*```$/g, "")
    .trim()
    .split("\n");
  const out = blank("", "");
  const plans: Blueprint[] = [];
  let world = false;
  let onlyBlueprints = true;
  for (let i = 0; i < lines.length;) {
    const line = lines[i++].trim();
    if (/^heard\b/i.test(line)) {
      out.heard = line.replace(/^heard[:\s]*/i, "").trim();
      continue;
    }
    if (!line || line.startsWith("```")) continue;
    const [type] = line.split(/\s+/);
    if (!type.startsWith("@@")) continue;
    if (type !== "@@blueprint" && type !== "@@world") onlyBlueprints = false;
    const payload = line.slice(type.length).trim();
    if (type === "@@world") {
      const obj = decode([payload, ...lines.slice(i)].join("\n").replace(/\s*```\s*$/, ""));
      out.ops = Array.isArray(obj) ? obj : obj.ops || obj.changes;
      world = true;
      break;
    }
    const meta = type === "@@reply" ? decodeReply(payload) : decode(payload);
    if (type === "@@reply") {
      out.coach = coaching(meta.coach);
      out.en = clean(meta.en, 500);
      out.cn = clean(meta.cn, 330);
      continue;
    }
    if (type === "@@blueprint") {
      plans.push(meta);
      continue;
    }
    if (type === "@@reuse") {
      (out.uses ??= []).push(meta);
      continue;
    }
    let end = i;
    while (end < lines.length && !/^\s*@@/.test(lines[end])) end++;
    const code = lines
      .slice(i, end)
      .join("\n")
      .trim()
      .replace(/^```[a-z]*\s*|\s*```$/gi, "");
    if (type === "@@revise") (out.revisions ??= []).push({ ...meta, source: code });
    else if (type === "@@asset") out.species.push({ ...meta, source: code });
    else if (type === "@@rule") out.laws.push({ ...meta, code });
    else throw Error("不支持的创作格式。");
    i = end;
  }
  // Placements and movement can be declared on the instance as well as the
  // blueprint. Resolve the body only after the operations have arrived.
  for (const b of plans) out.species.push(compileBlueprint(b, Array.isArray(out.ops) ? out.ops : []));
  // Only supply the missing spoken acknowledgement for complete, create-only
  // blueprints. Never infer a missing operation, repair code or accept an edit here.
  if (
    !out.en &&
    onlyBlueprints &&
    world &&
    out.species.length &&
    Array.isArray(out.ops) &&
    out.ops.length &&
    out.ops.every((op) => op?.op === "create" && out.species.some((s) => s.kind === op.kind)) &&
    out.species.every((s) => out.ops.some((op) => op.kind === s.kind))
  ) {
    out.en = "Here is your new creation!";
    out.cn = "新造物来啦！";
  }
  if (!out.en || (!world && (out.species.length || out.laws.length || out.revisions?.length)))
    throw Error("AI 的回答还不完整，请再试一次。");
  return out;
}
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .match(/[a-z]{3,}|[\u3400-\u9fff]/g)
      ?.map((x) => x.replace(/s$/, "")) || [],
  );
export function context(
  w: World,
  lib: Library,
  selected?: string,
  request = "",
  recipes: Recipe[] = [],
) {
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
    const { base, d, ...visible } = describe(e);
    return {
      ...visible,
      x: +e.x.toFixed(4),
      z: +e.z.toFixed(4),
      visual: e.visual,
      d: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, round(v)])),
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
  const editableModels = [];
  let budget = 30000;
  const seen = new Set<string>();
  for (const e of custom.reverse().sort((a, b) => weight(b) - weight(a))) {
    const s = lib[e.visual ?? e.kind];
    if (seen.has(s.kind) || !s.source || (s.source.length > budget && e.id !== selected)) continue;
    if (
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
      targets: custom.filter((q) => (q.visual ?? q.kind) === s.kind).map((q) => q.id),
      version: s.kind,
      source: s.source,
    });
    if (editableModels.length >= 3 || budget < 1) break;
  }
  return {
    editableModels,
    capacity: capacity(w),
    name: w.name,
    mode: w.mode,
    day: dayNo(w.minute),
    now: w.minute,
    time: clock(w.minute),
    night: isNight(w.minute),
    ...sky(w),
    selected: selected || null,
    entities,
    reusable: recipes
      .filter((r) => !w.laws.some((l) => l.code === r.code))
      .map(({ code, ...r }) => r)
      .sort((a, b) => {
        const score = (s: typeof a) =>
          [...words(s.en + " " + s.title + " " + s.needs.join(" "))].filter((t) => query.has(t)).length;
        return score(b) - score(a);
      })
      .slice(0, 22),
    ecology: {
      sky: "weather cycle",
      life: "residents forage, rest and shelter",
      garden: "growth, nectar and ripening",
      travel: "wings pollinate plants and spread seeds",
      balance: "plant vigor and wild offspring lifecycle",
      enabled: w.traits,
    },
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
    recent: w.history.slice(-16),
    conversation: w.archive
      .filter((i) => i.origin !== "control")
      .slice(-5)
      .map(({ request, answer }) => ({ request, answer })),
    library,
    moreKinds: ranked.slice(36, 200).map(({ s }) => [s.kind, s.en, s.tags.slice(0, 5)]),
  };
}
// The browser edition never sends saved worlds, off-island designs, history or audio.
// Only an explicit reply quotes the associated exchange.
export async function browserTurn(
  id: number,
  w: World,
  lib: Library,
  text: string,
  selected: string | undefined,
  signal: AbortSignal,
  replyTo?: ReplyTo,
) {
  const active: Library = { ...native };
  for (const e of w.entities) {
    active[e.kind] = lib[e.kind];
    if (e.visual) active[e.visual] = lib[e.visual];
  }
  const scene = context(w, active, selected, text);
  return complete(
    id,
    text,
    { ...scene, name: undefined, conversation: [], recent: [], replyTo },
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
) {
  if (lite) throw Error("轻量版不连接 AI 服务。");
  const query = replyTo ? [replyTo.original, replyTo.answer, text].join(" ") : text;
  const scene = context(w, lib, selected, repair ? String(repair.original) : query, recipes);
  if (repair) {
    scene.conversation = [];
    scene.recent = [];
    if (repair.kind === "art")
      scene.editableModels = scene.editableModels.filter(
        (item) => selected && item.targets.includes(selected),
      );
  }
  return streamCreation(text, { ...scene, repair, replyTo }, signal, progress, audio);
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

async function streamCreation(
  text: string,
  world: object,
  signal: AbortSignal,
  progress: (n: number, h: string, preview: string) => void,
  audio?: string,
) {
  const r = await fetch("/imagine", {
    method: "POST",
    headers: { "X-Genesis": "world-v1", "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({ text, world, audio }),
  });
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
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const s of lines) {
        if (!s) continue;
        const event = JSON.parse(s);
        if (event.error) throw Error(event.error);
        if (event.delta) full += event.delta;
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
