import { colorName, colors, colorWord } from "./colors";
import type { ReplyTo, Work, World } from "./types";

export const conversationLimit = 6;
export const conversationChars = 2500;
export type Exchange = Pick<ReplyTo, "request" | "answer">;

// Opt-in in-memory sliding conversation window scoped to one page, one world
// and one AI connection. Default is single-turn (off); never serialized into
// saves, backups, takes or wire metadata.
export class DialogueWindow {
  private items: Exchange[] = [];
  private connectionId?: number;
  private bound = false;
  private isolated = false;
  private on = false;
  private origin?: string;

  get enabled() {
    return this.on;
  }
  get turns(): Exchange[] {
    return this.on ? [...this.items] : [];
  }
  get active() {
    return this.on && this.items.length > 0;
  }
  get fresh() {
    return this.isolated;
  }
  get connection() {
    return this.connectionId;
  }

  private trim() {
    const chars = () => this.items.reduce((n, q) => n + q.request.length + q.answer.length, 0);
    while (
      this.items.length > conversationLimit ||
      (this.items.length > 1 && chars() > conversationChars)
    )
      this.items.shift();
  }

  start(connectionId?: number, seed?: ReplyTo) {
    this.sync(connectionId);
    this.on = true;
    this.bound = true;
    this.connectionId = connectionId;
    this.isolated = false;
    if (seed) {
      this.origin ??= seed.original || seed.request;
      const last = this.items.at(-1);
      if (!last || last.request !== seed.request || last.answer !== seed.answer) {
        this.items.push({ request: seed.request, answer: seed.answer });
        this.trim();
      }
    }
  }

  stop() {
    this.on = false;
    this.items = [];
    this.isolated = false;
    this.origin = undefined;
  }

  sync(connectionId?: number) {
    if (!this.bound) {
      this.bound = true;
      this.connectionId = connectionId;
      return false;
    }
    if (this.connectionId === connectionId) return false;
    const had = this.on || this.items.length > 0;
    this.on = false;
    this.items = [];
    this.origin = undefined;
    this.connectionId = connectionId;
    this.isolated = had;
    return had;
  }

  push(request: string, answer: string, connectionId?: number) {
    if (!this.on) return;
    this.sync(connectionId);
    if (!this.on) return;
    this.origin ??= request;
    this.items.push({ request, answer });
    this.trim();
  }

  reset(isolated = true) {
    this.items = [];
    this.isolated = isolated;
    this.origin = undefined;
    if (!isolated) {
      this.on = false;
      this.bound = false;
      this.connectionId = undefined;
    }
  }

  contextFor(connectionId?: number, quote?: ReplyTo) {
    this.sync(connectionId);
    if (!this.on)
      return { conversation: [] as Exchange[], isolated: this.isolated, latestQuote: undefined };
    const list = [...this.items];
    // Avoid sending the exact quoted turn twice when replying to the latest answer.
    const last = list.at(-1);
    if (quote && last && last.request === quote.request && last.answer === quote.answer) list.pop();
    const latestQuote: ReplyTo | undefined =
      quote ??
      (last
        ? {
            original: this.origin || last.request,
            request: last.request,
            answer: last.answer,
          }
        : undefined);
    return { conversation: list, isolated: this.isolated, latestQuote };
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
      work.en += " I didn't repaint " + targets[0].name + " in this chat.";
      work.cn += "这段对话里我没给 " + targets[0].name + " 重新上色。";
    } else {
      work.en += " Which object do you mean?";
      work.cn += "你指的是哪个物件？";
    }
  }
}
