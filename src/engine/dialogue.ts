import type { ReplyTo } from "./types";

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
