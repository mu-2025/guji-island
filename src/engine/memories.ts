import { colorName, colors, cottage, paintIssue } from "./colors";
import { chosenColor, colorMention, colorQuestion, type Exchange } from "./dialogue";
import type { Game } from "./game";
import { roofRequest } from "./intent";
import {
  noteId,
  type Note,
  type Notebook,
  type Preference,
  type Visit,
  type Painting,
} from "./notebook";
import { houseLabel, localPainting, paintingText, stillHere, visitText } from "./shared";
import { blank } from "./proposal";
import { canWriteNotes, readNotes, writeNotes, getTake, uuid } from "./storage";
import { one, stamp, visible, type Entity, type ReplyTo, type World } from "./types";

export type MemorySummary = {
  favoriteColor?: string;
  visits?: { id: string; house: string; done: boolean }[];
  shared?: { id: string; house: string; painted: string; now?: string }[];
};

const namedColor = (value: unknown) =>
  typeof value === "string"
    ? Object.keys(colors).find((k) => colors[k] && colors[k] === value.toLowerCase())
    : undefined;

// Project only verified, non-paused structured notes for read-only dialogue context.
// Never includes free text, recordings, internal take tokens or stale entities.
export function projectMemories(w: World, page?: Notebook): MemorySummary | undefined {
  if (!page || page.paused || !page.items.length) return;
  const out: MemorySummary = {};
  const pref = page.items.find((n): n is Preference => n.kind === "color");
  if (pref && Object.hasOwn(colors, pref.word) && colors[pref.word]) out.favoriteColor = pref.word;
  const visits: NonNullable<MemorySummary["visits"]> = [];
  const shared: NonNullable<MemorySummary["shared"]> = [];
  for (const item of page.items) {
    if (item.kind === "visit") {
      const h = stillHere(w, item);
      if (h) visits.push({ id: h.id, house: houseLabel(w, h), done: item.done });
    } else if (item.kind === "paint") {
      const h = stillHere(w, item);
      if (!h) continue;
      const now =
        h.fx.color == null && !h.data.tint && Number(h.data.opacity ?? 1) > 0
          ? namedColor(h.data.color)
          : undefined;
      shared.push({
        id: h.id,
        house: houseLabel(w, h),
        painted: item.word,
        ...(now ? { now } : {}),
      });
    }
  }
  if (visits.length) out.visits = visits;
  if (shared.length) out.shared = shared;
  if (!out.favoriteColor && !out.visits && !out.shared) return;
  return out;
}

type Card =
  | { kind: "list" | "colors" | "checking" }
  | { kind: "houses"; visit?: Visit }
  | { kind: "save"; note: Note; house?: Entity }
  | { kind: "forget"; note?: Note }
  | { kind: "retryForget"; note: Note };
type Use = {
  note: Note;
  connectionId?: number;
  word?: string;
  changed?: boolean;
  text: string;
  paint?: {
    house: Entity;
    name: string;
    label: string;
    before: unknown;
    version: number;
    word: string;
  };
};

export function fromChat(item: World["archive"][number]) {
  // Only the player's phrase is eligible. No transcript or reply is copied.
  return (item.origin === "typed" && !item.recording && colorMention(item.request)) || undefined;
}

export function sourceOf(note: Note) {
  const source =
    note.kind === "color"
      ? note.source === "chat"
        ? "你在对话里确认"
        : "你在设置里选择"
      : note.kind === "paint"
        ? "来自小岛回放"
        : "你在本岛约定";
  return source + " · " + stamp(note.time);
}

// A notebook is never put on a World, job, quote, assistant message or undo point.
export class IslandMemories {
  private epoch = 0;
  private book = "";
  private shareConnectionId?: number;
  page?: Notebook;
  panel?: Card;
  selected?: Use;
  pendingColor?: string;
  shareWithAI = false;
  busy = false;
  failure = "";
  message = "";
  constructor(private g: Game) {}

