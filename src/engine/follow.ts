import type { Game } from "./game";
import type { DialogueWindow } from "./dialogue";
import { command, playback } from "../bridge/fast";
import { colorName, colors, cottage, lighter, paintIssue } from "./colors";
import { observeAction, progress, progressQuestion } from "./progress";
import { blank } from "./proposal";
import { one, visible, type Entity, type Work } from "./types";

const identify = (e: Entity) => ({ e, id: e.id, name: e.name, born: e.born, color: e.data.color });
type Home = ReturnType<typeof identify>;
type Roof = { home: Home; turn: number; word: string; brightened: boolean; connectionId?: number };
type Observed = NonNullable<ReturnType<typeof observeAction>>;

export const brightenRequest = (text: string) =>
  /^(?:please )?make (?:it|the roof|this roof) (?:a little )?(?:brighter|lighter)(?:,? please)?[!.]*$/i.test(
    text.trim().replace(/\s+/g, " "),
  );

export const changeSummaryQuestion = (text: string) =>
  /^(?:what did we change|what did you change|what happened|what did we do)[?.!]*$/i.test(
    text.trim().replace(/\s+/g, " "),
  );

function same(g: Game, who: Home) {
  const e = one(g.w, who.id);
  return (
    e &&
    e === who.e &&
    e.name === who.name &&
    e.born === who.born &&
    e.data.color === who.color &&
    cottage(e) &&
    visible(e) &&
    g.w.entities.filter((x) => x.id === who.id).length === 1
  );
}

function verifiedRoof(
  g: Game,
  work: Work,
  ids: string[],
  connectionId?: number,
  previous?: Roof,
): Roof | undefined {
  const op = work.ops[0];
  const e = one(g.w, op?.id);
  const last = g.w.archive.at(-1);
  if (
    !work.paint ||
    !e ||
    !cottage(e) ||
    ids?.length !== 1 ||
    ids[0] !== e.id ||
    last?.status !== "completed" ||
    !last.turn ||
    last.turn !== e.cause ||
    e.data.color !== op.data?.color
  )
    return;
  const brightened = work.paint === "brighter";
  const word = brightened
    ? previous?.word
    : Object.keys(colors).find((k) => colors[k] && colors[k] === String(e.data.color).toLowerCase());
  if (word) return { home: identify(e), turn: last.turn, word, brightened, connectionId };
}

// Page-local helpers for verified follow-up details (multi-cottage disambiguation,
// brightening the just-painted roof, and checking observed action progress).
// Never locks out unrelated conversation or serializes into world saves.
export class FollowUp {
  constructor(
    private g: Game,
    private session?: DialogueWindow,
  ) {}
  roof?: Roof;
  action?: Observed;
  houses: Home[] = [];

  cancelHouse = () => {
    this.houses = [];
  };
  clear = () => {
    this.roof = undefined;
    this.action = undefined;
    this.houses = [];
  };

  askHouse() {
    const g = this.g;
    if (g.selected || g.replyTo?.selected) return false;
    const all = g.w.entities.filter((e) => e.kind === "cottage");
    if (all.length < 2) return false;
    this.houses = all.filter((e) => cottage(e) && visible(e)).map(identify);
    if (!this.houses.length) g.warn("请先找到一座可见的橡果屋。");
    else g.toast("已保留指令，选好后再发送。");
    return true;
  }

  pick = (id: string) => {
    const g = this.g;
    const h = this.houses.find((item) => item.id === id);
    if (
      !this.houses.length ||
      g.active ||
      g.queue.length ||
      g.recording ||
      g.atHome ||
      g.switching ||
      !h ||
      !same(g, h)
    )
      return g.warn("小屋有变化，请重新选择。");
    // Selection never auto-submits the draft.
    this.houses = [];
    if (g.replyTo) g.replyTo.selected = id;
    g.selected = id;
    g.stage?.focus(id);
    g.notify();
  };

