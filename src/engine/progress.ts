import { Refused } from "./intent";
import { bindOrder, type Order } from "./outcomes";
import {
  distance,
  one,
  size,
  visible,
  visual,
  type Entity,
  type Library,
  type Work,
  type World,
} from "./types";

const person = (e: Entity) => ({ ref: e, id: e.id, name: e.name, born: e.born, visual: visual(e) });
export function observeAction(w: World, turn?: number) {
  const matches = w.orders?.filter((o) => o.turn === turn);
  if (!turn || matches?.length !== 1) return;
  const order = matches[0];
  const actor = one(w, order.actor),
    target = one(w, order.target);
  if (actor && target && visible(actor) && visible(target))
    return {
      kind: "action" as const,
      turn,
      actor: person(actor),
      target: person(target),
      stock: order.stock,
    };
}
type Action = NonNullable<ReturnType<typeof observeAction>>;

// Only start following a new, unambiguous order. Progress questions can
// never authorize another call, a second move or an inventory transfer.
export function checkRoute(w: World, lib: Library, work: Work, binding: ReturnType<typeof bindOrder>) {
  if (!binding) return;
  const deny = () => {
    throw new Refused("这次没有发出行动。请核对行动者和目的地后再试。");
  };
  if ("status" in binding) throw new Refused(binding.cn);
  const op = work.ops[0];
  if (
    work.laws.length ||
    work.species.length ||
    work.uses?.length ||
    work.revisions?.length ||
    work.ops.length > 1
  )
    return deny();
  if (!op) return;
  const target = one(w, binding.target);
  if (!target) return deny();
  if (
    op.op === "task" &&
    op.control?.to === binding.actor + ".follow" &&
    op.control.value === binding.target &&
    Object.keys(op).every((k) => ["op", "name", "control"].includes(k)) &&
    Object.keys(op.control).every((k) => ["to", "value", "minutes"].includes(k))
  )
    return;
  if (
    op.op !== "move" ||
    op.id !== binding.actor ||
    Object.keys(op).some((k) => !["op", "id", "x", "z"].includes(k)) ||
    typeof op.x !== "number" ||
    typeof op.z !== "number" ||
    !(distance({ x: op.x, z: op.z }, target) <= lib[visual(target)].radius * size(target) + 0.38)
  )
    deny();
}

export function progress(w: World, a: Action) {
  const unknown = {
    en: "I can't verify that action now.",
    cn: "找不到足够的记录，暂时无法确认这次行动。",
  };
  for (const p of [a.actor, a.target]) {
    const e = one(w, p.id);
    if (!e || e !== p.ref || e.name !== p.name || e.born !== p.born || visual(e) !== p.visual)
      return unknown;
  }
  const matches = (o: Order) =>
    o.turn === a.turn && o.actor === a.actor.id && o.target === a.target.id && o.stock === a.stock;
  const current = w.orders?.find(matches);
  const receipt = w.history.findLast(
    (t) =>
      t.source === "system" &&
      t.parents.length === 1 &&
      t.parents[0] === a.turn &&
      t.actors.length === 2 &&
      t.actors[0] === a.actor.id &&
      t.actors[1] === a.target.id &&
      t.status,
  );
  const line = w.archive.find((item) => item.turn === a.turn);
  if (!current) {
    // Disappearance alone never proves arrival. A final engine receipt can
    // survive eviction of the corresponding chat line.
    if (
      receipt &&
      (receipt.status === "completed" || receipt.status === "failed") &&
      (!line ||
        (line.status === receipt.status && line.answer === receipt.en && line.cn === receipt.title))
    )
      return { en: receipt.en, cn: receipt.title };
    return unknown;
  }
  if (line && line.status === current.stage) return { en: line.answer, cn: line.cn };
  if (receipt && receipt.status === current.stage) return { en: receipt.en, cn: receipt.title };
  const states = {
    waiting: { en: "Waiting for the start.", cn: "正在等触发条件。" },
    queued: { en: "Move queued. No steps yet.", cn: "已排队，还没迈步。" },
    running: { en: a.actor.name + " is moving.", cn: a.actor.name + " 正在移动。" },
    partial: { en: "Nearby, but no delivery yet.", cn: "已经靠近，还没确认交付。" },
  };
  return states[current.stage];
}
export const progressQuestion = (text: string) =>
  /^(?:are (?:we|they|you) there(?: yet)?|is (?:it|he|she) there(?: yet)?|(?:is it|are we) (?:done|finished)(?: yet)?|did (?:you|we|they|it) (?:deliver (?:it|the fruit|the serving)|arrive|finish)|has it arrived|what (?:happened|is happening)|how (?:is it going|far are we)|continue|go on)[?.!]*$/i.test(
    text.trim().replace(/\s+/g, " "),
  );
