import { worldY } from "./position";
import { paintResult } from "./colors";
import { key } from "./properties";
import {
  distance,
  movable,
  one,
  size,
  trace,
  visible,
  visual,
  type Entity,
  type Library,
  type World,
  type Work,
  type Trace,
} from "./types";

export type Status = "chat" | "waiting" | "queued" | "running" | "partial" | "completed" | "failed";
type Result = { status: Status; en: string; cn: string };
function result(status: Status, en: string, cn: string): Result {
  return { status, en, cn };
}

// Only the engine builds these bindings. A proposed destination, a name in
// @@reply or a matching animation does not identify the player's target.
export type Order = {
  actor: string;
  target: string;
  turn: number;
  rule?: string;
  program?: string;
  stock?: "fruit" | "servings";
  move?: boolean;
  stage: "waiting" | "queued" | "running" | "partial";
  idle: number;
  age: number;
};
const confirmation =
  /^(?:yes(?:,? (?:please|do it|go ahead))?|ok|okay|sure|go ahead|do it|please do|confirm|again)[.! ]*$/i;
export const confirmationOnly = (text: string) => confirmation.test(text.trim());
const action =
  /\b(?:walk|go|run|fly|swim|move|approach|reach|follow|bring|take|deliver|carry|give|hand|eat|feed|catch|fetch|collect|hunt|swallow|chase)\b/i;
