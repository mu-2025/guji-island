// Authority is derived from this utterance and the local world. Neither a
// previous turn nor a model-supplied flag can turn an answer into an edit.
import { chatReply, command, quick, target } from "../bridge/fast";
import { colorName, colors, colorWord, cottage, paintIssue } from "./colors";
import { chosenColor, type Exchange } from "./dialogue";
import { capacity, native } from "./library";
import { bindOrder, chat } from "./outcomes";
import {
  one,
  visible,
  type Change,
  type Coaching,
  type Entity,
  type Library,
  type ReplyTo,
  type Work,
  type World,
} from "./types";

export const acceptRemoval = "Yes, please remove it and finish my original request in the same step.";
export const keepObject = "No, please keep it. Is there another way?";
export class Refused extends Error {
  constructor(message = "回答里还有别的操作，已拦下。这次没改动小岛。") {
    super(message);
  }
}

export type Intent =
  | { kind: "chat" }
  | { kind: "creative"; subject?: string }
  | { kind: "single"; change: Change }
  | { kind: "create"; addition: Change }
  | { kind: "replace"; id: string; addition: Change };

// Allow independent creation, movement and rule requests. A short answer,
// pronoun or preference with no instruction never falls through to this path.
const create =
  /^(?:create|add|build|summon|plant|grow|draw|design|give me|i want|i'd like|make (?:a|an|one|another|new)) .+/;
const action =
  /^(?:make|change|edit|turn|give|put|set|move|let|have|ask|place|follow|come|go|run|walk|jump|swim|fly|chase|bring|collect|fetch|feed|take|deliver|carry|catch|eat|grow|light|switch|start|stop|enable|disable|toggle|transform|redesign|modify|update|revise|reshape|replace|connect|tie|link|teach|sing|dance)\b/;
const rule = /^(?:whenever|when|every|at|after|before|while|during|each|once|keep|let's) .+/;

export const roofRequest = (text: string) =>
  !chat(text) && /^use (?:that|my favou?rite) colou?r for (?:the |this |its )?roof$/.test(command(text));

function single(w: World, change: Change): Intent {
  if (change.op === "change" && typeof change.data?.color === "string") {
    const problem = paintIssue(one(w, change.id), change.data.color);
    if (problem) throw new Refused(problem);
  }
  return { kind: "single", change };
}

function roofPaint(
  w: World,
  selected: string | undefined,
  history: readonly Exchange[],
  quote?: ReplyTo,
  remembered?: string,
): Intent {
  const color = chosenColor(history, quote, remembered);
  if (!color) throw new Refused("请先说清一种颜色，再告诉我给屋顶上色。");
  const homes = w.entities.filter((e) => (selected ? e.id === selected : e.kind === "cottage"));
  const home = homes[0];
  if (homes.length !== 1 || !cottage(home) || !visible(home))
    throw new Refused("请选中一座可见的橡果屋，再说 Paint it " + color + ".");
  return single(w, { op: "change", id: home.id, data: { color: colors[color] } });
}

export function intent(
  w: World,
  lib: Library,
  text: string,
  selected?: string,
  quote?: ReplyTo,
  history: readonly Exchange[] = [],
  remembered?: string,
): Intent {
  const read = { kind: "chat" } as const;
  if (chat(text) || chatReply(text)) return read;
  if ((quote || history.length || remembered) && roofRequest(text))
    return roofPaint(w, selected, history, quote, remembered);
  const request = command(text)
    .replace(/^i(?:’d| would) like\b/, "i'd like")
    .replace(/^(?:i want|i'd like) you to (?:please )?/, "");
  // "I'd like to create …" invites a new design. For an edit such as
  // "I'd like to paint Nest teal", bind the target and value as usual.
  const s = request.replace(/^(?:i want|i'd like) to (?!create )/, "");
  // "Go on with the story" isn't movement. A partial playback command
  // (including a compound such as "Stop time and …") isn't an open edit.
  if (/^(?:go on(?:$| with\b)|stop time\b)/.test(s)) return read;
  // A reply skips local execution but is still bound by the same local plan.
  const plan = quick(w, lib, s, selected);
  const op = plan && typeof plan !== "string" && plan.ops.length === 1 ? plan.ops[0] : undefined;
  if (op?.op === "change" || op?.op === "env") return single(w, op);
  if (op?.op === "create") return { kind: "create", addition: op };
  const removal = /^(remove|delete|cancel|forget) (.+)$/.exec(s);
  if (removal) {
    const [, verb, name] = removal;
    if (verb === "remove" || verb === "delete") {
      const item = target(w, lib, selected, name);
      if (!item || !visible(item) || item.id === "guji") return read;
      return { kind: "single", change: { op: "remove", id: item.id } };
    }
    const label = name.replace(/^(?:the )?(?:rule |law |task |order )?/, "");
    const matches =
      verb === "cancel"
        ? w.programs?.filter((p) => p.id.toLowerCase() === label || p.name.toLowerCase() === label)
        : w.laws.filter((l) => l.id.toLowerCase() === label || l.title.toLowerCase() === label);
    if (matches?.length !== 1) return read;
    return {
      kind: "single",
      change: { op: verb === "cancel" ? "cancel" : "forget", id: matches[0].id },
    };
  }
  // A missed or incomplete single-field command is not a free-form edit.
  if (
    /^(?:paint|repaint|colou?r|rename|name|keep (?:it|this|that)|use (?:that|my favou?rite) colou?r)\b/.test(
      s,
    ) ||
    /^keep (?:the |my )?\S+(?: unchanged| as (?:it )?is| the same)?$/.test(s) ||
    /^(?:make|change|turn) (?:it|this|that)(?: one)?$/.test(s) ||
    /^(?:change|make|turn) (?:it|this|that) (?:brighter|darker|lighter|bigger|smaller|faster|slower|glow)$/.test(
      s,
    ) ||
    (/^(?:make|change|turn) /.test(s) && colorWord(s.split(" ").at(-1)!)) ||
    /^(?:if|unless) .*\b(?:paint|colou?r)\b/.test(s)
  )
    return read;
  if (create.test(s)) return { kind: "creative" };
  const order = bindOrder(w, lib, text, selected);
  if (/^(?:hey guji |guji, )?(?:can|could|would|will) you\b/i.test(text.trim())) {
    if (order) return "status" in order ? read : { kind: "creative" };
    // bindOrder only covers movement and delivery. For a free-form edit,
    // require an action, a visible subject and a description of the change.
    if (!action.test(s)) return read;
    const match =
      /^\S+ (.+?) (?:into|with|to|as|like|using|by|from) .+$/.exec(s) ??
      /^\S+ ((?:(?:the|my) )?\S+) .+$/.exec(s);
    const item = match && target(w, lib, selected, match[1]);
    return item && visible(item) ? { kind: "creative", subject: item.id } : read;
  }
  if (order || action.test(s) || rule.test(s)) return { kind: "creative" };
  return read;
}

export const destructive = (op: Change) => ["remove", "cancel", "forget"].includes(op.op);

function exact(op: Change, expected: Change) {
  if (
    op.op !== expected.op ||
    op.id !== expected.id ||
    op.name !== expected.name ||
    Object.keys(op).some((k) => !Object.hasOwn(expected, k))
  )
    return false;
  if (!expected.data) return !op.data;
  const [key, value] = Object.entries(expected.data)[0];
  const got = op.data?.[key];
  return (
    !!op.data &&
    Object.keys(op.data).length === 1 &&
    (key === "color" && typeof got === "string" ? got.toLowerCase() : got) === value
  );
}

// Apply to both the received proposal and its normalized form. A revision,
// unused asset, recipe or law can mutate the island even with an empty @@world.
export function checkWrites(scope: Intent, work: Work) {
  const ops = work.ops;
  if (!Array.isArray(ops) || ops.some((op) => !op || typeof op.op !== "string")) throw new Refused();
  const extras = work.laws.length || work.revisions?.length || work.uses?.length;
  const writes = ops.length || extras || work.species.length;
  if (scope.kind === "create" || scope.kind === "replace") {
    if (scope.kind === "create" && !writes) return;
    const replace = scope.kind === "replace";
    const additions = replace ? ops.slice(1) : ops;
    const expected = scope.addition;
    const fields = Object.entries(expected.data ?? {});
    if (
      extras ||
      (replace && (ops.length !== 2 || !exact(ops[0], { op: "remove", id: scope.id }))) ||
      additions.some(
        (op) =>
          op.op !== "create" ||
          op.kind !== expected.kind ||
          !Number.isInteger(op.count ?? 1) ||
          (op.count ?? 1) < 1 ||
          fields.some(([key, value]) => op.data?.[key] !== value),
      ) ||
      additions.reduce((n, op) => n + (op.count ?? 1), 0) !== (expected.count ?? 1) ||
      work.species.length > 1 ||
      work.species.some((s) => s.kind !== expected.kind || !!native[s.kind])
    )
      throw new Refused("新造物和请求不一致，这次没改动小岛。");
  } else if (scope.kind === "single") {
    if (writes && (extras || work.species.length || ops.length !== 1 || !exact(ops[0], scope.change)))
      throw new Refused("这次没改动小岛。请核对对象和要做的改动。");
  } else if (scope.kind === "creative" && scope.subject) {
    // A revision can be a header on arrival and an operation after prepare().
    if (
      work.laws.length ||
      work.uses?.length ||
      work.revisions?.some((r) => r.id !== scope.subject) ||
      ops.some((op) => op.id !== scope.subject || (op.op !== "revise" && op.op !== "change")) ||
      work.species.some((s) => !ops.some((op) => op.op === "revise" && op.kind === s.kind))
    )
      throw new Refused();
  } else if (scope.kind === "chat" ? writes : ops.some(destructive)) throw new Refused();
}

function claim(text: string) {
  // "Your favorite color is now green" describes the player. Only exempt the
  // entire preference sentence, so an appended world claim is still checked.
  const line = text.trim().replace(/[.!。！]+$/, "");
  const preference = /^your favou?rite colou?r is (?:now ([a-z ]+)|([a-z ]+) now)$/i.exec(line);
  if (preference && colorWord(preference[1] || preference[2])) return false;
  if (
    line.startsWith("你最喜欢的颜色现在是") &&
    Object.keys(colors).some((key) => line === "你最喜欢的颜色现在是" + colorName(key) + "了")
  )
    return false;
  // Bound the supported language. Preserve reported speech, negations and
  // non-world expressions such as "I changed my mind".
  const s = text
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .replace(
      /(?:\b(?:said|says?|story|example|quote)\b|说|故事里|例句)[,，:： ]*["“「][^"”」]*["”」]/gi,
      "",
    )
    .replace(/\bchanged (?:(?:my|our) minds?|nothing)\b/gi, "");
  if (/^(?:(?:all )?done|(?:i|we) did it|it's done|完成了|搞定了|改好了)[.!！。 ]*$/i.test(s))
    return true;
  for (const m of s.matchAll(
    /\b(?:is|are|it's|they're) (?:now (sky blue|mint green|[a-z]+)|(sky blue|mint green|[a-z]+) now)\b/gi,
  ))
    if (colorWord(m[1] || m[2])) return true;
  for (const m of s.matchAll(
    /\b(?:i|we)(?:'ve| have)? (?:just |already )?(?:made|turned) (?:[a-z'-]+ ){1,6}?(sky blue|mint green|[a-z]+)(?=[,.!?]|$)/gi,
  ))
    if (colorWord(m[1])) return true;
  if (/(?:现在已经|已经|现在)是.{1,4}色了/.test(s)) return true;
  return (
    /\b(?:(?:i|we)(?:'ve| have)?|has|have|has been|have been) (?:already |just |successfully )*(?:arrived|reached|delivered)\b/i.test(
      s,
    ) ||
    /\b(?:(?:i|we)(?:'ve| have)?|has been|have been|was|were|is now|are now) (?:already |just |successfully )*(?:changed|painted|repainted|colou?red|recolou?red|moved|removed|deleted|renamed|added|created|built|placed|replaced|updated|finished|completed|cancelled|canceled|fixed|planted)\b/i.test(
      s,
    ) ||
    /(?:我(?:们)?(?:已经|已|刚刚|刚)?|已经|已|被)(?:把[^，。！？]{1,24})?(?:改好|改成|改为|改了|改变|变成|修改|换成|涂|染|移走|移除|移动|挪|删除|删掉|新增|添加|建好|创建|造好|放置|种下|重命名|取消|完成|到达|抵达|送达|交付)/.test(
      s,
    )
  );
}

export function needsSpace(w: World, item: Entity, addition: Change) {
  const slots = capacity(w);
  if ((addition.count ?? 1) !== 1 || !visible(item) || item.id === "guji") return false;
  if (slots.custom >= slots.maxCustom && !native[addition.kind!])
    return slots.customIds.includes(item.id);
  return slots.total >= slots.maxTotal;
}

const prompt = (s: string) =>
  /[?？]/.test(s) &&
  /\b(?:remove|delete|replace|make room|clear away|take away|make space)\b|移除|移走|删除|删掉|腾出/.test(
    s.toLowerCase(),
  );

export function safeCoaching(coach: Coaching) {
  return [coach.natural, ...coach.chunks.flatMap((c) => [c.text, c.meaning])].every(
    (s) => !claim(s) && !prompt(s),
  );
}

export function checkAnswer(w: World, scope: Intent, work: Work) {
  const { en, cn, coach } = work;
  const writing = work.ops.length || work.laws.length || work.species.length;
  if (coach && !safeCoaching(coach)) {
    if (!writing) throw new Refused("这次的回答没法核实，请换个问法。");
    work.coach = undefined;
  }
  // For edits the receipt replaces *both* reply strings. Only chat and
  // clarification can pass service-authored wording through to the archive.
  if (writing) return;
  if ((scope.kind !== "creative" || /[?？]/.test(en)) && (claim(en) || claim(cn)))
    throw new Refused("这次的回答没法核实，小岛没有改动。");
  if (!prompt(en) && !prompt(cn)) return;
  const name = /\b(?:should|may|can|shall) (?:i|we) (?:remove|delete) (.+?)\?$/i.exec(en)?.[1];
  const matches = w.entities.filter((e) => e.name.toLowerCase() === name?.toLowerCase());
  const item = matches[0];
  if (scope.kind !== "create" || matches.length !== 1 || !needsSpace(w, item, scope.addition))
    throw new Refused("这次没改动小岛。需要移除时，请直接指定对象。");
  return item.id;
}
