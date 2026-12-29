import { permitted } from "../bridge/browserAI";
import { lite } from "../edition";
import { dropDrafts, preloadArt } from "../art/figures";
import { prepare } from "./revisions";
import { designs, installDesigns } from "../collection";
import { capacity } from "./library";
import { PositionLocked } from "./position";
import { hasChinese } from "./english";
import { shortForm } from "../bridge/english";
import { quick } from "../bridge/fast";
import { browserTurn, hear, requestRaw, parse } from "../bridge/protocol";
import { edit, inspectWork } from "./changes";
import { reuse } from "./recipes";
import { compileLaws } from "../bridge/runner";
import { type Entity, type ReplyTo, type Work, type World, one } from "./types";

import type { Game } from "./game";
export type Task = {
  text: string;
  connectionId?: number;
  audio?: string;
  voice: boolean;
  keepClip?: boolean;
  selected?: string;
  direct?: boolean;
  heard?: string;
  length: number;
  label: string;
  start: number;
  abort: AbortController;
  work?: Work;
  replyTo?: ReplyTo;
  removal?: { names: string[]; proceed: () => void };
};
export class CreationQueue {
  constructor(private game: Game) {}
  private shortcuts(text: string, job: Task): boolean {
    const result = quick(this.game.w, this.game.library, text, job.selected);
    if (!result) return false;
    if (typeof result === "string") {
      switch (result) {
        case "pause":
          this.game.pause();
          break;
        case "play":
          this.game.play();
          break;
        case "faster":
          this.game.play(this.game.playing === 1 ? 5 : 20);
          break;
        case "slower":
          this.game.play(this.game.playing === 20 ? 5 : 1);
          break;
        case "undo":
          this.game.undo();
          break;
        case "tomorrow":
          this.game.tomorrow();
          break;
      }
      return true;
    }
    if (
      result.species.length ||
      result.ops.some(
        (op) => op.op === "create" && (this.game.library[op.kind!]?.source || designs.has(op.kind!)),
      )
    )
      return false;
    result.coach = shortForm(result, this.game.w, this.game.library, text);
    result.via = "本机即时";
    result.origin = job.voice ? "voice" : "typed";
    this.game.commit(result, text, this.game.library, true, job.keepClip ? job.audio : undefined);
    return true;
  }
  enqueue = (
    text: string,
    audio?: string,
    direct = false,
    work?: Work,
    replyTo?: ReplyTo,
    source?: { connectionId?: number; dictated?: boolean },
  ) => {
    // Replies must reach the model, even if the answer matches a local shortcut.
    if (replyTo) direct = true;
    if (this.game.repair.running) return this.game.toast("请先结束修复。");
    text = text.trim();
    if (!text && !audio) return;
    if (!work && !audio && hasChinese(text)) {
      if (lite) return this.game.toast("试试英文短句，点「指令」可以选例句。");
      this.game.translate(text);
      return;
    }
    if (text.length > 12000) {
      this.game.warn("一次最多 12,000 个字符，这段话已保留。");
      return;
    }
    if (this.game.queue.length >= 6) {
      this.game.warn("还有 6 项创作在等候。请等一项完成再发。");
      return;
    }
    if (this.game.switching) {
      this.game.toast("正在切换世界。");
      return;
    }
    this.game.error = "";
    this.game.failed = undefined;
    if (!work && !audio && !source?.dictated) this.game.retain("");
    const job: Task = {
      text,
      connectionId: source?.connectionId,
      voice: !!audio || !!source?.dictated,
      audio,
      keepClip: this.game.keepVoice,
      direct,
      work,
      replyTo,
      selected: replyTo ? replyTo.selected : this.game.selected,
      start: 0,
      length: 0,
      label: "排队中",
      abort: new AbortController(),
    };
    try {
      const previous = this.game.note;
      if (!direct && !work && !audio && this.shortcuts(text, job)) {
        // Keep specific feedback from shortcuts such as undo.
        if (!job.voice && this.game.note === previous && !this.game.error)
          this.game.toast("已发送", text);
        if (!this.game.replyTo && !job.voice) this.game.draftText("");
        return;
      }
      const waiting = this.game.active || this.game.queue.length;
      this.game.queue.push(job);
      if (!job.voice && !work) this.game.toast(waiting ? "已排队" : "已发送", text);
      // A spoken command owns no part of the keyboard draft.
      if (!this.game.replyTo || replyTo === this.game.replyTo) {
        this.game.replyTo = undefined;
        if (!job.voice) this.game.draftText("");
      }
      if (audio && !direct && this.game.active) {
        // Let short spoken cues overtake slow creative work without submitting new generations.
        void hear(audio, job.abort.signal).then((heard) => {
          if (!heard || job.abort.signal.aborted || !this.game.queue.includes(job)) return;
          try {
            if (this.shortcuts(heard, job)) this.game.queue = this.game.queue.filter((q) => q !== job);
            else job.heard = heard;
            this.game.notify();
          } catch (err) {
            this.game.warn(String(err));
          }
        });
      }
      void this.drain();
    } catch (e) {
      this.game.warn(String(e));
    }
  };
  retry = (editOnly = false) => {
    const j = this.game.failed;
    if (!j) return;
    this.game.dismiss();
    this.game.retain("");
    if (editOnly) {
      this.game.replyTo = j.replyTo;
      this.game.draftText(j.text || j.heard || "");
      return;
    }
    this.enqueue(j.text, j.audio, true, j.work, j.replyTo);
  };
  private async confirmRemoval(job: Task, source: World, work: Work) {
    if (!job.replyTo) return;
    const names: string[] = [];
    for (const op of work.ops) {
      if (op.op === "remove") {
        const target = one(source, op.id);
        if (!target) throw Error("要移除的对象已变动，请重新确认。");
        names.push(target.name);
      }
      if (op.op === "cancel") {
        const p = source.programs?.find((q) => q.id === op.id);
        if (!p) throw Error("指令或关系已变化，请重新确认。");
        names.push((p.kind === "task" ? "指令 · " : "关系 · ") + p.name);
      }
      if (op.op === "forget") {
        const law = source.laws.find((l) => l.id === op.id);
        if (!law) throw Error("要移除的法则已变动，请重新确认。");
        names.push("法则 · " + law.title);
      }
    }
    if (!names.length) return;
    const slots = capacity(source);
    const freeingSpace =
      /\b(room|space|slots?|full|limit|capacity)\b/i.test(job.replyTo.answer) ||
      ((slots.total === slots.maxTotal || slots.custom === slots.maxCustom) &&
        !/\b(remove|delete|forget)\b/i.test(job.replyTo.original));
    if (
      freeingSpace &&
      !work.laws.length &&
      !work.ops.some((op) => op.op === "create" || op.op === "revise")
    )
      throw Error("咕叽还没准备好新造物，旧的已保留。请重试或补充说明。");

    const signal = job.abort.signal;
    await new Promise<void>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      job.removal = {
        names,
        proceed: () => {
          signal.removeEventListener("abort", abort);
          job.removal = undefined;
          resolve();
        },
      };
      job.label = "等待确认移除";
      this.game.notify();
    });
    signal.throwIfAborted();
  }
  private async drain() {
    if (this.game.active || !this.game.queue.length) return;
    const j = (this.game.active = this.game.queue.shift()!);
    j.start = performance.now();
    const signal = j.abort.signal;
    const status = (label: string) => {
      j.label = label;
      this.game.notify();
    };
    let controller: AbortController | undefined;
    let raw = "";
    let source: World | undefined;
    try {
      if (j.audio && !j.direct) {
        status("正在听你说");
        j.heard = j.heard || (await hear(j.audio, signal));
        signal.throwIfAborted();
        if (j.heard && this.shortcuts(j.heard, j)) return;
      }
      status("咕叽在想");
      let work =
        j.work ||
        (!j.direct &&
          (!j.audio || j.heard) &&
          quick(this.game.w, this.game.library, j.heard || j.text, j.selected));
      const snapshot = structuredClone(this.game.w);
      const modeling = !work || typeof work === "string";
      if (!work || typeof work === "string") {
        if (lite && !permitted(j.connectionId)) {
          if (!j.voice && !this.game.draft) this.game.draftText(j.text);
          this.game.toast("试试「指令」里的例句，或点星光配置 AI 自由创作。");
          return;
        }
        if (!j.voice) this.game.retain(j.text, j.replyTo);
        source = snapshot;
        const marks: [number, number][] = [];
        raw = lite
          ? await browserTurn(
              j.connectionId!,
              snapshot,
              this.game.library,
              j.text,
              j.selected,
              signal,
              j.replyTo,
            )
          : await requestRaw(
              snapshot,
              this.game.library,
              j.text,
              j.selected,
              j.audio,
              signal,
              (n, h, p) => {
                j.length = n;
                const stamp = Math.round(performance.now() - j.start);
                if (n && (!marks.length || stamp - marks.at(-1)![0] >= 150)) marks.push([stamp, n]);
                if (marks.length > 144) marks.splice(1, 1);
                if (h) j.heard = h;
                status(p ? "正在创造 · " + p : n ? "正在描绘" : "咕叽在想");
              },
              this.game.recipes,
              undefined,
              j.replyTo,
            );
        signal.throwIfAborted();
        work = parse(raw);
        if (lite) work.heard = undefined;
        work.progress = marks;
      }

      j.heard = work.heard || j.heard;
      const title = (j.audio ? work.heard || j.heard : j.text) || "语音创作";
      if (!j.work && hasChinese(title)) {
        this.game.retain("");
        this.game.replyTo = j.replyTo;
        this.game.translate(title);
        return;
      }
      if (j.audio && !work.heard && !j.heard) throw Error("没有听清原话，世界保持不变。请再说一次。");
      work.origin = j.work ? "control" : j.voice ? "voice" : "typed";
      if (!modeling) {
        await installDesigns(work, this.game.library, snapshot);
        signal.throwIfAborted();
      }
      prepare(snapshot, this.game.library, work, j.selected, j.replyTo?.original || title);
      reuse(this.game.w, work, this.game.recipes);
      signal.throwIfAborted();
      const lib = inspectWork(work, this.game.library);
      if (!work.coach && !modeling && !j.work) work.coach = shortForm(work, this.game.w, lib, title);
      status("检查新世界");
      const preview = structuredClone(this.game.w);
      const ids = edit(preview, lib, work, title);
      const types = work.laws.map((l) => l.id);
      const checkedLaws = types.concat(
        work.ops.flatMap((op) => (op.op === "forget" && op.id ? [op.id] : [])),
      );
      const same = (a?: Entity, b?: Entity) =>
        a?.kind === b?.kind && a?.visual === b?.visual && a?.name === b?.name && a?.born === b?.born;
      const validate = () => {
        for (const op of work.ops) {
          if (op.control) {
            const paths = [op.control.to, ...(op.control.when || []).map((c) => c.read)];
            for (const path of paths) {
              const id = path.split(".")[0];
              if (id !== "sky" && !same(one(snapshot, id), one(this.game.w, id)))
                throw Error("因果关系的对象已经改变。");
            }
          }
          const before = one(snapshot, op.id),
            after = one(this.game.w, op.id);
          if (!before) continue;
          if (
            !same(before, after) ||
            (this.game.w.history.some(
              (t) => t.no > snapshot.serial && t.source === "player" && t.actors.includes(before.id),
            ) &&
              (op.op === "remove" || op.x != null || op.z != null || op.op === "move")) ||
            Object.keys(op.data || {}).some(
              (k) => after?.data[k] !== before.data[k] && k !== "energy" && k !== "hunger",
            )
          )
            throw Error("目标刚刚改变了，已保留最新状态。请按新状态再试。");
        }
        if (
          work.ops.some(
            (op) =>
              op.op === "env" &&
              !!op.data &&
              Object.keys(op.data).some(
                (k) =>
                  k !== "hour" &&
                  k !== "duration" &&
                  snapshot.env[k as keyof typeof snapshot.env] !==
                    this.game.w.env[k as keyof typeof snapshot.env],
              ),
          ) &&
          this.game.w.history.some(
            (t) => t.no > snapshot.serial && t.source === "player" && t.no === this.game.w.envCause,
          )
        )
          throw Error("天气刚刚改过了，已保留最新设置。");
        if (
          checkedLaws.some(
            (id) =>
              snapshot.laws.find((l) => l.id === id)?.code !==
              this.game.w.laws.find((l) => l.id === id)?.code,
          )
        )
          throw Error("同一条法则刚被改过。请再说一次。");
      };
      validate();
      if (
        j.replyTo &&
        work.ops.some((op) => op.op === "remove" || op.op === "forget" || op.op === "cancel")
      ) {
        await this.confirmRemoval(j, snapshot, work);
        validate();
        status("检查新世界");
      }
      controller = new AbortController();
      const artSignal = AbortSignal.any([signal, controller.signal]);
      await Promise.all([
        preloadArt(
          lib,
          preview,
          ids.filter(
            (id) => !one(this.game.w, id) || one(preview, id)?.visual !== one(this.game.w, id)?.visual,
          ),
          artSignal,
        ),
        compileLaws(
          preview,
          preview.laws.filter((l) => types.includes(l.id)),
          artSignal,
        ),
      ]);
      signal.throwIfAborted();
      validate();
      if (modeling && !work.ops.length && !work.laws.length && !work.species.length)
        work.replyOnly = { selected: j.selected, original: j.replyTo?.original };
      work.via = modeling ? "AI 创作" : "本机复用";
      work.seconds = (performance.now() - j.start) / 1000;
      this.game.commit(work, title, lib, true, j.keepClip ? j.audio : undefined);
      if (this.game.atHome) dropDrafts();
      if (modeling) {
        this.game.retain("");
        this.game.repair.resolveMatching(title, j.selected);
      }
      if (work.species.length && modeling)
        this.game.toast("已加入造物库 · " + work.species.map((s) => s.title).join("、"));
      else if (j.work && work.laws.length && this.game.speed) this.game.toast("已添加 · " + work.cn);
    } catch (e) {
      controller?.abort();
      dropDrafts();
      if (!signal.aborted) {
        if (e instanceof PositionLocked) {
          this.game.replyTo = j.replyTo;
          this.game.failed = undefined;
          if (!j.voice) this.game.draftText(j.text);
          this.game.warn(e.message);
          return;
        }
        this.game.failed = j;
        if (!j.voice) this.game.retain(j.text, j.replyTo);
        const reason = (e instanceof Error ? e.message : String(e)).slice(0, 225);
        const words = (j.audio ? j.heard : j.text)?.trim();
        if (lite && !j.work && !j.voice && !this.game.draft) {
          this.game.draftText(j.text);
          this.game.replyTo = j.replyTo;
        }
        if (!lite && !j.replyTo && raw && words && !hasChinese(words))
          this.game.repair.keep(raw, words, reason, j.selected, j.audio, source, j.keepClip);
        else this.game.warn(reason);
      }
    } finally {
      if (this.game.active === j) this.game.active = undefined;
      this.game.notify();
      if (this.game.queue.length) setTimeout(() => void this.drain(), signal.aborted ? 850 : 80);
    }
  }
  cancel = (j: Task) => {
    if (this.game.active === j) this.game.retain("");
    if (j.removal && !this.game.draft && !this.game.replyTo) this.game.replyTo = j.replyTo;
    j.abort.abort();
    this.game.queue = this.game.queue.filter((i) => i !== j);
    this.game.toast("已取消这次创作。");
  };
  abortAll = () => {
    this.game.active?.abort.abort();
    this.game.queue.forEach((j) => j.abort.abort());
    this.game.queue = [];
  };
}
