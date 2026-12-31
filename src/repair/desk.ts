import { lite } from "../edition";
import { destructive, intent, Refused } from "../engine/intent";
import { notice } from "./explain";
import type { Game } from "../engine/game";
import { hash, one, visual, type Law, type World } from "../engine/types";
import { message, type Issue, type Receipt, type Draft, type FailedFrame } from "./types";

// Only changes to referenced identities invalidate an unfinished draft. Natural
// movement, the passage of time and unrelated births do not change the guard.
function version(w: World, draft: Pick<Draft, "raw" | "selected" | "request">) {
  const ids = new Set([...draft.raw.matchAll(/["']([a-zA-Z][\w-]{0,56})["']/g)].map((m) => m[1]));
  if (draft.selected) ids.add(draft.selected);
  const words = draft.request.toLowerCase();
  const named = w.entities.filter(
    (e) => ids.has(e.id) || ids.has(e.name) || words.includes(e.name.toLowerCase()),
  );
  return hash(
    JSON.stringify([
      w.seed,
      named.map((e) => [e.id, e.name, e.born, e.role, visual(e), e.movable !== false]),
      w.laws.filter((l) => ids.has(l.id)).map((l) => [l.id, l.created, l.code]),
    ]),
  );
}
export class RepairDesk {
  notice?: Issue;
  issue?: Issue;
  receipt?: Receipt;
  status = "";
  symptom = "";
  private job?: AbortController;
  private faults = new Map<string, Issue>();
  constructor(private g: Game) {}
  get running() {
    return !!this.job;
  }
  private show(issue: Issue, summary?: string) {
    this.notice = issue;
    this.g.error = summary || notice(issue);
    this.g.notify();
  }
  keep(
    raw: string,
    request: string,
    error: string,
    selected: string | undefined,
    pcm: string | undefined,
    source = this.g.w,
    keepClip = true,
    summary?: string,
  ) {
    const recording = keepClip ? this.g.newRecording(pcm) : undefined;
    const d: Draft = {
      kind: "draft",
      id: crypto.randomUUID(),
      selected,
      request,
      raw,
      error,
      voice: !!pcm,
      recording: recording?.key,
      stamp: version(source, { raw, selected, request }),
    };
    this.g.book.unfinished = [d, ...this.others(request, selected)].slice(0, 3);
    this.g.persist({ recording });
    this.show(d, summary);
  }
  canRepair(request: string, selected?: string) {
    try {
      const scope = intent(this.g.w, this.g.library, request, selected);
      return scope.kind !== "chat" && !(scope.kind === "single" && destructive(scope.change));
    } catch (error) {
      // A law may have changed the target since the last clarification.
      if (error instanceof Refused) return false;
      throw error;
    }
  }
  absent(item: World["archive"][number]) {
    if (!item.replyOnly || this.g.w.archive.at(-1) !== item) return;
    const selected = item.replyOnly.selected;
    const raw = "@@reply " + JSON.stringify({ en: item.answer, cn: item.cn }) + "\n@@world\n[]";
    const request = item.request;
    this.open({
      kind: "draft",
      id: crypto.randomUUID(),
      request,
      raw,
      selected,
      voice: item.origin === "voice",
      recording: item.recording,
      error: "上次只有文字回复。若你原本想创造东西，可以按原话修复。",
      stamp: version(this.g.w, { raw, request, selected }),
    });
  }
  private others(request: string, selected?: string) {
    return (this.g.book.unfinished ?? []).filter(
      (d) => d.request !== request || d.selected !== selected,
    );
  }
  resolveMatching(request: string, selected?: string) {
    const drafts = this.g.book.unfinished;
    if (!drafts?.length) return;
    const next = this.others(request, selected);
    if (next.length === drafts.length) return;
    this.g.book.unfinished = next;
    if (this.notice?.kind === "draft" && !next.includes(this.notice)) this.g.dismiss();
    this.g.persist();
  }
  discard(d: Draft) {
    if (this.g.draft === d.request) this.g.draftText("");
    if (this.g.failed?.text === d.request || this.g.failed?.heard === d.request) {
      this.g.failed = undefined;
      this.g.retain("");
    }
    this.resolveMatching(d.request, d.selected);
    this.g.notify();
  }
  lawFailure = (l: Law) => {
    // Take diagnostic state only on a real failure, before the clock advances.
    const issue: Issue = {
      kind: "law",
      id: l.id,
      name: l.title,
      request: l.request || l.en,
      error: "已暂停「" + l.title + "」 · " + l.warning,
      replay: structuredClone({ ...this.g.w, history: [], archive: [] }),
    };
    this.faults.set("law/" + l.id, issue);
    this.show(issue);
  };
  artFailure(id: string, error: string, frame?: FailedFrame) {
    const issue = this.art(id);
    if (!issue) return;
    const problem = { ...issue, error, frame };
    this.faults.set("art/" + id, problem);
    this.show(problem);
  }
  private art(id: string) {
    const e = one(this.g.w, id);
    if (!e || !this.g.library[visual(e)]?.source) return;
    const command = this.g.w.history.findLast((t) => t.source === "player" && t.actors.includes(id));
    return {
      kind: "art" as const,
      version: visual(e),
      id,
      name: e.name,
      request: command?.why || this.g.library[visual(e)].desc || e.name,
      error: "",
    };
  }
  target(kind: "law" | "art", id: string) {
    const old = this.faults.get(kind + "/" + id);
    if (kind === "law") {
      const l = this.g.w.laws.find((q) => q.id === id);
      if (!l) return;
      if (
        l.warning &&
        old?.kind === "law" &&
        old.replay?.laws.some((q) => q.id === id && l.code === q.code)
      )
        return this.open(old);
      this.open({ kind: "law", id, name: l.title, request: l.request || l.en, error: l.warning || "" });
    } else {
      const art = this.art(id);
      this.open(old?.kind === "art" && old.version === art?.version ? old : art);
    }
  }
  open = (issue?: Issue) => {
    if (!issue || this.running) return;
    if (issue.kind === "draft" && !this.canRepair(issue.request, issue.selected))
      return this.g.toast("请重新说清楚要做的事，小岛没有改动。");

    if (this.g.recording) return this.g.toast("请先结束录音。");
    if (this.g.active || this.g.queue.length || this.g.switching)
      return this.g.toast("请先等当前创作完成。");
    this.issue = issue;
    this.receipt = undefined;
    this.symptom = "";
    this.status = "";
    this.g.notify();
  };
  close = () => {
    const wasRunning = this.running;
    this.job?.abort();
    this.job = undefined;
    this.issue = undefined;
    this.receipt = undefined;
    this.status = "";
    this.symptom = "";
    if (wasRunning) this.g.toast("已取消修复，世界没有改动。");
    this.g.notify();
  };
  reset() {
    this.close();
    this.faults.clear();
    this.notice = undefined;
  }
  get stale() {
    const i = this.issue;
    if (!i) return false;
    if (i.kind === "draft") return i.stamp !== version(this.g.w, i);
    if (i.kind === "art") return this.art(i.id)?.version !== i.version;
    return !this.g.w.laws.some((l) => l.id === i.id);
  }
  start = async () => {
    if (lite) return;
    const issue = this.issue,
      g = this.g;
    if (
      !issue ||
      this.job ||
      this.receipt?.applied ||
      this.stale ||
      g.active ||
      g.queue.length ||
      g.switching ||
      g.recording
    )
      return;
    const job = (this.job = new AbortController()),
      world = g.w;
    const receipt = (this.receipt = { model: false, headline: "", details: [] } as Receipt);
    const update = (label: string) => {
      if (this.job === job) {
        this.status = label;
        g.notify();
      }
    };
    update("准备本机副本");
    try {
      const { repair } = await import("./repair");
      job.signal.throwIfAborted();
      const patch = await repair(g, issue, this.symptom.trim(), job.signal, receipt, update);
      job.signal.throwIfAborted();
      if (!patch) return;
      if (g.w !== world || this.issue !== issue || this.stale)
        throw Error("原世界已经变化，修复没有应用。");
      const pending = g.book.unfinished;
      if (issue.kind === "draft") g.book.unfinished = pending?.filter((d) => d.id !== issue.id);
      try {
        g.commit(
          patch.work,
          issue.request,
          patch.library,
          issue.kind === "draft",
          undefined,
          issue.kind === "draft" ? issue.recording : undefined,
        );
      } catch (e) {
        g.book.unfinished = pending;
        throw e;
      }
      if (issue.kind === "draft") {
        if (!g.draft || g.draft === issue.request) g.retain("");
        if (g.draft === issue.request) g.draft = "";
      }
      this.faults.delete(issue.kind + "/" + issue.id);
      g.failed = undefined;
      this.notice = undefined;
      receipt.applied = true;
      receipt.headline = receipt.model ? "复验通过，已应用" : "本机修复通过，已应用";
    } catch (e) {
      if (job.signal.aborted) return;
      receipt.headline = "修复未通过，世界没有改动";
      receipt.details.push(message(e));
    } finally {
      if (this.job === job) {
        this.job = undefined;
        this.status = "";
        g.notify();
      }
    }
  };
}
