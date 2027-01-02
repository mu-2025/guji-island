import { conditionsOf } from "./living/programs";
import { canPropose, requestProposal } from "../bridge/creation";
import { chosenColor, DialogueWindow, recallColor } from "./dialogue";
import { lite } from "../edition";
import { dropDrafts, preloadArt } from "../art/figures";
import { rigChecks } from "./living/blueprint";
import { prepare } from "./revisions";
import { designs, installDesigns } from "../collection";
import {
  acceptRemoval,
  checkAnswer,
  checkWrites,
  destructive,
  intent,
  keepObject,
  needsSpace,
  Refused,
  roofRequest,
  type Intent,
} from "./intent";
import { PositionLocked } from "./position";
import { hasChinese } from "./english";
import { shortForm } from "../bridge/english";
import { bindOrder, staleConfirmation } from "./outcomes";
import { command, mealCommand, playback, quick } from "../bridge/fast";
import { markStudioDisabled, StudioChanged, hear } from "../bridge/protocol";
import { blank, parse } from "./proposal";
import { checkConnection, correctedSources, verifyModels } from "../repair/automatic";
import { message, type FailedFrame } from "../repair/types";
import { edit, inspectWork } from "./changes";
import { reuse } from "./recipes";
import { compileLaws } from "../bridge/runner";
import {
  type Change,
  type Entity,
  type ReplyTo,
  type Work,
  type World,
  one,
  visible,
  visual,
} from "./types";

