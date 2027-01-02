import { colorName, colors, colorWord } from "./colors";
import { num, one, visible, visual, type ReplyTo, type Work, type World } from "./types";

export const conversationLimit = 6;
export const conversationChars = 2500;
export type Exchange = Pick<ReplyTo, "request" | "answer">;
export type PaintReceipt = {
  id: string;
  born: number;
  name: string;
  visual: string;
  color?: string;
  en?: string;
  cn?: string;
};

function clip(text: string, max: number) {
  if (text.length <= max) return text;
  if (max <= 1) return text.slice(0, Math.max(0, max));
  return text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "") + "…";
}

function bound(request: string, answer: string): Exchange {
  if (request.length + answer.length <= conversationChars) return { request, answer };
  const half = Math.floor(conversationChars / 2);
  const answerLimit =
    request.length <= half ? conversationChars - request.length : Math.min(answer.length, half);
  const requestLimit = conversationChars - answerLimit;
  return { request: clip(request, requestLimit), answer: clip(answer, answerLimit) };
}

// In-memory sliding conversation window scoped to one page, one world and one
// AI connection. Never serialized into saves, backups, takes or wire metadata.
export class DialogueWindow {
  private items: Exchange[] = [];
  private paints = new Map<string, PaintReceipt>();
  private connectionId?: number;
  private bound = false;
  private isolated = false;

  get turns(): Exchange[] {
    return [...this.items];
  }
  get active() {
    return this.items.length > 0;
  }
  get fresh() {
    return this.isolated;
  }
  get connection() {
    return this.connectionId;
  }

  // Returns true only when switching away from an already-bound connection.
  sync(connectionId?: number) {
    if (!this.bound) {
      this.bound = true;
      this.connectionId = connectionId;
      return false;
    }
    if (this.connectionId === connectionId) return false;
    this.items = [];
    this.paints.clear();
    this.connectionId = connectionId;
    this.isolated = true;
    return true;
  }

  push(request: string, answer: string, connectionId?: number, preserveConnection = false) {
    if (!preserveConnection) this.sync(connectionId);
    this.items.push(bound(request, answer));
    const chars = () => this.items.reduce((n, q) => n + q.request.length + q.answer.length, 0);
    while (this.items.length > conversationLimit || chars() > conversationChars)
      this.items.shift();
  }

  recordPaint(w: World, work: Work) {
    if (work.paint) {
      const op = work.ops[0];
      const e = one(w, op?.id);
      const last = w.archive.at(-1);
      if (
        e &&
        last?.status === "completed" &&
        typeof op?.data?.color === "string" &&
        e.data.color === op.data.color
      ) {
        this.paints.set(e.id, {
          id: e.id,
          born: e.born,
          name: e.name,
          visual: visual(e),
          color: op.data.color,
          en: last.answer,
          cn: last.cn,
        });
        return;
      }
    }
    for (const op of work.ops) {
      if (
        (op.op === "change" && (op.data?.color != null || op.data?.tint != null)) ||
        op.op === "revise"
      ) {
        const e = one(w, op.id);
        if (e) this.paints.set(e.id, { id: e.id, born: e.born, name: e.name, visual: visual(e) });
      }
    }
  }

  reset(isolated = true) {
    this.items = [];
    this.paints.clear();
    this.isolated = isolated;
    if (!isolated) {
      this.bound = false;
      this.connectionId = undefined;
    }
  }

  contextFor(connectionId?: number, quote?: ReplyTo) {
    this.sync(connectionId);
    const list = [...this.items];
    // Avoid sending the exact quoted turn twice when replying to the latest answer.
    const last = list.at(-1);
    const quoted = quote && bound(quote.request, quote.answer);
    if (quoted && last && last.request === quoted.request && last.answer === quoted.answer) list.pop();
    return { conversation: list, isolated: this.isolated, paints: new Map(this.paints) };
  }
}

