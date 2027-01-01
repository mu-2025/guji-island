import { colorName, colors, colorWord } from "./colors";
import type { ReplyTo, Work, World } from "./types";

export const followUpLimit = 5;
type Exchange = Pick<ReplyTo, "request" | "answer">;
// A player can stay in a conversation without quoting an old answer. The
// start marker exists only on this page and is never a wire or archive entry.
export type Reply = ReplyTo | { newTopic: true; selected?: never };
export const quoteOf = (reply?: Reply) => (reply && "request" in reply ? reply : undefined);
export type Dialogue = {
  connectionId?: number;
  used: number;
  isolated: boolean;
  earlier: Exchange[];
  choice?: { text: string; keep: boolean };
};

// Opt-in belongs to this exact quote. It cannot survive serialization, a fresh
// selection from the archive, or a switch to another world.
const sessions = new WeakMap<Reply, Dialogue>();
export const dialogue = (quote?: Reply) => quote && sessions.get(quote);

export function setDialogue(quote: Reply, enabled: boolean, connectionId?: number) {
  if (enabled && quoteOf(quote))
    sessions.set(quote, { connectionId, used: 0, isolated: false, earlier: [] });
  else sessions.delete(quote);
}

export function newTopic(previous: Reply): Reply | undefined {
  const session = dialogue(previous);
  if (!session) return;
  sessions.delete(previous);
  return emptyTopic(session.used, session.connectionId);
}

export function emptyTopic(used: number, connectionId?: number): Reply {
  const next: Reply = { newTopic: true };
  sessions.set(next, { connectionId, used, isolated: true, earlier: [] });
  return next;
}

export function continueDialogue(previous: Reply, next: ReplyTo) {
  const session = dialogue(previous);
  if (!session || session.used + 1 >= followUpLimit) return false;
  const quote = quoteOf(previous);
  sessions.set(next, {
    connectionId: session.connectionId,
    used: session.used + 1,
    isolated: session.isolated,
    earlier: quote ? [...session.earlier, { request: quote.request, answer: quote.answer }] : [],
  });
  return true;
}

// Only a short, explicit subject change warrants a choice. Never switch or
// submit on the strength of this heuristic, or take a suggestion from the AI.
export function askAboutTopic(reply: Reply, text: string, selectedName?: string) {
  const quote = quoteOf(reply);
  const session = dialogue(reply);
  if (!session || !quote) return false;
  const question = text.toLowerCase().replace(/\s+/g, " ");
  const match =
    /^(?:(?:why|how|where|what|when|who) (?:is|are|was|were|do|does|did|can|will)|tell me about|what about) (?:the |a |an )?([a-z]+)\b/.exec(
      question,
    );
  if (!match) return false;
  const word = match[1];
  if (colorWord(word)) return false;
  if (
    /^(?:i|we|you|he|she|it|they|this|that|these|those|my|our|your|his|her|their|its|there|one|another|more|now|colou?rs?|roof)$/.test(
      word,
    )
  )
    return false;
  const previous = [selectedName, quote.request, ...session.earlier.map((q) => q.request)];
  return !previous.some((line) => line?.toLowerCase().match(/[a-z]+/g)?.includes(word));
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

// An opt-in segment has at most five prior requests. Never read the assistant's
// wording, an inherited original goal, or turns outside this exact quote.
export function chosenColor(quote?: ReplyTo) {
  const session = dialogue(quote);
  if (!quote || !session) return;
  for (const { request } of [quote, ...session.earlier.slice().reverse()]) {
    const choice = colorMention(request);
    if (choice !== undefined) return choice;
  }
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
  /^(?:what (?:is|was) my favou?rite colou?r|what's my favou?rite colou?r|(?:what|which) colou?r (?:is my favou?rite|did i (?:say|choose|pick|like|prefer)))(?: now)?(?:,? and did you (?:paint|repaint) ([a-z][a-z'-]{0,40}))?[?!.]*$/i.exec(
    text.trim().replace(/’/g, "'").replace(/\s+/g, " "),
  );

// Called only after both write and completion checks accepted a read-only
// answer. An active segment has exclusively chat receipts up to this point.
export function recallColor(w: World, quote: ReplyTo | undefined, text: string, work: Work) {
  const match = colorQuestion(text);
  const previous = chosenColor(quote);
  if (previous === undefined) return;
  const stated = match ? undefined : colorMention(text);
  if (!match && !stated) return;
  const choice = stated || previous;
  if (work.coach && otherColor(JSON.stringify(work.coach), choice)) work.coach = undefined;
  // A correct acknowledgement can still have a stale language suggestion.
  if (!match && !otherColor(work.en + " " + work.cn, choice)) return;
  work.en = choice ? "You said " + choice + "." : "Which color do you mean?";
  work.cn = choice ? "你说的是" + colorName(choice) + "。" : "你指的是哪种颜色？";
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