  private localColor(): string | undefined {
    return this.page && !this.page.paused ? this.preference?.word : undefined;
  }
  setShareWithAI = (next: boolean, connectionId?: number) => {
    if (next && (!this.enabled || !this.page?.items.length)) return;
    if (this.shareWithAI === next && (!next || this.shareConnectionId === connectionId)) return;
    this.shareWithAI = next;
    this.shareConnectionId = next ? connectionId : undefined;
    this.g.notify();
  };
  syncShareConnection(connectionId?: number) {
    if (!this.shareWithAI || this.shareConnectionId === connectionId) return;
    this.shareWithAI = false;
    this.shareConnectionId = undefined;
  }
  project(w: World = this.g.w): MemorySummary | undefined {
    return this.shareWithAI ? projectMemories(w, this.page) : undefined;
  }
  rememberedColor(): string | undefined {
    return this.shareWithAI ? this.localColor() : undefined;
  }
  suggestColor(text: string) {
    if (!this.enabled || !this.preference) return;
    const word = colorMention(text);
    if (word && word !== this.preference.word) this.pendingColor = word;
    else if (word === this.preference.word || word === null) this.pendingColor = undefined;
  }
  dismissSuggestion = () => {
    if (!this.pendingColor) return;
    this.pendingColor = undefined;
    this.g.notify();
  };
  answerOffline(
    text: string,
    history: readonly Exchange[],
    quote?: ReplyTo,
  ): { en: string; cn: string } | undefined {
    const page = this.page;
    if (!page || page.paused || !page.items.length) return;
    const line = text.trim().replace(/\s+/g, " ");
    const planQ =
      /^(?:what (?:did we plan|did we agree to do|was our plan|did we promise)|what['’]s our plan)[?.!]*$/i.test(
        line,
      );
    const sharedQ =
      /^(?:what (?:did we do(?: together)?|did we change|colou?r did we (?:use|paint the roof)))[?.!]*$/i.test(
        line,
      );
    const colorQ = colorQuestion(line);
    if (colorQ && !colorQ[1]) {
      const choice = chosenColor(history, quote, this.localColor());
      if (choice === undefined) return;
      return choice
        ? { en: "You like " + choice + ".", cn: "你当前偏好的颜色是" + colorName(choice) + "。" }
        : { en: "Which color do you mean?", cn: "你指的是哪种颜色？" };
    }
    if (planQ) {
      const visits = page.items.filter((n): n is Visit => n.kind === "visit" && !!stillHere(this.g.w, n));
      if (!visits.length) return;
      const open = visits.find((v) => !v.done) ?? visits[0];
      const en = visitText(this.g.w, open);
      const h = stillHere(this.g.w, open)!;
      const label = houseLabel(this.g.w, h);
      return {
        en,
        cn: open.done ? "你已把去 " + label + " 的约定标为完成。" : "我们约好下次一起看看 " + label + "。",
      };
    }
    if (sharedQ) {
      const paints = page.items.filter(
        (n): n is Painting => n.kind === "paint" && !!stillHere(this.g.w, n),
      );
      if (!paints.length) return;
      const latest = paints[0];
      const en = paintingText(this.g.w, latest);
      const h = stillHere(this.g.w, latest)!;
      return {
        en,
        cn: "我们一起把 " + houseLabel(this.g.w, h) + " 的屋顶刷成了" + colorName(latest.word) + "。",
      };
    }
  }

  get editable() {
    return (
      !!this.page &&
      this.book === this.g.book.id &&
      !this.failure &&
      !this.busy &&
      !this.g.switching &&
      canWriteNotes()
    );
  }
  get enabled() {
    return this.editable && !this.page?.paused;
  }
  get occupied() {
    const g = this.g;
    return !!(g.active || g.queue.length || g.recording || g.repair.running || g.moving || g.failed);
  }
  get preference() {
    return this.page?.items.find((n) => n.kind === "color");
  }

  async load() {
    this.clear();
    this.shareWithAI = false;
    this.shareConnectionId = undefined;
    const book = (this.book = this.g.book.id),
      epoch = ++this.epoch;
    this.page = undefined;
    this.message = this.failure = "";
    this.busy = true;
    try {
      const data = await readNotes(book);
      if (epoch === this.epoch && book === this.g.book.id) this.page = data;
    } catch {
      if (epoch === this.epoch) this.failure = "暂时读不到这座岛的记忆，原有内容没有改动。";
    } finally {
      if (epoch === this.epoch) {
        this.busy = false;
        this.g.notify();
      }
    }
  }

  open = (card: Card = { kind: "list" }) => {
    if (this.busy && this.panel) return;
    this.message = "";
    this.panel = card;
    this.g.notify();
  };
  close = () => {
    this.panel = undefined;
    this.message = "";
    this.g.notify();
  };
  clear = () => {
    if (this.selected) {
      this.selected = undefined;
      // A draft typed while using a note must not become a normal AI prompt.
      this.g.draft = "";
    }
  };
  // Only an explicit exit preserves the player's own unsubmitted text.
  exit = () => {
    this.selected = undefined;
    this.g.notify();
  };
  revoke = () => {
    this.clear();
    this.g.notify();
  };
  reset = () => {
    this.clear();
    this.pendingColor = undefined;
    this.shareWithAI = false;
    this.shareConnectionId = undefined;
    this.panel = undefined;
    this.message = "";
  };
  choose = (word: string, source: Preference["source"]) => {
    if (this.enabled && Object.hasOwn(colors, word) && colors[word]) {
      this.pendingColor = undefined;
      this.open({
        kind: "save",
        note: { kind: "color", word, source, time: Math.floor(this.g.w.minute) },
      });
    }
  };

  async save(items: Note[], paused: boolean, action: "save" | "visit" | "forget" = "save") {
    const deleting = action === "forget";
    const prompt = this.panel;
    if (!this.editable || !this.page) return;
    const page = this.page,
      epoch = this.epoch,
      book = this.book;
    if (page.paused && !deleting && items !== page.items) return;
    this.clear();
    this.busy = true;
    let nextPanel: Card = { kind: "list" };
    this.message = "";
    this.g.notify();
    const current = () => epoch === this.epoch && this.g.book.id === book && !this.g.switching;
    try {
      // A newly confirmed visit depends on the live island's time and history.
      const checkpoint =
        action === "visit" ? { ...this.g.book, world: this.g.w, paused: this.g.speed === 0 } : undefined;
      const next = await writeNotes(book, page.revision, { items, paused }, current, checkpoint);
      if (!current()) return;
      this.page = next;
      this.pendingColor = undefined;
      if (paused || !items.length) {
        this.shareWithAI = false;
        this.shareConnectionId = undefined;
      }
      if (deleting) this.message = "已从本岛记忆中忘掉。";
      else if (paused)
        this.message = ""; // The persistent pause notice stays visible.
      else if (page.paused) this.message = "已恢复，可在本机使用或按需开启 AI 参考。";
      else if (prompt?.kind === "save" && prompt.note.kind === "color") {
        const changed = page.items.some((item) => item.kind === "color");
        this.message = (changed ? "已更正为" : "已记住你喜欢") + colorName(prompt.note.word) + "。";
      } else if (action === "visit") this.message = "已记住小屋约定。";
      else if (prompt?.kind === "save") this.message = "已记住这段共同经历。";
      else this.message = "已更新小屋约定。";
    } catch {
      if (epoch !== this.epoch) return;
      this.failure = deleting
        ? "删除没有完成。请重新读取再试。"
        : "没有保存成功。已停用本次参考，请重新读取再试。";
      if (deleting && prompt?.kind === "forget" && prompt.note && this.panel === prompt) {
        nextPanel = { kind: "retryForget", note: prompt.note };
      }
    } finally {
      if (epoch === this.epoch) {
        this.busy = false;
        if (this.panel) this.panel = nextPanel;
        this.g.notify();
      }
    }
  }

  private canPlan(house: Entity, id: string) {
    const duplicate = this.page?.items.some(
      (n) => n.kind === "visit" && n.id !== id && !n.done && stillHere(this.g.w, n) === house,
    );
    if (!duplicate) return true;
    this.message = "这座小屋已经有约定了。";
    this.g.notify();
    return false;
  }

  visit = (house: Entity, change?: Visit) => {
    if (
      !this.enabled ||
      !this.page ||
      one(this.g.w, house.id) !== house ||
      !cottage(house) ||
      !visible(house)
    )
      return;
    if (change && !this.page.items.includes(change)) return;
    const note: Visit = {
      kind: "visit",
      id: change?.id ?? uuid(),
      house: house.id,
      born: house.born,
      since: this.g.w.serial,
      time: this.g.w.minute,
      done: false,
    };
    if (!this.canPlan(house, note.id)) return;
    this.open({ kind: "save", note, house });
  };
  done = (note: Visit) => {
    if (!this.enabled || !this.page?.items.includes(note)) return;
    const house = stillHere(this.g.w, note);
    if (!house || (note.done && !this.canPlan(house, note.id))) return;
    return this.save(
      this.page.items.map((n) => (n === note ? { ...note, done: !note.done } : n)),
      false,
    );
  };

  async proof(item: World["archive"][number]) {
    if (!item.take) return;
    try {
      const take = await getTake(item.take);
      return localPainting(this.book, this.g.w, item, take);
    } catch {
      return;
    }
  }

  async inspect(item: World["archive"][number]) {
    if (!this.enabled || !item.take || !this.g.w.archive.includes(item)) return;
    const wait: Card = { kind: "checking" };
    this.open(wait);
    const note = await this.proof(item);
    if (!this.enabled || this.panel !== wait) return;
    if (note && stillHere(this.g.w, note)) return this.open({ kind: "save", note });
    this.panel = { kind: "list" };
    this.message = "现在无法核对本岛的这次改色，没有新增记忆。";
    this.g.notify();
  }

  async matches(note: Painting) {
    const item = this.g.w.archive.find((a) => a.take === note.take);
    const event = item && (await this.proof(item));
    return (
      !!event &&
      event.time === note.time &&
      event.turn === note.turn &&
      event.house === note.house &&
      event.born === note.born &&
      event.word === note.word &&
      !!stillHere(this.g.w, note)
    );
  }

  confirm = async (note: Note) => {
    if (!this.enabled || !this.page || this.panel?.kind !== "save" || this.panel.note !== note) return;
    const card = this.panel;
    const items = this.page.items.filter((n) => noteId(n) !== noteId(note));
    const count = items.filter((n) => n.kind === note.kind).length;
    const valid =
      note.kind === "color" ||
      (note.kind === "visit"
        ? !!card.house && stillHere(this.g.w, note) === card.house && count < 3
        : count < 8 && (await this.matches(note)));
    if (this.panel !== card || !this.enabled) return;
    if (!valid) {
      this.panel = { kind: "list" };
      this.message = "请先整理记忆或重新核对小屋。没有新增记录。";
      this.g.notify();
      return;
    }
    return this.save([note, ...items], false, note.kind === "visit" ? "visit" : "save");
  };
  forget = (note?: Note) => {
    if (!this.page || this.panel?.kind !== "forget" || this.panel.note !== note) return;
    return this.save(note ? this.page.items.filter((n) => n !== note) : [], this.page.paused, "forget");
  };

  cancelForget = async () => {
    if (this.busy || this.panel?.kind !== "retryForget") return;
    this.panel = { kind: "list" };
    await this.load();
  };

  retryForget = async () => {
    const { panel, page, book } = this;
    if (
      panel?.kind !== "retryForget" ||
      !page ||
      this.busy ||
      this.g.switching ||
      this.g.book.id !== book
    )
      return;
    // The failed transaction may have raced a different writer. Re-read before
    // retrying, and keep the revision check in the write transaction as well.
    await this.load();
    if (this.panel !== panel || this.book !== book || this.g.book.id !== book) return;
    const fresh = this.page?.items.find((n) => noteId(n) === noteId(panel.note));
    if (
      !this.editable ||
      this.page?.revision !== page.revision ||
      !fresh ||
      JSON.stringify(fresh) !== JSON.stringify(panel.note)
    ) {
      this.panel = { kind: "list" };
      if (!this.failure) this.message = "记忆或写入权限已变化，请重新确认。";
      this.g.notify();
      return;
    }
    this.panel = { kind: "forget", note: fresh };
    return this.forget(fresh);
  };

  use = async (note: Note, connectionId?: number) => {
    if (!this.enabled || !this.page?.items.includes(note)) return;
    if (note.kind === "visit" && !stillHere(this.g.w, note)) return;
    if (note.kind === "paint") {
      const card = this.panel;
      const proven = await this.matches(note);
      if (this.panel !== card || !this.enabled || !this.page?.items.includes(note)) return;
      if (!proven) {
        this.message = "现在无法核对这段经历。";
        this.g.notify();
        return;
      }
    }
    if (!this.enabled || !this.page?.items.includes(note) || this.occupied || this.g.draft.trim())
      return;
    this.g.leaveReplies();
    this.selected = {
      note,
      connectionId,
      word: note.kind === "color" ? note.word : undefined,
      text: this.prompt(note),
    };
    this.panel = undefined;
    this.g.panel();
    this.g.notify();
  };
  prompt(note: Note) {
    return note.kind === "color"
      ? "What color do I like?"
      : note.kind === "visit"
        ? "What did we plan?"
        : "What did we do together?";
  }
  explain = () => {
    const u = this.selected;
    if (!u) return;
    u.text =
      u.note.kind === "color" && u.word !== u.note.word
        ? "以你这次的改口为准，保存的颜色没变。"
        : sourceOf(u.note);
    u.paint = undefined;
    this.g.notify();
  };

  // Explicit, local, text-only use. Unknown questions must never fall through to
  // a remote adapter, nor can a saved color authorize a change on its own.
  respond(text: string, connectionId?: number) {
    const u = this.selected;
    if (!u) return;
    if (!this.enabled || u.connectionId !== connectionId || !this.page?.items.includes(u.note))
      return this.revoke();
    this.g.draftText("");
    u.paint = undefined;
    const line = text.trim().replace(/\s+/g, " ");
    if (/^forget (?:that|this|it|this one)[.!]*$/i.test(line))
      return this.open({ kind: "forget", note: u.note });
    if (/^(?:why|why that colou?r|how do you know)[?.!]*$/i.test(line)) return this.explain();
    u.text = "这里仅在本机回答。试试 " + this.prompt(u.note);
    if (
      u.note.kind === "visit" &&
      /^(?:what (?:did we plan|did we agree to do|was our plan|did we promise)|what['’]s our plan)[?.!]*$/i.test(
        line,
      )
    ) {
      u.text = visitText(this.g.w, u.note);
    } else if (
      u.note.kind === "paint" &&
      /^(?:what (?:did we do(?: together)?|did we change|happened|colou?r did we (?:use|paint the roof)|colou?r is (?:it|the roof) now))[?.!]*$/i.test(
        line,
      )
    ) {
      u.text = paintingText(this.g.w, u.note);
    } else if (u.note.kind === "color") {
      const word = colorMention(line);
      const question = colorQuestion(line);
      if (roofRequest(line)) {
        const house = one(this.g.w, this.g.selected);
        const issue = u.word && paintIssue(house, colors[u.word]);
        if (!u.word) u.text = "请先选一种颜色。";
        else if (!house || !cottage(house)) u.text = "请先点选一座小屋，再发一次指令。";
        else if (issue) u.text = issue;
        else {
          u.paint = {
            house,
            name: house.name,
            label: houseLabel(this.g.w, house),
            before: house.data.color,
            version: this.g.selectionVersion,
            word: u.word,
          };
          u.text = "用" + colorName(u.word) + "改 " + u.paint.label + " 屋顶？";
        }
      } else if (
        word !== undefined ||
        (question && !question[1]) ||
        /^what colou?r do i (?:like|prefer)[?.!]*$/i.test(line)
      ) {
        if (word !== undefined) {
          u.word = word || undefined;
          u.changed = !!word && word !== u.note.word;
        }
        u.text = u.word ? "You chose " + u.word + "." : "Which color do you mean?";
      }
    }
    this.g.notify();
  }

  paint = () => {
    const u = this.selected,
      p = u?.paint,
      g = this.g;
    if (!p || !u) return;
    u.paint = undefined;
    const e = one(g.w, g.selected);
    const value = colors[p.word];
    if (
      !this.enabled ||
      this.occupied ||
      g.draft.trim() ||
      !this.page?.items.includes(u.note) ||
      p.word !== u.word ||
      g.selectionVersion !== p.version ||
      e !== p.house ||
      !cottage(e) ||
      p.name !== e.name ||
      p.label !== houseLabel(g.w, e) ||
      e.data.color !== p.before ||
      paintIssue(e, value)
    ) {
      u.text = "目标或颜色变了。请重新选择，再发一次指令。";
      g.notify();
      return;
    }
    const work = blank("", "", [{ op: "change", id: e.id, data: { color: value } }]);
    work.origin = "control";
    work.paint = true;
    try {
      g.commit(work, "调整屋顶颜色", g.library);
      this.clear();
      g.toast(p.label + " 的屋顶已改为" + colorName(p.word) + "。");
    } catch {
      u.text = "没能改色，请检查小屋后再试。";
      g.notify();
    }
  };
}
