import { parse } from "../engine/proposal";
import { checkAnswer, checkWrites, destructive, intent, Refused } from "../engine/intent";
import { edit, inspectWork } from "../engine/changes";
import { prepare } from "../engine/revisions";
import { reuse } from "../engine/recipes";
import { attach } from "../engine/rules";
import type { Game } from "../engine/game";
import { one, visual, type Work } from "../engine/types";
import type { Issue, Trial } from "./types";

// Recover unquoted JSON keys only on the protocol's metadata lines and the final JSON.
// Never rewrite generated JS, string values or the player's quoted speech.
export function decodeDraft(raw: string) {
  try {
    return parse(raw);
  } catch (original) {
    let tail = false;
    const fixed = raw
      .split("\n")
      .map((line) => {
        if (/^\s*@@world\b/.test(line)) tail = true;
        if (!tail && !/^\s*@@(asset|rule|reply|reuse|revise)\b/.test(line)) return line;
        return line.replace(/"(?:\\.|[^"\\])*"|([,{]\s*)([a-zA-Z][\w-]*)(?=\s*:)/g, (s, prefix, key) =>
          prefix ? prefix + JSON.stringify(key) : s,
        );
      })
      .join("\n");
    if (fixed === raw) throw original;
    return parse(fixed);
  }
}

function scope(g: Game, issue: Issue, work: Work, original?: Work) {
  if (!Array.isArray(work.ops)) throw Error("缺少可执行的创作内容。");
  if (work.uses?.length && issue.kind !== "draft") throw Error("只允许修改选中的作品。");
  if (issue.kind === "law") {
    const law = g.w.laws.find((l) => l.id === issue.id)!;
    if (
      work.laws.length !== 1 ||
      work.laws[0].id !== issue.id ||
      work.ops.length ||
      work.species.length ||
      work.revisions?.length
    )
      throw Error("修复涉及其他作品，已拦下。");
    if (work.laws[0].code.trim() === law.code.trim()) throw Error("没有收到新的法则。");
    if (!law.on && !law.warning) work.keepPaused = law.id;
    if (law.cues?.length) work.laws[0].cues = law.cues;
    return;
  }
  if (issue.kind === "art") {
    if (
      work.revisions?.length !== 1 ||
      work.revisions[0].id !== issue.id ||
      work.ops.length ||
      work.species.length ||
      work.laws.length
    )
      throw Error("修复超出了所选造物的范围。");
    const current = one(g.w, issue.id)!;
    if (work.revisions[0].source.trim() === g.library[visual(current)].source?.trim())
      throw Error("没有收到新的造型。");
    return;
  }
  // An invalid reply is not permission to erase, disable or move unrelated content.
  const ops = Array.isArray(original?.ops) ? original.ops : [];
  const targets = new Set(
    [issue.selected, ...ops.map((o) => o?.id), ...(original?.revisions || []).map((r) => r.id)].filter(
      Boolean,
    ),
  );
  const permits = (id?: string) =>
    !!id &&
    (targets.has(id) ||
      g.w.entities.some(
        (e) => e.id === id && issue.request.toLowerCase().includes(e.name.toLowerCase()),
      ));
  for (const op of work.ops) {
    if (["forget", "remove", "enable", "signal"].includes(op.op)) {
      if (!ops.some((o) => o?.op === op.op && o.id === op.id && o.on === op.on))
        throw Error("不能在修复时移除或切换其他内容。");
    } else if (op.op === "env") {
      if (!ops.some((o) => o?.op === "env")) throw Error("不能在修复时改动其他环境设置。");
    } else if (op.op !== "create" && one(g.w, op.id) && !permits(op.id))
      throw Error("修复涉及未选择的对象。");
  }
  const revisions = work.ops.filter((o) => o.op === "revise");
  if (revisions.some((r) => !permits(r.id))) throw Error("修复将替换不相关的造物。");
  for (const l of work.laws) {
    if (g.w.laws.some((s) => s.id === l.id) && !original?.laws.some((s) => s.id === l.id))
      throw Error("修复将替换无关的法则。");
  }
  if (original?.laws.some((a) => !work.laws.some((l) => l.id === a.id)))
    throw Error("返修漏掉了原来的法则。");
  if (original?.revisions?.some((a) => !revisions.some((l) => l.id === a.id)))
    throw Error("返修漏掉了要修改的造物。");
  if (
    ops.some((o) => o?.op === "create") &&
    !work.ops.some((o) => o?.op === "create") &&
    !revisions.length
  )
    throw Error("返修没有创建需要的对象。");
}

export function candidate(g: Game, issue: Issue, work: Work, original?: Work) {
  if (issue.kind !== "draft") scope(g, issue, work, original);
  const w = g.w;
  const selected = issue.kind === "draft" ? issue.selected : issue.kind === "art" ? issue.id : undefined;
  if (work.proposal) work.proposal.selected = selected;
  const request = issue.kind === "draft" && intent(w, g.library, issue.request, selected);
  if (request) {
    checkWrites(request, work);
    if (work.ops.some(destructive)) throw new Refused("请重新指定并确认要移除的对象。");
    checkAnswer(w, request, work);
  }
  prepare(w, g.library, work, selected, issue.request);
  if (issue.kind === "draft") scope(g, issue, work, original);
  reuse(w, work, g.recipes);
  if (request) checkWrites(request, work);
  const library = inspectWork(work, g.library);
  if (!work.ops.length && !work.laws.length) throw Error("这次没有收到能应用的修改。");
  const world = structuredClone(w);
  const ids = edit(world, library, work, issue.request);
  attach(world, library);
  const models = ids.filter((id) => {
    const e = one(world, id);
    if (!e || !library[visual(e)]?.source) return false;
    const old = one(w, id);
    return !old || visual(e) !== visual(old);
  });
  const trial: Trial = {
    world,
    library,
    rules: work.laws.map((l) => l.id),
    models,
    frame: issue.kind === "art" ? issue.frame : undefined,
    replay: issue.kind === "law" ? issue.replay : undefined,
    intent: [issue.request, ...work.laws.map((l) => l.en)].join(" "),
  };
  work.origin = issue.kind === "draft" ? (issue.voice ? "voice" : "typed") : "control";
  return { work, library, trial };
}
