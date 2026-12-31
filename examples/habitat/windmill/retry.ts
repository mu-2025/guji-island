import { capture, forkSnapshot } from "../../../src/engine/snapshots";
import { num, one } from "../../../src/engine/types";
import { port } from "../../../src/engine/living/electricity";
import {
  startNight,
  adjust,
  readings,
  stepNight,
  dusk,
  length,
  type Adjustment,
  type Night,
} from "./scenario";

type Action = { minute: number; change: Adjustment };
type RecordAt = ReturnType<typeof stepNight>["record"] & { before: Night; after: Night; angle: number };
type Mode = "sandbox" | "playtest";
export type Round = { mode: Mode; night: Night; records: RecordAt[]; angle: number; actions: Action[] };
export type Retry = { minute: number; first: string | null };
const maxActions = 96;
export const initial = (mode: Mode = "sandbox"): Round => ({
  mode,
  night: startNight(),
  records: [],
  angle: 0,
  actions: [],
});
export function confirmChange(round: Round, change: Adjustment): Round {
  if (round.actions.length >= maxActions) throw Error("本轮已达调整上限，请先保存或重置。");
  if (round.night.world.minute >= dusk + length) throw Error("这一晚已经结束。");
  return apply(round, change);
}
export class ManualWind extends Error {
  constructor() {
    super("这份记录调整过风力，请在自由实验 night.html 中打开。");
  }
}
// A retry can include all 96 original edits plus exactly one alternate choice.
function apply(round: Round, change: Adjustment): Round {
  if (round.mode === "playtest" && change.op === "wind") throw new ManualWind();
  const night = adjust(round.night, change);
  return {
    ...round,
    night,
    actions: [...round.actions, { minute: night.world.minute, change: structuredClone(change) }],
  };
}
export function play(round: Round): Round {
  const before = round.night;
  const { next, record } = stepNight(before);
  const angle = round.angle + num(one(next.world, "mill")!, "rotorSpeed") * 120;
  return {
    ...round,
    night: next,
    angle,
    records: [...round.records, { ...record, before, after: next, angle }],
  };
}

export function currentPriority(n: Night) {
  const line = n.world.circuit!.loads.find((l) => l.priority > 0);
  return line ? port(line) : null;
}

export type Summary = { key: string; start: number; end: number; arrived?: number; fresh?: number };
export function compare(a: Summary, b: Summary) {
  if (!a.key || a.key !== b.key || a.start !== b.start || a.end !== b.end || a.start >= a.end) return;
  return {
    arrival: a.arrived != null && b.arrived != null ? b.arrived - a.arrived : undefined,
    freshness: a.fresh != null && b.fresh != null ? b.fresh - a.fresh : undefined,
  };
}

// The selected record owns the pre-step state, including edits already made
// during that minute. Replay later confirmed input in its original order.
export function retry(original: Round, choice: Retry) {
  if (original.actions.length > maxActions) throw Error("请从原局选择一次重试。");
  const index = choice.minute - dusk;
  const frame = original.records[index];
  if (!frame || frame.bill.minute !== choice.minute || choice.first === currentPriority(frame.before))
    throw Error("请选择已有账单，并只改一项优先级。");
  const at = capture({ id: "windmill", world: frame.before.world }, "重试起点");
  const branch = forkSnapshot(at);
  const end = original.night.world.minute;
  if (end - at.time > length || end <= at.time) throw Error("重试范围超出这一晚。");
  let alternate: Round = {
    mode: original.mode,
    night: { ...structuredClone(frame.before), world: branch.world },
    angle: original.records[index - 1]?.angle ?? 0,
    records: structuredClone(original.records.slice(0, index)),
    actions: structuredClone(original.actions.filter((a) => a.minute <= at.time)),
  };
  alternate = apply(alternate, { op: "priority", first: choice.first });
  while (alternate.night.world.minute < end) {
    alternate = play(alternate);
    for (const action of original.actions)
      if (action.minute === alternate.night.world.minute) alternate = apply(alternate, action.change);
  }
  const summary = (n: Night): Summary => ({
    key: at.key,
    start: at.time,
    end: n.world.minute,
    arrived: n.arrived,
    fresh: readings(n).fresh,
  });
  const left = summary(original.night),
    right = summary(alternate.night);
  return {
    choice,
    alternate,
    left,
    right,
    delta: compare(left, right),
    previous: currentPriority(frame.before),
  };
}

// Store only the bounded input journal for this synthetic scene. Reloads build
// the world and all receipts locally, without accepting imported world facts.
export const saveKey = "guji-habitat-windmill-v1";
export const journalKey = (round: Round) =>
  round.mode === "playtest" ? saveKey + "-playtest" : saveKey;
export function encode(round: Round, choice?: Retry) {
  return JSON.stringify({
    version: 1,
    minute: round.night.world.minute,
    actions: round.actions,
    choice,
  });
}
function exact(value: object, keys: string[]) {
  if (
    !value ||
    Array.isArray(value) ||
    typeof value !== "object" ||
    Object.keys(value).some((k) => !keys.includes(k))
  )
    throw Error("短局记录含有不支持的字段。");
}
export function replay(text: string, mode: Mode = "sandbox") {
  if (!text || text.length > 65536 || new TextEncoder().encode(text).byteLength > 65536)
    throw Error("短局记录为空或过大。");
  const input = JSON.parse(text);
  exact(input, ["version", "minute", "actions", "choice"]);
  if (
    input.version !== 1 ||
    !Number.isSafeInteger(input.minute) ||
    input.minute < dusk ||
    input.minute > dusk + length ||
    !Array.isArray(input.actions) ||
    input.actions.length > maxActions
  )
    throw Error("短局版本或回放范围不正确。");
  // The entry point, never an imported file, sets the experiment conditions.
  let round = initial(mode);
  for (const a of input.actions) {
    exact(a, ["minute", "change"]);
    if (
      !Number.isSafeInteger(a.minute) ||
      a.minute < round.night.world.minute ||
      a.minute > input.minute ||
      a.minute >= dusk + length
    )
      throw Error("调整时间无效。");
    const c = a.change;
    exact(
      c,
      c?.op === "wire"
        ? ["op", "port", "device"]
        : c?.op === "wind"
          ? ["op", "level"]
          : c?.op === "relation"
            ? ["op", "request"]
            : c?.op === "undo"
              ? ["op"]
              : ["op", "first"],
    );
    while (round.night.world.minute < a.minute) round = play(round);
    round = confirmChange(round, c);
  }
  while (round.night.world.minute < input.minute) round = play(round);
  if (input.choice !== undefined) exact(input.choice, ["minute", "first"]);
  return { round, comparison: input.choice === undefined ? undefined : retry(round, input.choice) };
}
