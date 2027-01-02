import type { Exchange } from "../engine/dialogue";
import type { MemorySummary } from "../engine/memories";
import type { Library, Recipe, ReplyTo, World } from "../engine/types";
import { lite } from "../edition";
import { permitted } from "./browserAI";
import { browserTurn, requestRaw, studioAvailable } from "./protocol";

// In-process dispatch only. Adapters project the snapshot before transport.
type Turn = {
  connectionId?: number;
  world: World;
  library: Library;
  text: string;
  selected?: string;
  audio?: string;
  recipes: Recipe[];
  replyTo?: ReplyTo;
  conversation?: Exchange[];
  isolated?: boolean;
  memories?: MemorySummary;
  readOnly?: boolean;
  signal: AbortSignal;
  progress: (length: number, heard: string, preview: string) => void;
};

export function canPropose(id?: number) {
  return !lite ? studioAvailable() : permitted(id);
}

export async function requestProposal(turn: Turn) {
  const {
    connectionId,
    world,
    library,
    text,
    selected,
    signal,
    replyTo,
    conversation,
    isolated,
    memories,
    readOnly,
  } = turn;
  signal.throwIfAborted();
  if (!lite)
    return requestRaw(
      world,
      library,
      text,
      selected,
      turn.audio,
      signal,
      turn.progress,
      turn.recipes,
      undefined,
      replyTo,
      conversation,
      isolated,
      memories,
      readOnly,
    );
  if (connectionId == null || !permitted(connectionId)) throw Error("AI 配置已变更，请重新发送。");
  const result = await browserTurn(
    connectionId,
    world,
    library,
    text,
    selected,
    signal,
    replyTo,
    conversation,
    memories,
    readOnly,
  );
  signal.throwIfAborted();
  if (!permitted(connectionId)) throw Error("AI 配置已变更，请重新发送。");
  return result;
}
