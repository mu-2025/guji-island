import type { Game } from "./game";
import {
  chosenColor,
  setDialogue,
  colorMention,
  colorQuestion,
  dialogue,
  emptyTopic,
  followUpLimit,
  quoteOf,
  type Reply,
} from "./dialogue";
import { colorName, colors, cottage, lighter, paintIssue } from "./colors";
import { roofRequest } from "./intent";
import { observeAction, progress, progressQuestion } from "./progress";
import { blank } from "./proposal";
import { one, visible, type Entity, type ReplyTo, type Work } from "./types";

const identify = (e: Entity) => ({ e, id: e.id, name: e.name, born: e.born, color: e.data.color });
type Home = ReturnType<typeof identify>;
type Roof = { kind: "roof"; home: Home; turn: number; word: string; brightened: boolean };
type Target = Roof | NonNullable<ReturnType<typeof observeAction>> | { kind: "color"; home?: Home };
type LastAnswer = { kind: "answer"; request: string; answer: string };
type Offer = Omit<Goal, "target"> & { target: Target | LastAnswer };
type Goal = {
  target: Target;
  choice?: string | null;
  connectionId?: number;
  used: number;
  selection: number;
  selected?: string;
};

export const brightenRequest = (text: string) =>
  /^(?:please )?make (?:it|the roof|this roof) (?:a little )?(?:brighter|lighter)(?:,? please)?[!.]*$/i.test(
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

function verifiedRoof(g: Game, work: Work, ids: string[], previous?: Roof): Roof | undefined {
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
  if (word) return { kind: "roof", home: identify(e), turn: last.turn, word, brightened };
}

// Exactly one page-local goal. It contains no plan to execute and is never
// serialized as a reply, a chat line or a proposal to a provider.
export class FollowUp {
  constructor(private g: Game) {}
  active?: Goal;
  offer?: Offer;
  houses: Home[] = [];
  private owner?: Reply | Goal;
  clear = () => {
    this.offer = undefined;
    this.active = undefined;
    this.cancelHouse();
  };
  cancelHouse = () => {
    this.houses = [];
    this.owner = undefined;
  };
  exit = () => {
    this.clear();
    this.g.notify();
  };
  // Stop after five. Retain a single *candidate*, never the old session,
  // pending proposal, confirmation or the transcript of earlier segments.
  finish(previous: Reply, next: ReplyTo) {
    const g = this.g,
      session = dialogue(previous);
    if (!session) return;
    const last = colorMention(next.request);
    const choice = last === undefined ? chosenColor(quoteOf(previous)) : last;
    // Visibility alone must never disambiguate two houses.
    const homes = g.w.entities.filter(
      (e) => e.kind === "cottage" && (!g.selected || g.selected === e.id),
    );
    const home =
      homes.length === 1 && cottage(homes[0]) && visible(homes[0]) ? identify(homes[0]) : undefined;
    this.clear();
    this.offer = {
      used: followUpLimit,
      choice,
      connectionId: session.connectionId,
      selected: g.selected,
      selection: g.selectionVersion,
      target: choice ? { kind: "color", home } : { kind: "answer", request: next.request, answer: next.answer },
    };
    g.notify();
  }
  resume = (connectionId?: number) => {
    const g = this.g,
      offer = this.offer;
    if (!offer || g.active || g.queue.length || g.replyTo || g.recording || g.switching || g.atHome)
      return;
    this.clear();
    const target = offer.target;
    if (
      connectionId !== offer.connectionId ||
      g.selectionVersion !== offer.selection ||
      g.selected !== offer.selected ||
      (target.kind === "roof" && !same(g, target.home))
    )
      return g.warn("对象或连接已变动，请重新开始。");
    if (target.kind === "answer") {
      // This explicit choice carries only the visible last exchange.
      const quote = { request: target.request, answer: target.answer, original: target.request };
      setDialogue(quote, true, connectionId);
      dialogue(quote)!.isolated = true;
      g.selected = undefined;
      g.replyTo = quote;
    } else {
      this.active = { ...offer, target, used: 0 };
    }
    g.error = "";
    g.failed = undefined;
    g.retain("");
    g.notify();
  };
  askHouse(owner: Reply | Goal) {
    const g = this.g;
    if (owner.selected || g.selected) return false;
    const all = g.w.entities.filter((e) => e.kind === "cottage");
    if (all.length < 2) return false;
    this.houses = all.filter((e) => cottage(e) && visible(e)).map(identify);
    this.owner = this.houses.length ? owner : undefined;
    if (!this.houses.length) g.warn("请先找到一座可见的橡果屋。");
    else if ("target" in owner) g.notify();
    else g.toast("已保留指令，选好后再发送。");
    return true;
  }
  pick = (id: string) => {
    const g = this.g;
    const h = this.houses.find((item) => item.id === id);
    const owner = this.owner;
    if (
      !owner ||
      g.active ||
      g.queue.length ||
      g.recording ||
      g.atHome ||
      g.switching ||
      !h ||
      !same(g, h)
    )
      return g.warn("小屋有变化，请重新选择。");
    // Selection never submits the draft. Keep only the same live goal or quote.
    if ("target" in owner) {
      if (
        this.active !== owner ||
        owner.target.kind !== "color" ||
        g.replyTo ||
        g.selected ||
        g.selectionVersion !== owner.selection
      )
        return;
      this.clear();
      g.selected = id;
      this.active = {
        ...owner,
        selected: id,
        selection: g.selectionVersion,
        target: { kind: "color", home: h },
      };
    } else {
      const quote = quoteOf(owner);
      if (!quote || g.replyTo !== quote || !dialogue(quote)) return;
      this.clear();
      quote.selected = id;
      g.selected = id;
    }
    g.stage?.focus(id);
    g.notify();
  };
  track(reply: Reply | undefined, work: Work, ids: string[]) {
    const session = dialogue(reply);
    if (!session) return;
    const target = verifiedRoof(this.g, work, ids);
    if (target) this.advance(target, session.used, session.connectionId, target.word);
    else if (work.proposal) {
      const action = observeAction(this.g.w, this.g.w.archive.at(-1)?.turn);
      if (action) this.advance(action, session.used, session.connectionId);
    }
  }
  watch(turn: number, connectionId?: number) {
    const g = this.g;
    if (g.notes?.selected) return g.toast("请先点「这次不用」退出本机记忆。");
    if (g.active || g.recording || g.switching || g.queue.length) return;
    const target = observeAction(g.w, turn);
    if (!target) return g.toast("这次行动已结束，请查看最新回执。");
    g.cancelReply();
    this.clear();
    g.dismiss();
    g.panel();
    this.active = { target, used: 0, connectionId, selected: g.selected, selection: g.selectionVersion };
    const current = progress(g.w, target);
    g.say(current.en, current.cn);
  }
  private advance(target: Target, used: number, connectionId?: number, choice?: string | null) {
    const goal = {
      target,
      used: used + 1,
      connectionId,
      choice,
      selection: this.g.selectionVersion,
      selected: this.g.selected,
    };
    this.active = goal.used < followUpLimit ? goal : undefined;
    this.offer = this.active ? undefined : goal;
    this.g.notify();
  }
  switchTopic = () => {
    const g = this.g,
      active = this.active;
    if (!active || g.active || g.switching || g.recording) return;
    this.clear();
    g.selected = undefined;
    g.replyTo = emptyTopic(active.used, active.connectionId);
    g.error = "";
    g.failed = undefined;
    g.retain("");
    g.notify();
  };
  handle(text: string, connectionId?: number, dictated = false) {
    const g = this.g,
      a = this.active;
    if (!a) return false;
    if (g.active || g.queue.length || g.atHome || g.switching || g.recording) return true;
    if (
      g.selectionVersion !== a.selection ||
      g.selected !== a.selected ||
      connectionId !== a.connectionId
    ) {
      this.clear();
      g.warn("对象或连接已变动。请重新确认。");
      return true;
    }
    if (/^new\s+topic[.!。！]*$/i.test(text)) {
      this.switchTopic();
      if (!dictated) g.draftText("");
      return true;
    }
    const target = a.target;
    if (target.kind === "action") {
      if (!progressQuestion(text)) {
        g.warn("这里只查看刚才的行动。试试 Are we there yet? 或点「换个话题」。");
        return true;
      }
      const latest = progress(g.w, target);
      g.error = "";
      g.say(latest.en, latest.cn);
      this.advance(target, a.used, connectionId);
      if (!dictated) g.draftText("");
      return true;
    }
    const h = target.home;
    if (
      target.kind === "roof" &&
      (!same(g, target.home) ||
        target.home.e.cause !== target.turn ||
        target.home.e.fx.color != null ||
        target.home.e.data.tint)
    ) {
      this.clear();
      g.warn("刚才的屋顶已经变了，请重新选择。");
      return true;
    }
    g.error = "";
    const answer = (en: string, cn: string) => {
      g.say(en, cn);
      this.advance(target, a.used, connectionId, a.choice);
      if (!dictated) g.draftText("");
    };
    const bright = brightenRequest(text);
    const choice = colorMention(text);
    if (bright || roofRequest(text)) {
      if (target.kind === "color" && !bright && a.choice && this.askHouse(a)) return true;
      if (!h || !same(g, h) || (bright && target.kind !== "roof")) {
        g.warn("请先明确选中一座可见小屋并给屋顶上色。");
        return true;
      }
      const value = bright ? lighter(h.color) : a.choice ? colors[a.choice] : undefined;
      const issue = value ? paintIssue(h.e, value) : undefined;
      if (!value || issue) {
        g.warn(issue || (bright ? "屋顶的颜色无法确认。" : "请先说清一种颜色，再告诉我给屋顶上色。"));
        return true;
      }
      const work = blank("", "", [{ op: "change", id: h.id, data: { color: value } }]);
      work.origin = dictated ? "voice" : "typed";
      work.via = "本机即时";
      work.paint = bright ? "brighter" : true;
      try {
        const ids = g.commit(work, text, g.library);
        const next = verifiedRoof(g, work, ids, target.kind === "roof" ? target : undefined);
        if (next) this.advance(next, a.used, connectionId, a.choice);
        else this.clear();
        if (!dictated) g.draftText("");
      } catch (error) {
        g.warn(error instanceof Error ? error.message : "没有改动屋顶。");
      }
    } else if (
      target.kind === "roof" &&
      h &&
      /^(?:what did we change|what did you change|what happened|what did we do|continue|go on)[?.!]*$/i.test(
        text,
      )
    ) {
      answer(
        "We painted " +
          h.name +
          "'s roof " +
          target.word +
          (target.brightened ? " and made it brighter." : "."),
        "我们把 " +
          h.name +
          " 的屋顶刷成了" +
          colorName(target.word) +
          (target.brightened ? "，又调亮了一点。" : "。"),
      );
    } else if (
      (colorQuestion(text) && !colorQuestion(text)?.[1]) ||
      choice !== undefined ||
      (target.kind === "color" && /^(?:continue|go on)[.!]*$/i.test(text))
    ) {
      if (choice !== undefined) a.choice = choice;
      answer(
        a.choice ? "You chose " + a.choice + "." : "Which color do you mean?",
        a.choice ? "你选了" + colorName(a.choice) + "，屋顶还没变。" : "请重新选一种颜色。",
      );
    } else {
      g.warn(
        target.kind === "color"
          ? "试试 What color did I choose? 或点「换个话题」。"
          : "这段只接着改屋顶。试试 Make it brighter. 或点「换个话题」。",
      );
    }
    return true;
  }
}