  track(work: Work, ids: string[], connectionId?: number) {
    const roof = verifiedRoof(this.g, work, ids, connectionId, this.roof);
    if (roof) {
      this.roof = roof;
      return;
    }
    if (work.proposal) {
      const action = observeAction(this.g.w, this.g.w.archive.at(-1)?.turn);
      if (action) {
        this.action = action;
        return;
      }
    }
    if (this.action && !this.g.w.orders?.some((o) => o.turn === this.action!.turn))
      this.action = undefined;
  }

  watch(turn: number) {
    const g = this.g;
    if (g.notes?.selected) return g.toast("请先点「这次不用」退出本机记忆。");
    if (g.active || g.recording || g.switching || g.queue.length) return;
    const target = observeAction(g.w, turn);
    if (!target) return g.toast("这次行动已结束，请查看最新回执。");
    g.cancelReply();
    g.dismiss();
    g.panel();
    this.action = target;
    const current = progress(g.w, target);
    g.say(current.en, current.cn);
  }

  private validRoof(connectionId?: number) {
    const r = this.roof;
    if (!r) return;
    if (r.connectionId !== connectionId) {
      this.roof = undefined;
      return;
    }
    if (
      !same(this.g, r.home) ||
      r.home.e.cause !== r.turn ||
      r.home.e.fx.color != null ||
      r.home.e.data.tint
    ) {
      this.roof = undefined;
      return;
    }
    return r;
  }

  handle(text: string, connectionId?: number, dictated = false): boolean {
    const g = this.g;
    if (brightenRequest(text)) {
      const hadRoof = !!this.roof;
      const r = this.validRoof(connectionId);
      if (!r) {
        g.warn(
          hadRoof
            ? "刚才的屋顶已经变了，请重新选择后再改色。"
            : "请先改好一座橡果屋的屋顶颜色，再说 Make it brighter.",
        );
        return true;
      }
      if (g.selected && g.selected !== r.home.id) {
        g.warn("请先选中 " + r.home.name + " 或取消其他选择，再说 Make it brighter.");
        return true;
      }
      const value = lighter(r.home.color);
      const issue = value ? paintIssue(r.home.e, value) : undefined;
      if (!value || issue) {
        g.warn(issue || "屋顶的颜色无法确认。");
        return true;
      }
      const work = blank("", "", [{ op: "change", id: r.home.id, data: { color: value } }]);
      work.origin = dictated ? "voice" : "typed";
      work.via = "本机即时";
      work.paint = "brighter";
      try {
        const ids = g.commit(work, text, g.library);
        this.roof = verifiedRoof(g, work, ids, connectionId, r);
        this.session?.recordPaint(g.w, work);
        if (!dictated) g.draftText("");
      } catch (error) {
        g.warn(error instanceof Error ? error.message : "没有改动屋顶。");
      }
      return true;
    }

    if (changeSummaryQuestion(text)) {
      const r = this.validRoof(connectionId);
      if (!r) return false;
      g.error = "";
      g.say(
        "We painted " +
          r.home.name +
          "'s roof " +
          r.word +
          (r.brightened ? " and made it brighter." : "."),
        "我们把 " +
          r.home.name +
          " 的屋顶刷成了" +
          colorName(r.word) +
          (r.brightened ? "，又调亮了一点。" : "。"),
      );
      if (!dictated) g.draftText("");
      return true;
    }

    if (progressQuestion(text)) {
      // Let paused-world playback controls resume time instead of reporting an old action.
      if (g.speed === 0 && !/[?？]/.test(text) && playback(command(text)) === "play") return false;
      if (this.action) {
        const latest = progress(g.w, this.action);
        g.error = "";
        g.say(latest.en, latest.cn);
        if (!dictated) g.draftText("");
        return true;
      }
      if (/^(?:are|is|did|has)\b/i.test(text)) {
        g.warn("请在「对话」中跟进一条行动，或查看已经完成的记录。");
        return true;
      }
    }

    return false;
  }
}
