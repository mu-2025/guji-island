import type { Line, Take } from "../cinema/memory";
import { colorName, colors, cottage, paintIssue, paintResult } from "./colors";
import type { Painting, Visit } from "./notebook";
import { one, visible, type Entity, type World } from "./types";

const singleHouse = (w: World, id: string) => {
  const e = one(w, id);
  return e && cottage(e) && visible(e) && w.entities.filter((x) => x.id === id).length === 1
    ? e
    : undefined;
};
const named = (value: unknown) => Object.keys(colors).find((k) => colors[k] && colors[k] === value);

// A checked local repaint has a receipt but no chat line. Don't fall back to an
// earlier color if the house or its visible color has changed since that receipt.
export function lastCaption(w: World) {
  const t = w.history.findLast(
    (e) => !e.operation || (e.operation === "paint" && e.status === "completed"),
  );
  if (!t?.operation) return t;
  if (t.source !== "player" || t.actors.length !== 1) return;
  const house = singleHouse(w, t.actors[0]);
  if (!house) return;
  try {
    const now = paintResult(house, String(house.data.color));
    if (now.en === t.en && now.cn === t.title) return t;
  } catch {
    // Covered or unknown color.
    return;
  }
}

function receipt(w: World, item: Line, id: string) {
  const t = w.history.find((e) => e.no === item.turn);
  return (
    t &&
    t.source === "player" &&
    t.status === "completed" &&
    !t.operation &&
    !t.rule &&
    t.time === item.time &&
    t.actors.length === 1 &&
    t.actors[0] === id &&
    t.en === item.answer &&
    item.status === "completed" &&
    item.origin === "typed" &&
    !!item.take
  );
}

// Read from a verified local replay, never from what a model says happened.
// Import strips the local marker. Rebinding an old replay to a new island fails.
export function localPainting(book: string, w: World, item: Line, take?: Take): Painting | undefined {
  if (
    !take ||
    take.legacy ||
    take.roofOn !== book ||
    take.key !== item.take ||
    !item.turn ||
    !w.archive.includes(item) ||
    take.targets.length !== 1 ||
    take.rules.length ||
    take.before.seed !== w.seed ||
    take.after.seed !== w.seed ||
    take.after.serial !== item.turn ||
    take.before.serial + 1 !== item.turn ||
    take.after.minute !== item.time ||
    take.before.minute !== item.time
  )
    return;
  const id = take.targets[0];
  const before = singleHouse(take.before, id),
    after = singleHouse(take.after, id);
  if (
    !before ||
    !after ||
    before.born !== after.born ||
    before.name !== after.name ||
    after.cause !== item.turn ||
    !receipt(w, item, id)
  )
    return;
  const word = named(after.data.color);
  if (
    !word ||
    paintIssue(before, colors[word]) ||
    after.fx.color != null ||
    after.data.tint ||
    Object.keys(after.data).length !== Object.keys(before.data).length ||
    Object.keys(before.data).some((k) => k !== "color" && after.data[k] !== before.data[k])
  )
    return;
  return {
    kind: "paint",
    take: take.key,
    turn: item.turn,
    house: id,
    born: before.born,
    time: item.time,
    word,
  };
}

// Even the same name, id and birth minute can reappear after removal.
// Once the trace has a gap or an ambiguous edit we stop identifying the house.
export function stillHere(w: World, n: Visit | Painting): Entity | undefined {
  const house = singleHouse(w, n.house);
  if (!house || house.born !== n.born) return;
  const since = n.kind === "visit" ? n.since : n.turn;
  if (w.serial < since || w.minute < n.time) return;
  if (n.kind === "paint") {
    const item = w.archive.find((a) => a.take === n.take && a.turn === n.turn && a.time === n.time);
    if (
      !item ||
      !receipt(w, item, house.id) ||
      item.answer !== house.name + "'s roof is now " + n.word + "."
    )
      return;
  }
  const later = w.history.filter((t) => t.no > since);
  if (later.length !== w.serial - since) return;
  for (const [i, t] of later.entries()) {
    if (t.no !== since + i + 1) return;
    if (!t.actors.includes(house.id)) continue;
    if (t.source !== "player" || t.actors.length !== 1) return;
    if (t.operation === "paint" && t.facts?.length === 1) continue;
    const item = w.archive.find((a) => a.turn === t.no);
    if (
      !item ||
      !receipt(w, item, house.id) ||
      !Object.keys(colors).some(
        (k) => colors[k] && item.answer === house.name + "'s roof is now " + k + ".",
      )
    )
      return;
  }
  return house;
}

// These labels describe the current scene. Only the verified identity is saved.
export function houseLabel(w: World, house: Entity) {
  const same = w.entities.filter((e) => e.name === house.name && cottage(e) && visible(e));
  if (same.length < 2) return house.name;
  return `${house.name} #${same.indexOf(house) + 1} (${+house.x.toFixed(1)}, ${+house.z.toFixed(1)})`;
}

export function paintingText(w: World, n: Painting) {
  const h = stillHere(w, n);
  if (!h) return "现在无法核对这段经历。";
  const now = named(h.data.color);
  const label = houseLabel(w, h);
  const roof = label === h.name ? h.name + "'s roof" : "the roof of " + label;
  const past = "We painted " + roof + " " + n.word + ". ";
  if (h.fx.color != null || h.data.tint || Number(h.data.opacity ?? 1) <= 0 || !now)
    return past + "现在的颜色还无法核对。";
  return past + "It is " + now + " now.";
}
export function visitText(w: World, n: Visit) {
  const h = stillHere(w, n);
  if (!h) return "请重新选择约定的小屋。";
  const label = houseLabel(w, h);
  return n.done
    ? "You marked the visit to " + label + " as done."
    : "We planned to visit " + label + ".";
}
export const eventLabel = (n: Painting) => "一起把屋顶刷成了" + colorName(n.word);