import type { Game } from "./game";
import { checkRoute } from "./progress";
import { FollowUp } from "./follow";
type Offer = {
  item: World["archive"][number];
  quote?: ReplyTo;
  target: Entity;
  addition: Change;
  name: string;
  selectionVersion: number;
  connectionId?: number;
};
export type Task = {
  text: string;
  connectionId?: number;
  hasConnection?: boolean;
  audio?: string;
  voice: boolean;
  keepClip?: boolean;
  selected?: string;
  selectionVersion?: number;
  selection?: Entity;
  replace?: Offer;
  direct?: boolean;
  heard?: string;
  length: number;
  label: string;
  start: number;
  abort: AbortController;
  work?: Work;
  replyTo?: ReplyTo;
  recovery?: { world: World; ids: string[]; error: string; frame: FailedFrame };
  removal?: { names: string[]; proceed: () => void };
};
export class CreationQueue {
  // Keep captured dictation off the serializable task and the creation request.
  private localClips = new WeakMap<Task, { pcm: Uint8Array; revision: number }>();
  private dictationClip(job: Task) {
    const clip = this.localClips.get(job);
    if (this.game.keepDictation && !job.abort.signal.aborted && clip?.revision === this.game.voiceRevision)
      return clip.pcm;
  }
  private recording(job: Task) {
    if (job.audio) return job.keepClip ? job.audio : undefined;
    return this.dictationClip(job);
  }
  readonly session = new DialogueWindow();
  readonly follow: FollowUp;
  private sessionVersion = 0;
  private topicVersion = 0;
  constructor(private game: Game) {
    this.follow = new FollowUp(game, this.session);
  }
  // One live capacity question, bound to the committed entry and its first
  // quote. No token in backups, the wire format or a retry draft.
  private offer?: Offer;
  clearOffer() {
    this.offer = undefined;
  }
  private cancelPendingReplies() {
    const g = this.game;
    if (g.active?.replyTo || g.active?.replace) {
      g.active.abort.abort();
      g.retain("");
    }
    g.queue = g.queue.filter((j) => {
      if (j.replyTo || j.replace) j.abort.abort();
      return !j.replyTo && !j.replace;
    });
  }
  syncConnection = (connectionId?: number) => {
    const had = this.session.sync(connectionId);
    const pending =
      !!this.offer ||
      !!this.game.replyTo ||
      !!this.game.active?.replyTo ||
      !!this.game.active?.replace ||
      this.game.queue.some((j) => j.replyTo || j.replace);
    if (!had && !pending) return;
    this.sessionVersion++;
    this.topicVersion++;
    this.clearOffer();
    this.follow.clear();
    this.cancelPendingReplies();
    if (this.game.notes) this.game.notes.pendingColor = undefined;
    if (this.game.replyTo) this.game.cancelReply();
    this.game.notify();
  };
  newTopic = () => {
    const g = this.game;
    if (g.recording || g.switching || g.atHome) return;
    this.clearOffer();
    this.follow.clear();
    if (g.notes) g.notes.pendingColor = undefined;
    this.session.reset(true);
    this.sessionVersion++;
    this.topicVersion++;
    if (g.failed?.replyTo) g.failed = undefined;
    g.replyTo = undefined;
    g.error = "";
    this.cancelPendingReplies();
    if (g.draft === acceptRemoval || g.draft === keepObject) g.draftText("");
    g.retain("");
    g.toast("已开启新话题，不再携带之前的对话。");
  };
  // Going home unmounts the composer but keeps the same Game instance.
  // End pending replies and clear the page-local session without cancelling
  // unrelated ordinary creations.
  leaveReplies = () => {
    this.game.notes?.reset();
    this.follow.clear();
    this.session.reset(false);
    this.sessionVersion++;
    const g = this.game;
    this.clearOffer();
    if (g.replyTo || g.failed?.replyTo) {
      if (g.failed?.replyTo) g.failed = undefined;
      g.error = "";
      g.cancelReply();
    }
    this.cancelPendingReplies();
  };
  bindOffer(item: Offer["item"], quote: ReplyTo) {
    if (this.offer?.item === item) this.offer.quote ??= quote;
  }
  private current(offer: Offer) {
    const g = this.game;
    return (
      g.w.archive.at(-1) === offer.item &&
      g.selectionVersion === offer.selectionVersion &&
      one(g.w, offer.target.id) === offer.target &&
      offer.target.name === offer.name &&
      needsSpace(g.w, offer.target, offer.addition) &&
      canPropose(offer.connectionId)
    );
  }
  canReplace = (quote: ReplyTo, connectionId?: number) => {
    const offer = this.offer;
    return (
      !!offer &&
      offer.quote === quote &&
      this.game.replyTo === quote &&
      connectionId === offer.connectionId &&
      this.current(offer)
    );
  };
  // Only a fresh, unrepaired turn can spend its single follow-up on a live
  // animation failure. A commit, undo, import or reload replaces the world.
  private recent = new WeakMap<World, { expires: number; connectionId?: number; ids: string[] }>();
  artFailure = (id: string, error: string, frame?: FailedFrame) => {
    const g = this.game;
    if (g.active?.recovery?.ids.includes(id)) return;
    const turn = this.recent.get(g.w);
    const actor = one(g.w, id);
    if (
      !turn ||
      !actor ||
      !turn.ids.includes(id) ||
      !frame?.modelError ||
      performance.now() > turn.expires ||
      !canPropose(turn.connectionId) ||
      g.active ||
      g.queue.length ||
      g.switching ||
      g.repair.running ||
      g.repair.issue ||
      g.recording ||
      g.atHome ||
      g.reel ||
      g.dragging ||
      g.error ||
      g.replyTo ||
      document.hidden
    )
      return g.repair.artFailure(id, error, frame);
    this.recent.delete(g.w);
    const ids = [
      id,
      ...turn.ids.filter((key) => {
        const e = one(g.w, key);
        return e && key !== id && visual(e) === visual(actor);
      }),
    ];
    g.queue.push({
      text: actor.name,
      connectionId: turn.connectionId,
      voice: false,
      start: 0,
      length: 0,
      label: "正在调整动画",
      abort: new AbortController(),
      recovery: { world: g.w, ids, error, frame },
    });
    void this.drain();
  };
  private control(result: NonNullable<ReturnType<typeof playback>> | "tomorrow") {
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
  }
  private shortcuts(text: string, job: Task): boolean {
    const quote = job.replyTo;
    const result = job.replyTo
      ? mealCommand(this.game.w, text, job.selected, quote)
      : quick(this.game.w, this.game.library, text, job.selected);
    if (!result && staleConfirmation(this.game.w, text, quote?.original)) {
      this.game.toast("请重新指定行动者和目标，旧回复不能启动行动。");
      return true;
    }
    if (!result) return false;
    if (typeof result === "string") {
      // While the world is already playing and a conversation is active, let
      // "Continue." continue the dialogue with Guji instead of a no-op play.
      if (
        result === "play" &&
        command(text) === "continue" &&
        this.game.speed !== 0 &&
        (this.session.active || job.replyTo) &&
        canPropose(job.connectionId)
      )
        return false;
      const previous = this.game.note;
      this.control(result);
      // Playback controls don't create an archived turn to show in the composer.
      if (previous === this.game.note && !this.game.error)
        this.game.toast(job.voice ? "已识别" : "已发送", text);
      return true;
    }
    if (
      result.species.length ||
      result.ops.some(
        (op) => op.op === "create" && (this.game.library[op.kind!]?.source || designs.has(op.kind!)),
      )
    )
      return false;
    result.coach ??= shortForm(result, this.game.w, this.game.library, text);
    result.via = "本机即时";
    result.origin = job.voice ? "voice" : "typed";
    if (result.ops.length === 1 && result.ops[0].op === "change" && result.ops[0].data?.color)
      result.paint = true;
    const affected = this.game.commit(result, text, this.game.library, true, this.recording(job));
    const last = this.game.w.archive.at(-1);
    if (last && last.origin !== "control" && last.status !== "failed") {
      const preserve = !job.hasConnection;
      this.session.push(last.request, last.answer, job.connectionId, preserve);
      this.session.recordPaint(this.game.w, result);
      if (!this.game.atHome && !this.game.queue.length && !job.audio)
        this.follow.track(result, affected, preserve ? this.session.connection : job.connectionId);
    }
    // A fast command can finish ahead of the job still occupying the status bar.
    if (this.game.active && this.game.active !== job && this.game.tab !== "log")
      this.game.toast(job.voice ? "已识别" : "已发送", text);
    return true;
  }
  enqueue = (
    text: string,
    audio?: string,
    direct = false,
    work?: Work,
    replyTo?: ReplyTo,
    source?: { connectionId?: number; dictated?: boolean; localClip?: Uint8Array },
  ) => {
    if (this.game.notes?.selected) {
      if (audio || work || replyTo || source?.dictated)
        return this.game.toast("请先点「这次不用」退出本机记忆。");
      return this.game.notes.respond(text, source?.connectionId);
    }
    // Keep replies on the original connection except for self-contained meal orders and stale confirmations.
    if (replyTo) direct = true;
    if (replyTo && this.game.replyTo && replyTo !== this.game.replyTo) return;
    if (this.game.repair.running) return this.game.toast("请先结束修复。");
    text = text.trim();
    if (!text && !audio) return;
    if (!work && !audio && hasChinese(text)) {
      if (lite && source?.dictated) return this.game.toast("请用英语听写，中文可以填入英语助手。");
      if (lite && text.length > 460) return this.game.toast("中译英每次最多 460 个字符，请缩短后再试。");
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
    if (!work && !audio && /^new\s+topic[.!。！]*$/i.test(text)) {
      this.newTopic();
      if (!source?.dictated) this.game.draftText("");
      return;
    }
    if (replyTo && !work && !audio) {
      const s = command(text);
      const control = !/[?？]/.test(text) && (s !== "continue" || this.game.speed === 0) && playback(s);
      if (control) {
        this.control(control);
        if (!source?.dictated) this.game.draftText("");
        return;
      }
    }
    if (!work && !audio && this.follow.handle(text, source?.connectionId, source?.dictated)) return;
    if (!work && !audio && roofRequest(text)) {
      this.session.sync(source?.connectionId);
      const color = chosenColor(this.session.turns, replyTo, this.game.notes?.rememberedColor());
      if (!color) {
        this.game.warn("请先说清一种颜色，或选中小屋后直接说 Paint it teal.");
        return;
      }
      if (canPropose(source?.connectionId) && this.follow.askHouse()) {
        this.clearOffer();
        return;
      }
    }
    if (
      !work &&
      !audio &&
      /^(?:please )?(?:walk|go|run|move|deliver|bring|carry)\b/i.test(text) &&
      (this.session.active || replyTo)
    ) {
      const goal = bindOrder(this.game.w, this.game.library, text, replyTo ? replyTo.selected : this.game.selected);
      if (goal && "status" in goal) return this.game.warn(goal.cn);
    }
    const approved = !work && !audio && text.toLowerCase() === acceptRemoval.toLowerCase();
    if (approved && (!replyTo || !this.canReplace(replyTo, source?.connectionId))) {
      this.clearOffer();
      this.game.toast("移除确认已失效。请重新指定要做的事。");
      return;
    }
    this.game.error = "";
    this.game.failed = undefined;
    if (!work && !audio && !source?.dictated) this.game.retain("");
    const job: Task = {
      text,
      connectionId: source?.connectionId,
      hasConnection: !!source && "connectionId" in source,
      voice: !!audio || !!source?.dictated,
      audio,
      keepClip: this.game.keepVoice,
      direct,
      work,
      replyTo,
      replace: approved ? this.offer : undefined,
      selectionVersion: this.game.selectionVersion,
      selection: one(this.game.w, this.game.selected),
      selected: replyTo ? replyTo.selected : this.game.selected,
      start: 0,
      length: 0,
      label: "排队中",
      abort: new AbortController(),
    };
    if (source?.dictated && source.localClip && this.game.keepDictation)
      this.localClips.set(job, { pcm: source.localClip, revision: this.game.voiceRevision });
    this.clearOffer();
    try {
      if ((!direct || replyTo) && !work && !audio && this.shortcuts(text, job)) {
        if (replyTo && this.game.replyTo === replyTo) {
          this.game.replyTo = undefined;
          this.game.retain("");
          this.game.notify();
        }
        if (!this.game.replyTo && !job.voice) this.game.draftText("");
        return;
      }
      const waiting = this.game.active || this.game.queue.length;
      this.game.queue.push(job);
      if (waiting && !work && this.game.tab !== "log")
        this.game.toast(job.voice && text ? "已识别，已排队" : "已排队", text);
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
            job.heard = heard;
            if (this.shortcuts(heard, job)) {
              this.game.queue = this.game.queue.filter((q) => q !== job);
            } else if (this.game.tab !== "log") this.game.toast("已识别，已排队", heard);
            this.game.notify();
          } catch (err) {
            this.game.warn(String(err));
          }
        });
      }
      void this.drain();
    } catch (e) {
      this.game.warn(e instanceof Error ? e.message : String(e));
    }
  };
  retry = (editOnly = false) => {
    const j = this.game.failed;
    if (!j) return;
    const localClip = this.dictationClip(j);
    this.localClips.delete(j);
    this.game.dismiss();
    this.game.retain("");
    if (editOnly) {
      this.game.replyTo = j.replyTo;
      this.game.draftText(j.text || j.heard || "");
      return;
    }
    this.enqueue(j.text, j.audio, true, j.work, j.replyTo, {
      connectionId: j.connectionId,
      dictated: j.voice && !j.audio,
      localClip,
    });
  };
  private async confirmRemoval(job: Task, source: World, work: Work) {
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
  private sameSelection(j: Task) {
    const g = this.game;
    return g.selected === j.selected && g.selectionVersion === j.selectionVersion;
  }
  private currentReply(j: Task) {
    return (
      (!this.game.replyTo || this.game.replyTo === j.replyTo) &&
      this.sameSelection(j) &&
      one(this.game.w, j.selected) === j.selection &&
      canPropose(j.connectionId)
    );
  }
  private restore(j: Task) {
    const g = this.game;
    if (g.replyTo || g.atHome || g.switching || j.work || j.recovery) return;
    if (this.currentReply(j)) g.replyTo = j.replyTo;
    if (!g.draft && !j.audio && !j.replace) g.draftText(j.text);
  }
  private async drain() {
    if (this.game.active || !this.game.queue.length) return;
    const j = (this.game.active = this.game.queue.shift()!);
    const quote = j.replyTo;
    const epoch = this.sessionVersion;
    const topic = this.topicVersion;
    j.start = performance.now();
    const signal = j.abort.signal;
    const status = (label: string) => {
      j.label = label;
      this.game.notify();
    };
    let failure = "";
    let raw = "";
    let source: World | undefined;
    let scope: Intent | undefined;
    let offerId: string | undefined;
    const stale = () => {
      if (topic !== this.topicVersion) return true;
      if (epoch === this.sessionVersion) return false;
      const text = (j.audio ? j.heard : j.text) || "";
      return !!quote || !!j.replace || roofRequest(text) || scope?.kind === "chat";
    };
    try {
      signal.throwIfAborted();
      if (j.recovery) {
        const { world, ids, error, frame } = j.recovery;
        const kind = visual(one(world, ids[0])!);
        status("正在调整动画");
        const fixes = await correctedSources(
          world,
          this.game.library,
          [{ id: ids[0], error }],
          j.connectionId,
          signal,
          frame.t,
        );
        if (this.game.w !== world) throw Error("世界已改变。");
        j.work = blank("Animation restored.", "动画已修复");
        j.work.revisions = [{ id: ids[0], source: fixes.get(kind)! }];
      }
      if (j.audio && !j.direct) {
        status("正在识别语音");
        j.heard = j.heard || (await hear(j.audio, signal));
        signal.throwIfAborted();
        if (j.heard && this.shortcuts(j.heard, j)) return;
      }
      if (!j.recovery) status("咕叽在想");
      let work =
        j.work ||
        (!j.direct &&
          (!j.audio || j.heard) &&
          quick(this.game.w, this.game.library, j.heard || j.text, j.selected));
      // IDs and birth minutes can be reused. A clone checks field changes,
      // while these references detect replacement during an awaited step.
      const world = this.game.w;
      const live = new Set([...world.entities, ...world.laws, ...(world.programs ?? [])]);
      const snapshot = structuredClone(this.game.w);
      const remembered = this.game.notes?.rememberedColor();
      const memories = this.game.notes?.project(snapshot);
      const modeling = !work || typeof work === "string";
      const { conversation, isolated, paints } = modeling
        ? this.session.contextFor(j.connectionId, quote)
        : { conversation: [], isolated: false, paints: undefined };
      const readIntent = (text: string): Intent =>
        j.replace
          ? { kind: "replace", id: j.replace.target.id, addition: j.replace.addition }
          : intent(
              snapshot,
              this.game.library,
              text,
              j.selected,
              j.audio ? undefined : quote,
              j.audio ? [] : conversation,
              j.audio ? undefined : remembered,
            );
      if (!work || typeof work === "string") {
        if (!canPropose(j.connectionId)) {
          const local = !j.audio && this.game.notes?.answerOffline(j.heard || j.text, conversation, quote);
          if (local) {
            this.game.say(local.en, local.cn, 0, true);
            if (!j.voice) this.game.draftText("");
            return;
          }
          if (!j.voice && !this.game.draft) this.game.draftText(j.text);
          if (j.voice) {
            this.game.failed = j;
            this.game.warn(
              lite
                ? "未执行。试试「英语助手」里的例句，或点星光配置 AI。"
                : "未执行。尚未接入 AI，可试试「英语助手」里的例句，或按 README 配置创作服务。",
            );
          } else
            this.game.toast(
              lite
                ? "试试「英语助手」里的例句，或点星光配置 AI 自由创作。"
                : "尚未接入 AI。试试「英语助手」里的例句，或按 README 配置创作服务。",
            );
          return;
        }
        if (!j.voice && !j.replace) this.game.retain(j.text, quote);
        source = snapshot;
        if (!j.audio || j.heard) scope = readIntent(j.heard || j.text);
        if (j.replace && !this.current(j.replace)) throw new Refused();
        const marks: [number, number][] = [];
        try {
          raw = await requestProposal({
            connectionId: j.connectionId,
            world: snapshot,
            library: this.game.library,
            text: j.text,
            selected: j.selected,
            audio: j.audio,
            recipes: this.game.recipes,
            replyTo: j.replyTo,
            conversation,
            isolated,
            memories,
            signal,
            progress(n, h, p) {
              j.length = n;
              const stamp = Math.round(performance.now() - j.start);
              if (n && (!marks.length || stamp - marks.at(-1)![0] >= 150)) marks.push([stamp, n]);
              if (marks.length > 144) marks.splice(1, 1);
              if (j.audio && h && !j.heard) j.heard = h;
              status(p && scope?.kind !== "chat" ? "正在创造 · " + p : n ? "正在描绘" : "咕叽在想");
            },
          });
        } catch (error) {
          signal.throwIfAborted();
          if (!lite && error instanceof Error && error.message.startsWith("尚未接入 AI")) {
            markStudioDisabled();
            const local =
              !j.audio && this.game.notes?.answerOffline(j.heard || j.text, conversation, quote);
            if (local) {
              this.game.say(local.en, local.cn, 0, true);
              if (!j.voice) this.game.draftText("");
              this.game.retain("");
              return;
            }
          }
          throw error;
        }
        signal.throwIfAborted();
        try {
          work = parse(raw);
        } catch (error) {
          if (scope?.kind === "chat" || scope?.kind === "single" || j.replace || (j.audio && !scope))
            throw new Refused("这次没收到完整的回答，小岛没有改动。");
          throw error;
        }
        if (!j.audio || lite) work.heard = undefined;
        work.progress = marks;
      }

      j.heard ||= work.heard;
      const title = (j.audio ? j.heard : j.text) || "语音创作";
      if (!j.work && hasChinese(title)) {
        this.game.retain("");
        this.game.replyTo = j.replyTo;
        this.game.translate(title);
        return;
      }
      if (j.audio && !work.heard && !j.heard) throw Error("没有听清原话，世界保持不变。请再说一次。");
      // A direct/voice turn can bypass quick(). A verbal claim or a generated
      // animation must not decide the target or report a successful catch.
      if (modeling) {
        const meal = mealCommand(snapshot, title, j.selected, quote);
        if (meal) {
          work = meal;
        } else if (staleConfirmation(snapshot, title, quote?.original)) {
          work = blank("Please name the actor and target again.", "未执行，请重新指定行动者和目标。");
        } else {
          scope ??= readIntent(title);
          checkWrites(scope, work);
          offerId = checkAnswer(snapshot, scope, work);
          if (scope.kind === "chat")
            recallColor(
              snapshot,
              conversation,
              quote,
              title,
              work,
              j.audio ? undefined : remembered,
              paints,
            );
          if (scope.kind === "single" && scope.change.data?.color && work.ops.length) work.paint = true;
          if (work.ops.some((op) => op.op === "hunt"))
            throw new Refused("请单独下达捕食指令，例如 Let the crocodile eat the red fish.");
        }
      }
      if (work.proposal) {
        work.proposal.selected = j.selected;
        work.proposal.chatReply = scope?.kind === "chat" || !!offerId;
      }
      const binding = work.proposal && bindOrder(snapshot, this.game.library, title, j.selected);
      const tracking = binding && scope?.kind === "creative" && !work.laws.length;
      if (tracking) checkRoute(snapshot, this.game.library, work, binding);
      work.origin = j.work ? "control" : j.voice ? "voice" : "typed";
      if (!modeling) {
        await installDesigns(work, this.game.library, snapshot);
        signal.throwIfAborted();
      }
      prepare(snapshot, this.game.library, work, j.selected, j.replace?.item.request || title);
      if (j.recovery) {
        // One immutable replacement for all siblings produced by this same command.
        const kind = work.ops[0].kind;
        for (const id of j.recovery.ids.slice(1)) work.ops.push({ op: "revise", id, kind });
      }
      reuse(this.game.w, work, this.game.recipes);
      if (scope && work.proposal) checkWrites(scope, work);
      if (tracking) checkRoute(snapshot, this.game.library, work, binding);
      signal.throwIfAborted();
      let lib = inspectWork(work, this.game.library);
      if (!work.coach && !modeling && !j.work) work.coach = shortForm(work, this.game.w, lib, title);
      status("检查新世界");
      const preview = structuredClone(this.game.w);
      const ids = edit(preview, lib, work, title);
      // For an exact local request the preview distinguishes a real follow-up
      // question from an empty, failed proposal. Keep the latter retryable.
      if (
        (scope?.kind === "single" || scope?.kind === "create") &&
        !work.ops.length &&
        preview.archive.at(-1)?.status === "failed"
      )
        throw new Refused("没有收到可执行的改动，小岛保持原样。可改写后再发。");
      const types = work.laws.map((l) => l.id);
      const checkedLaws = types.concat(
        work.ops.flatMap((op) => (op.op === "forget" && op.id ? [op.id] : [])),
      );
      const same = (a?: Entity, b?: Entity) =>
        a?.kind === b?.kind && a?.visual === b?.visual && a?.name === b?.name && a?.born === b?.born;
      const subject = scope?.kind === "creative" ? scope.subject : undefined;
      const validate = () => {
        if (stale())
          throw new Refused("对话已切换，这次回复已忽略。");
        const change = scope?.kind === "single" ? scope.change : undefined;
        if ((change && change.op !== "env") || subject || j.replace || offerId) {
          const id = change?.id ?? subject ?? j.replace?.target.id ?? offerId;
          const op = change?.op;
          const w = this.game.w;
          const target =
            op === "forget"
              ? w.laws.find((l) => l.id === id)
              : op === "cancel"
                ? w.programs?.find((p) => p.id === id)
                : one(w, id);
          if (
            !this.sameSelection(j) ||
            !target ||
            !live.has(target) ||
            (id === j.selected && target !== j.selection) ||
            ("data" in target && !visible(target)) ||
            (j.replace && !this.current(j.replace)) ||
            !canPropose(j.connectionId)
          )
            throw new Refused("对象或连接已变动。这次没改动小岛，请重新确认。");
          if (change || subject) {
            const now = intent(
              w,
              this.game.library,
              title,
              j.selected,
              j.audio ? undefined : quote,
              j.audio ? [] : conversation,
              j.audio ? undefined : this.game.notes?.rememberedColor(),
            );
            const matches = change
              ? now.kind === "single" && now.change.id === id && now.change.op === op
              : now.kind === "creative" && now.subject === subject;
            if (!matches) throw new Refused("对象已变动，请重新指定。");
            checkWrites(now, work);
          }
        }
        if (binding && !("status" in binding)) {
          const now = bindOrder(this.game.w, this.game.library, title, j.selected);
          if (tracking) {
            checkRoute(this.game.w, this.game.library, work, binding);
            if (![binding.actor,binding.target].every(id=>live.has(one(this.game.w,id)!)))
              throw new Refused("行动者或目标已改变，请重新选择。");
          }
          if (
            !now ||
            "status" in now ||
            now.actor !== binding.actor ||
            now.target !== binding.target ||
            [binding.actor, binding.target].some((id) => !same(one(snapshot, id), one(this.game.w, id)))
          )
            throw Error("行动者或目标刚刚改变，请按新状态再试。");
        }
        if (j.recovery && this.game.w !== j.recovery.world) throw Error("世界已改变。");
        for (const op of work.ops) {
          if (op.op === "hunt" && !same(one(snapshot, op.target), one(this.game.w, op.target)))
            throw Error("要捕食的小鱼刚刚变了，请重新选择。");
          if (op.control) {
            const paths = [op.control.to, ...conditionsOf(op.control).map((c) => c.read)];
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
      if (modeling && work.ops.some(destructive)) {
        await this.confirmRemoval(j, snapshot, work);
        validate();
        status("检查新世界");
      }
      const preload = ids.filter(
        (id) => !one(this.game.w, id) || one(preview, id)?.visual !== one(this.game.w, id)?.visual,
      );
      const models = preview.entities.filter(
        (e) => preload.includes(e.id) && (j.recovery || work.species.some((s) => s.kind === visual(e))),
      );
      await compileLaws(
        preview,
        preview.laws.filter((l) => types.includes(l.id)),
        signal,
      );
      signal.throwIfAborted();
      let repaired = !!j.recovery;
      const checkRig = models.some((e) => rigChecks(lib[visual(e)].source));
      if ((modeling && models.length) || j.recovery || checkRig) {
        status(repaired ? "正在复验动画" : "检查造型和动作");
        const faults = await verifyModels(preview, lib, models, preload, signal, j.recovery?.frame);
        if (faults.length) {
          failure = faults[0].error;
          if (repaired || !modeling) throw Error(failure);
          validate();
          status("正在调整造型");
          const fixes = await correctedSources(preview, lib, faults, j.connectionId, signal);
          validate();
          for (const spec of work.species) {
            const source = fixes.get(spec.kind);
            if (source) spec.source = source;
          }
          lib = inspectWork(work, this.game.library);
          status("正在复验造型");
          const remaining = await verifyModels(preview, lib, models, preload, signal);
          if (remaining.length) throw Error(remaining[0].error);
          repaired = true;
        }
      } else await preloadArt(lib, preview, preload, signal);
      if (modeling || j.recovery) checkConnection(j.connectionId);
      signal.throwIfAborted();
      validate();
      if (modeling && !work.ops.length && !work.laws.length && !work.species.length)
        work.replyOnly = { selected: j.selected, original: quote?.original };
      work.via = repaired ? "AI 自动修复" : modeling ? "AI 创作" : "本机复用";
      work.seconds = (performance.now() - j.start) / 1000;
      const affected = this.game.commit(work, title, lib, !j.recovery, this.recording(j));
      const g = this.game;
      const last = g.w.archive.at(-1);
      if (epoch === this.sessionVersion && !g.atHome && work.origin !== "control") {
        if (last && last.origin !== "control" && last.status !== "failed") {
          const preserve = !modeling && !j.hasConnection;
          this.session.push(last.request, last.answer, j.connectionId, preserve);
          this.session.recordPaint(g.w, work);
          g.notes?.suggestColor(last.request);
        }
        if (!g.queue.length && !j.audio)
          this.follow.track(
            work,
            affected,
            !modeling && !j.hasConnection ? this.session.connection : j.connectionId,
          );
      }
      const target = offerId && one(g.w, offerId);
      if (
        target &&
        !g.atHome &&
        scope?.kind === "create" &&
        last?.status === "chat" &&
        this.sameSelection(j) &&
        !g.queue.length
      ) {
        this.offer = {
          item: last,
          target,
          addition: scope.addition,
          name: target.name,
          selectionVersion: g.selectionVersion,
          connectionId: j.connectionId,
        };
        if (!g.replyTo && !g.recording) g.replyTo = g.quote(last);
      }
      if (modeling && models.length && !repaired)
        this.recent.set(this.game.w, {
          expires: performance.now() + 60000,
          connectionId: j.connectionId,
          ids: models.map((e) => e.id),
        });
      if (this.game.atHome) dropDrafts();
      if (modeling) {
        this.game.retain("");
        this.game.repair.resolveMatching(title, j.selected);
      }
      if (j.recovery) this.game.toast("动画已恢复");
      else if (work.species.length && modeling)
        this.game.toast("已加入造物库 · " + work.species.map((s) => s.title).join("、"));
      else if (j.work && work.laws.length && this.game.speed) this.game.toast("已添加 · " + work.cn);
    } catch (e) {
      dropDrafts();
      if (!signal.aborted) {
        if (e instanceof StudioChanged) {
          const g = this.game;
          this.clearOffer();
          g.retain("");
          g.failed = undefined;
          g.cancelReply();
          if (!g.draft && !j.voice && !j.replace) g.draftText(j.text);
          g.warn(e.message);
          return;
        }
        if (stale()) {
          this.game.retain("");
          return;
        }
        if (e instanceof Refused || j.replace || (raw && scope?.kind === "single")) {
          this.game.retain("");
          this.restore(j);
          this.game.warn(e instanceof Refused ? e.message : "没能核对这次改动，小岛保持原样。");
          return;
        }
        if (j.recovery) {
          const { ids, error, frame } = j.recovery;
          if (this.game.w === j.recovery.world) this.game.repair.artFailure(ids[0], error, frame);
          return;
        }
        if (e instanceof PositionLocked) {
          this.game.replyTo = j.replyTo;
          this.game.failed = undefined;
          if (!j.voice) this.game.draftText(j.text);
          this.game.warn(e.message);
          return;
        }
        this.game.failed = j;
        if (!j.voice) this.game.retain(j.text, quote);
        const reason = failure ? "这次造型没能完成，原来的世界已保留。" : message(e);
        const words = (j.audio ? j.heard : j.text)?.trim();
        if (lite || j.replyTo || !raw) this.restore(j);
        if (!lite && !j.replyTo && raw && words && !hasChinese(words))
          this.game.repair.keep(
            raw,
            words,
            failure || reason,
            j.selected,
            j.audio,
            source,
            j.keepClip,
            failure ? reason : undefined,
          );
        else this.game.warn(reason);
      }
    } finally {
      // A failed task can still be retried. Dismissing it releases the weak key.
      if (signal.aborted || this.game.failed !== j) this.localClips.delete(j);
      if (this.game.active === j) this.game.active = undefined;
      this.game.notify();
      if (this.game.queue.length) setTimeout(() => void this.drain(), signal.aborted ? 850 : 80);
    }
  }
  cancel = (j: Task) => {
    if (this.game.active === j && !j.recovery) this.game.retain("");
    this.restore(j);
    this.localClips.delete(j);
    j.abort.abort();
    this.game.queue = this.game.queue.filter((i) => i !== j);
    this.game.toast(j.recovery ? "已取消动画修复。" : "已取消这次创作。");
  };
  abortAll = () => {
    this.localClips = new WeakMap();
    this.follow.clear();
    if (this.game.notes) this.game.notes.pendingColor = undefined;
    this.session.reset(false);
    this.sessionVersion++;
    this.topicVersion++;
    this.clearOffer();
    this.recent.delete(this.game.w);
    this.game.active?.abort.abort();
    this.game.queue.forEach((j) => j.abort.abort());
    this.game.queue = [];
  };
}