export function staleConfirmation(w: World, text: string, original?: string) {
  if (!confirmationOnly(text)) return false;
  const last = w.archive.at(-1);
  const prior = original || last?.replyOnly?.original || last?.request;
  return !!prior && action.test(prior);
}
export function chat(request: string) {
  const line = request
    .trim()
    .replace(/’/g, "'")
    .replace(/^(?:hey guji |guji, )/i, "");
  const polite = /^(?:can|could|would|will) you /i;
  const s = line.replace(polite, "").replace(/^please[ ,]+/i, "");
  if (/[?？]/.test(line) && !polite.test(line)) return true;
  if (confirmation.test(s) || /^(?:yes|no|nope|actually|instead|i meant|i mean)\b/i.test(s)) return true;
  if (/\binstead[.! ]*$/i.test(s)) return true;
  // A polite lead-in can ask for an explanation rather than an object.
  if (/^(?:i want|i'd like|i would like) to (?:know|understand|ask|learn|hear|find out)\b/i.test(s))
    return true;
  if (
    /^(?:give me|i want|i'd like|i would like) (?:an? |some |another )?(?:hint|explanation|reason|advice|answer|idea|suggestion|example|description|information)s?\b/i.test(
      s,
    )
  )
    return true;
  if (/\b(?:don't|dont|do not|never|not|won't|wouldn't|shouldn't|can't|cannot)\b/i.test(s)) return true;
  if (/^(?:can|could|would|will|should|shall|may|might|do|have (?:i|you|we|they)|had)\b/i.test(s))
    return true;
  if (/^when .+,\s*(?:make|let|turn|start|stop|give|set|add|create|move|play)\b/i.test(s)) return false;
  return (
    /^(?:my favou?rite|i (?:am|like|love|prefer|feel|think|miss|wonder)|you are|let's chat|hi|hello|hey|good (?:morning|evening|night)|thanks?|thank you|bye|tell me|explain|describe|remember|what|where|why|who|how|when|which|is|are|did|does|has|was|were)\b/i.test(
      s,
    ) || /\bis my favou?rite\b/i.test(s)
  );
}
function lookup(w: World, lib: Library, words: string) {
  const name = words.replace(/^(?:the|my|a|an) /, "");
  const exact = w.entities.filter((e) => e.name.toLowerCase() === name);
  return exact.length
    ? exact
    : w.entities.filter((e) => {
        const spec = lib[visual(e)];
        return [e.id, e.kind, spec.en, ...(spec.aliases ?? [])].some((s) => s.toLowerCase() === name);
      });
}
type Binding = Pick<Order, "actor" | "target" | "stock">;
export function bindOrder(
  w: World,
  lib: Library,
  request: string,
  selected?: string,
): Binding | Result | undefined {
  const s = request
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ")
    .replace(/^(?:please |can you |could you |would you |let |have |make |ask )+/, "")
    .replace(/ (?:now|please|for me)$/, "");
  if (
    /^(?:what|where|why|who|how|when|which|did|does|can|is|are)\b/.test(s) ||
    (/\d/.test(s) && /[(),=]/.test(s))
  )
    return;
  const m = s.match(
    /^(?:(.+?) (?:to )?)?(?:(?:walk|go|run|fly|swim|move|head) (?:over )?(?:to|towards?|near|beside|next to)|reach|approach|follow|(?:bring|deliver|give|take|carry|hand) (?:one |a |the )?(fruit|serving) to) (.+)$/,
  );
  if (!m || /\b(?:when|if|whenever|and|then|don't|not)\b/.test(s)) return;
  const actors =
    !m[1] || /^(?:it|this|him|her|them|this one)$/.test(m[1])
      ? w.entities.filter((e) => e.id === selected)
      : lookup(w, lib, m[1]);
  const targets = lookup(w, lib, m[3]);
  if (actors.length !== 1)
    return result("failed", "Select one actor and try again.", "请先选中一个行动者，再下指令。");
  if (!targets.length)
    return result("failed", "I couldn't find that target.", "找不到目标，请检查名称或重新选择。");
  if (targets.length !== 1)
    return result(
      "failed",
      "Several targets match. Give one a unique name.",
      "有多个同名目标，请先给其中一个改名。",
    );
  const [a] = actors,
    [b] = targets;
  if (a === b || !visible(a) || !visible(b))
    return result("failed", "Choose a different, visible target.", "请指定另一个可见的目标。");
  if (!movable(a)) return locked();
  return {
    actor: a.id,
    target: b.id,
    stock: m[2] ? (m[2] === "fruit" ? "fruit" : "servings") : undefined,
  };
}
const locked = () =>
  result("failed", "The actor's position is locked.", "行动者的位置已锁定，请先解锁。");
const missing = () =>
  result("failed", "The actor or target is no longer available.", "行动者或目标已消失，行动中止。");
const cancelled = () => result("failed", "The action was interrupted.", "行动已中断，未确认完成。");
const noStock = () => result("failed", "No stock to deliver.", "行动者没有可交付的库存。");
const queued = () => result("queued", "Move queued. No steps yet.", "已收到移动指令，还没迈步。");
const waiting = (cue: string) =>
  result("waiting", "Waiting for “" + cue + "”.", "等待口令「" + cue + "」。");

function condition(control: import("./living/programs").Control) {
  const test = control.when?.[0];
  if (test)
    return result(
      "waiting",
      "Waiting for a condition on " + test.read + ".",
      "等待条件 · " + test.read + " " + test.op + " " + String(test.value),
    );
  if (control.delay)
    return result(
      "waiting",
      "Waiting for the scheduled start.",
      "延迟 " + control.delay + " 分钟后执行。",
    );
  return result("queued", "Instruction queued.", "指令已排队，等待世界推进。");
}

export function receipt(
  w: World,
  work: Work,
  request: string,
  binding?: Binding | Result,
): Result | undefined {
  // Only a checked single paint instruction sets this local flag. Read the
  // actual color again after world effects have been reapplied.
  if (work.paint) {
    const op = work.ops[0];
    return paintResult(one(w, op.id), String(op.data?.color), work.paint === "brighter");
  }
  if (!work.proposal && work.ops[0]?.op === "hunt") return result("queued", work.en, work.cn);
  if (!work.proposal) return;
  const { ops, laws } = work;
  if (!ops.length && !laws.length && !work.species.length) {
    const question = /^(?:which|what|where|should|would|could|do|can|shall|may)\b[^.!?]*\?$/i.test(
      work.en,
    );
    if (!binding && (chat(request) || work.proposal.chatReply)) return result("chat", work.en, work.cn);
    if (question) return result("chat", work.en, "请补充说明，世界尚未改变。");
    if (binding && "status" in binding) return binding;
    return result("failed", "No action started. Please try again.", "没有可执行的操作，世界没有改变。");
  }
  if (binding && "status" in binding) return binding;
  const rule = laws.length === 1 ? laws[0] : undefined;
  const cue = rule && w.laws.find((l) => l.id === rule.id)?.cues?.[0];
  if (binding) {
    const { actor, target, stock } = binding;
    const a = one(w, actor),
      b = one(w, target);
    if (!a || !b || ops.some((p) => p.op === "remove" && (p.id === actor || p.id === target)))
      return missing();
    const move = a.action === "moving" && !!a.dest && ops.some((p) => p.op === "move" && p.id === actor);
    const follow = w.programs?.findLast((p) =>
      ops.some(
        (o) =>
          o.control?.to === actor + ".follow" &&
          o.control.value === target &&
          p.spec.to === o.control.to &&
          p.spec.value === target &&
          (!o.id || p.id === o.id),
      ),
    );
    if (move || rule || follow) {
      interrupt(w, actor, "cancelled");
      const test = follow?.spec.when?.[0];
      const stage = (cue || test || follow?.spec.delay) && !move ? "waiting" : "queued";
      (w.orders ??= []).push({
        ...binding,
        turn: w.serial + 1,
        move,
        rule: rule?.id,
        program: follow?.id,
        stage,
        idle: 0,
        age: 0,
      });
      if (stage === "waiting") return cue ? waiting(cue) : condition(follow!.spec);
      if (move) return queued();
      return result(
        "queued",
        "Instruction saved. Waiting for movement.",
        "已记录指令，尚未观察到移动。",
      );
    }
    if (stock && Number(a.data[stock] ?? 0) < 1) return noStock();
    const control = ops.find((o) => o.control)?.control;
    if (control) return condition(control);
    return result("partial", "Edits applied. No movement verified.", "已应用编辑，未确认移动或到达。");
  }
  if (cue) return waiting(cue);
  if (laws.length)
    return result(
      "waiting",
      "Rule saved. Its effects depend on the next steps.",
      "法则已保存，等待条件生效。",
    );
  const control = ops.find((o) => o.control)?.control;
  if (control) {
    return condition(control);
  }
  if (ops.some((o) => o.op === "move" && one(w, o.id)?.action === "moving")) return queued();
  if (ops.some((o) => o.op === "signal"))
    return result("queued", "Cue received.", "已收到口令，等待法则运行。");
  if (!ops.length)
    return result("partial", "Design saved. Nothing was placed.", "造型已保存，尚未放入世界。");
  if (ops.every((o) => o.op === "create"))
    return result(
      action.test(request) ? "partial" : "completed",
      "Added to the island.",
      "已添加造物。",
    );
  return result(
    "partial",
    "Edits applied. No further outcome verified.",
    "已应用编辑，未确认其他结果。",
  );
}

export function updateAnswer(w: World, turn: number | undefined, event: Trace) {
  if (!turn) return;
  for (const item of w.archive) {
    if (item.turn !== turn) continue;
    item.status = event.status;
    item.answer = event.en;
    item.cn = event.title;
  }
}

function announce(w: World, o: Order, r: Result) {
  const event = trace(w, {
    source: "system",
    actors: [o.actor, o.target],
    parents: [o.turn],
    rule: o.rule ?? o.program,
    title: r.cn,
    en: r.en,
    why:
      r.status === "completed"
        ? o.stock
          ? "同一法则在近距离内扣减一份库存，目标收到一份。"
          : "行动者实际移动，已进入目标的交互距离。"
        : r.cn,
    status: r.status,
  });
  updateAnswer(w, o.turn, event);
  if (r.status === "completed" || r.status === "failed") w.orders = w.orders?.filter((q) => q !== o);
  return event;
}
export function interrupt(w: World, id: string, reason: "removed" | "locked" | "cancelled") {
  for (const o of w.orders ?? []) {
    if (o.actor === id || (reason === "removed" && o.target === id) || o.rule === id || o.program === id)
      announce(w, o, reason === "removed" ? missing() : reason === "locked" ? locked() : cancelled());
  }
}
function near(w: World, lib: Library, a: Entity, b: Entity) {
  return (
    distance(a, b) <= lib[visual(b)].radius * size(b) + 0.38 &&
    Math.abs(worldY(w, a) - worldY(w, b)) <= 0.65
  );
}

// Evidence is scoped to one simulation step and the operation that produced it.
// Never infer progress from ambient wandering, an overlay, or a law firing.
type Evidence = { moved?: boolean; delivered?: [number, number] };
export type Observations = Map<Order, Evidence>;
export function observeRule(w: World, lib: Library, id: string, observations: Observations) {
  const checks = (w.orders ?? [])
    .filter((o) => o.rule === id)
    .map((o) => {
      const a = one(w, o.actor)!,
        b = one(w, o.target)!;
      const k = o.stock;
      const from = k ? a.data[k] : undefined,
        to = k ? (b.data[k] ?? 0) : undefined;
      return (steps: Set<string>) => {
        const proof = observations.get(o) ?? {};
        if (steps.has(a.id)) proof.moved = true;
        if (
          k &&
          typeof from === "number" &&
          from >= 1 &&
          typeof to === "number" &&
          to >= 0 &&
          a.data[k] === from - 1 &&
          b.data[k] === to + 1 &&
          near(w, lib, a, b)
        )
          proof.delivered = [from - 1, to + 1];
        observations.set(o, proof);
      };
    });
  return (steps: Set<string>) => checks.forEach((check) => check(steps));
}
export function resolveOrders(w: World, lib: Library, observations: Observations) {
  let event: Trace | undefined;
  for (const o of w.orders ?? []) {
    const a = one(w, o.actor),
      b = one(w, o.target);
    const rule = w.laws.find((l) => l.id === o.rule);
    const program = w.programs?.find((p) => p.id === o.program);
    if (!a || !b || !visible(a) || !visible(b)) {
      event = announce(w, o, missing());
      continue;
    }
    if (!movable(a)) {
      event = announce(w, o, locked());
      continue;
    }
    if ((o.rule && !rule?.on) || (o.program && !program?.on)) {
      event = announce(w, o, cancelled());
      continue;
    }
    const proof = observations.get(o);
    if (o.stage === "waiting") {
      if (rule?.signal?.time !== w.minute && !program?.won && !proof?.moved && !proof?.delivered)
        continue;
      o.stage = "queued";
      if (!proof?.moved && !proof?.delivered)
        event = announce(
          w,
          o,
          result("queued", "Triggered. No movement yet.", "已触发，尚未观察到移动。"),
        );
    }
    const close = near(w, lib, a, b);
    const k = o.stock;
    if (
      k &&
      close &&
      proof?.delivered &&
      a.data[k] === proof.delivered[0] &&
      b.data[k] === proof.delivered[1]
    ) {
      event = announce(
        w,
        o,
        result(
          "completed",
          a.name + " delivered one " + (k === "fruit" ? "fruit" : "serving") + " to " + b.name + ".",
          a.name + " 已向 " + b.name + (k === "fruit" ? " 交付一枚果实。" : " 交付一份食物。"),
        ),
      );
      continue;
    }
    if (k && Number(a.data[k] ?? 0) < 1) {
      event = announce(w, o, noStock());
      continue;
    }
    o.age++;
    o.idle = proof?.moved ? 0 : o.idle + 1;
    if (o.age >= 1440 || o.idle >= 30) {
      event = announce(
        w,
        o,
        result(
          "failed",
          o.stage === "partial" ? "Delivery not verified." : "No progress. Check the route.",
          o.stage === "partial" ? "未核实库存交付，行动已停止。" : "长时间没有进展，请检查路线。",
        ),
      );
    } else if (proof?.moved && close && !k) {
      event = announce(
        w,
        o,
        result("completed", a.name + " reached " + b.name + ".", a.name + " 已到达 " + b.name + " 旁。"),
      );
    } else if (close && k && proof?.moved && o.stage !== "partial") {
      o.stage = "partial";
      event = announce(
        w,
        o,
        result("partial", "Nearby, but no delivery yet.", "已靠近目标，还差交付库存。"),
      );
    } else if (!rule && !program && a.action !== "moving" && o.stage !== "partial") {
      event = announce(
        w,
        o,
        result("failed", "Movement stopped short of the target.", "未到达目标，移动受阻或已停止。"),
      );
    } else if (proof?.moved && o.stage === "queued") {
      o.stage = "running";
      event = announce(w, o, result("running", a.name + " is moving.", a.name + " 正在移动。"));
    }
  }
  return event;
}

export function validateOrders(w: World) {
  if (w.orders === undefined) return;
  if (!Array.isArray(w.orders) || w.orders.length > w.entities.length)
    throw Error("存档中的行动回执无效。");
  const ids = new Set<string>();
  for (const o of w.orders) {
    if (
      !o ||
      !key(o.actor) ||
      !key(o.target) ||
      o.actor === o.target ||
      !one(w, o.actor) ||
      !one(w, o.target) ||
      ids.has(o.actor) ||
      typeof o.move !== "boolean" ||
      (!o.move && !o.program && !o.rule) ||
      (o.rule !== undefined && (!key(o.rule) || !w.laws.some((l) => l.id === o.rule))) ||
      (o.program !== undefined &&
        (!key(o.program) ||
          !w.programs?.some(
            (p) => p.id === o.program && p.spec.to === o.actor + ".follow" && p.spec.value === o.target,
          ))) ||
      !["waiting", "queued", "running", "partial"].includes(o.stage) ||
      (o.stock !== undefined && o.stock !== "fruit" && o.stock !== "servings") ||
      o.turn < 1 ||
      o.idle > o.age ||
      ![o.idle, o.age, o.turn].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      o.idle >= 30 ||
      o.age >= 1440 ||
      o.turn > w.serial
    )
      throw Error("存档中的行动回执无效。");
    ids.add(o.actor);
  }
}