// A correction we cannot resolve clears the choice. An unrelated question
// (for example "Why is Nest orange?") leaves it alone.
export function colorMention(request: string) {
  const line = request
    .trim()
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .replace(/[.!]+$/, "")
    .replace(/[.,!] (?:please )?(?:don't|do not) paint anything$/, "")
    .replace(/,? please$/, "");
  if (/^i (?:want|would like) to |^i'd like to /.test(line)) return;
  const value = line
    .replace(/^(?:actually|no),? /, "")
    .replace(
      /^(?:my favou?rite colou?r is|i (?:mean|meant|prefer|choose|pick|like|love|want|would like)|i'd like) /,
      "",
    )
    .replace(/ (?:instead|is my favou?rite(?: colou?r)?)$/, "");
  if (colorWord(value)) return colors[value] ? value : null;
  if (
    value !== line ||
    colorWord(line.split(/[?,？/]/, 1)[0]) ||
    /^(?:not |no more |maybe |perhaps |neither\b|what about |how about |i changed my mind|forget (?:it|that|my favou?rite))/.test(
      line,
    ) ||
    /^i (?:haven't chosen|(?:don't|do not|no longer) (?:like|want|prefer))\b/.test(line) ||
    /^(?:[a-z]+ ){1,2}(?:or|and) [a-z ]{1,40}\??$/.test(line)
  )
    return null;
}

// Read player utterances in the current in-memory sliding window (plus an
// explicit quote), falling back to verified island memory only when the
// current session neither stated nor withdrew a color.
// Priority: current quote/L1 window > L2 long-term memory.
export function chosenColor(
  history: readonly Exchange[],
  quote?: ReplyTo,
  remembered?: string,
) {
  if (quote) {
    const quoted = colorMention(quote.request);
    if (quoted !== undefined) return quoted;
  }
  for (let i = history.length - 1; i >= 0; i--) {
    const choice = colorMention(history[i].request);
    if (choice !== undefined) return choice;
  }
  return remembered;
}

// Match whole palette names, including "mint green" and "sky blue", before
// their shorter components. Only the local palette supplies these words.
const names = Object.keys(colors).sort((a, b) => b.length - a.length);
const shades = new RegExp("\\b(?:" + names.join("|") + ")\\b|" + names.map(colorName).join("|"), "g");
function otherColor(text: string, choice: string | null) {
  return text
    .toLowerCase()
    .match(shades)
    ?.some((s) => !choice || (s !== choice && s !== colorName(choice)));
}

export const colorQuestion = (text: string) =>
  /^(?:what (?:is|was) my favou?rite colou?r|what's my favou?rite colou?r|(?:what|which) colou?r (?:is my favou?rite|do i (?:like|prefer)|did i (?:say|choose|pick|like|prefer)))(?: now)?(?:,? and did you (?:paint|repaint) ([a-z][a-z'-]{0,40}))?[?!.]*$/i.exec(
    text.trim().replace(/’/g, "'").replace(/\s+/g, " "),
  );

// Called only after both write and completion checks accepted a read-only answer.
export function recallColor(
  w: World,
  history: readonly Exchange[],
  quote: ReplyTo | undefined,
  text: string,
  work: Work,
  remembered?: string,
  paints?: ReadonlyMap<string, PaintReceipt>,
) {
  const match = colorQuestion(text);
  const local = chosenColor(history, quote);
  const previous = local !== undefined ? local : remembered;
  if (previous === undefined) return;
  const stated = match ? undefined : colorMention(text);
  if (!match && !stated) return;
  const choice = stated || previous;
  const fromMemory = !!match && local === undefined && !!choice;
  if (work.coach && otherColor(JSON.stringify(work.coach), choice)) work.coach = undefined;
  // A correct acknowledgement can still have a stale language suggestion.
  if (!match && !otherColor(work.en + " " + work.cn, choice)) return;
  work.en = choice
    ? (fromMemory ? "You like " : "You said ") + choice + "."
    : "Which color do you mean?";
  work.cn = choice
    ? (fromMemory ? "你喜欢的颜色是" : "你说的是") + colorName(choice) + "。"
    : "你指的是哪种颜色？";
  if (match?.[1]) {
    const targets = w.entities.filter((e) => e.name.toLowerCase() === match[1].toLowerCase());
    if (targets.length === 1) {
      const target = targets[0];
      const receipt = paints?.get(target.id);
      const same = receipt && receipt.born === target.born;
      if (!same) {
        work.en += " I didn't repaint " + target.name + " in this chat.";
        work.cn += "这段对话里我没给 " + target.name + " 重新上色。";
      } else if (
        receipt.en &&
        receipt.cn &&
        receipt.color &&
        receipt.name === target.name &&
        receipt.visual === visual(target) &&
        visible(target) &&
        num(target, "opacity", 1) > 0 &&
        String(target.data.color).toLowerCase() === receipt.color.toLowerCase() &&
        !target.data.tint &&
        target.fx.color == null
      ) {
        work.en += " Yes, " + receipt.en;
        work.cn += "是的，" + receipt.cn;
      }
    } else {
      work.en += " Which object do you mean?";
      work.cn += "你指的是哪个物件？";
    }
  }
}
