import { colorName, colors, colorWord } from "./colors";
import type { ReplyTo, Work, World } from "./types";

export const followUpLimit = 5;
type Exchange = Pick<ReplyTo, "request" | "answer">;
type Dialogue = { connectionId?: number; earlier: Exchange[] };

// Opt-in belongs to this exact quote. It cannot survive serialization, a fresh
// selection from the archive, or a switch to another world.
const sessions = new WeakMap<ReplyTo, Dialogue>();
export const dialogue = (quote?: ReplyTo) => quote && sessions.get(quote);

export function setDialogue(quote: ReplyTo, enabled: boolean, connectionId?: number) {
  if (enabled) sessions.set(quote, { connectionId, earlier: [] });
  else sessions.delete(quote);
}

export function continueDialogue(previous: ReplyTo, next: ReplyTo) {
  const session = dialogue(previous);
  if (!session || session.earlier.length + 1 >= followUpLimit) return false;
  const { request, answer } = previous;
  sessions.set(next, {
    connectionId: session.connectionId,
    earlier: [...session.earlier, { request, answer }],
  });
  return true;
}

// A correction we cannot resolve clears the choice. An unrelated question
// (for example "Why is Nest orange?") leaves it alone.
function colorMention(request: string) {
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

// Called only after both write and completion checks accepted a read-only
// answer. An active segment has exclusively chat receipts up to this point.
export function recallColor(w: World, quote: ReplyTo | undefined, text: string, work: Work) {
  const match =
    /^(?:what (?:is|was) my favou?rite colou?r|what's my favou?rite colou?r|(?:what|which) colou?r (?:is my favou?rite|did i (?:say|choose|pick|like|prefer)))(?: now)?(?:,? and did you (?:paint|repaint) ([a-z][a-z'-]{0,40}))?[?!.]*$/i.exec(
      text.trim().replace(/’/g, "'").replace(/\s+/g, " "),
    );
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
