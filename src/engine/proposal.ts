// Decode untrusted proposals without selecting a provider or changing a world.
import { compileBlueprint } from "./living/body-plan";
import type { Blueprint } from "./living/blueprint";
import { coaching } from "./english";
import { clean } from "./properties";
import type { Change, Work } from "./types";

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
  out.proposal = {};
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
