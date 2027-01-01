// Optional single-clause shortcuts. Never consume the first half of a creative request.
import { canHunt, predator, smallFish } from "../engine/living/hunt";
import { blueprint } from "../engine/living/blueprint";
import { mobileDesign } from "../engine/living/body-plan";
import { travelMode } from "../engine/living/groups";
import { collection, designs } from "../collection";
import { capacity, native } from "../engine/library";
import { elevation } from "../engine/position";
import {
  attr,
  distance,
  visible,
  type Change,
  type Entity,
  clock,
  type Library,
  type ReplyTo,
  num,
  one,
  skies,
  visual,
  type World,
} from "../engine/types";
import { blank } from "../engine/proposal";
import { chat } from "../engine/outcomes";
import { colors, colorWord } from "../engine/colors";

const counts: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[,.!?。！？，]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
export const command = (text: string) =>
  norm(text.trim())
    .replace(/^(please |hey guji |guji, |could you |can you |would you |will you )+/, "")
    .replace(/( for me|,? please| now)$/, "");
// In a conversation these short answers may receive a text-only reply.
// Keep normal time controls and the outcome checks for action requests.
export function chatReply(text: string) {
  const s = norm(text).replace(/,? please$/, "");
  if (/^(continue|go on|tell me more|keep going)$/.test(s)) return true;
  const color = s
    .replace(/^(?:(?:actually|no),?|i want|i['’]d like|i would like) /, "")
    .replace(/ instead$/, "");
  return color.split(/ (?:and|or) /).every(colorWord);
}
const forms = (s: string) => [
  s,
  s + "s",
  s.replace(/y$/, "ie") + "s",
  s + "es",
  s.replace(/fly$/, "flies"),
];
// Free-form tags describe relationships, habitat and diet as well as species.
// They are searchable but never authorize substituting one creation for another.
const match = (t: string, k: string, lib: Library) => {
  const s = lib[k];
  const aliases = designs.get(k)?.tags ?? s.aliases ?? [];
  const name = norm(s.en);
  const exact = [k, s.title, name].some((x) => forms(norm(x)).includes(t));
  if (exact) return 2;
  // Older custom assets lack aliases. A tag can shorten "reef shark" to
  // "shark" only when the name itself also ends with that word.
  return aliases.some((x) => forms(norm(x)).includes(t)) ||
    (!s.aliases && s.tags.some((x) => name.endsWith(" " + norm(x)) && forms(norm(x)).includes(t)))
    ? 1
    : 0;
};
export function target(w: World, lib: Library, selected: string | undefined, raw: string) {
  const t = raw.replace(/^(the|my) /, "");
  if (/^(it|this|this one|that|that one)$/.test(t)) return one(w, selected);
  if (/^(this|that) /.test(t)) {
    const picked = one(w, selected);
    const noun = t.slice(5);
    if (picked && (norm(picked.name) === noun || match(noun, visual(picked), lib))) return picked;
    return;
  }
  if (t === "guji" || t === "you" || t === "yourself" || t === "咕叽") return one(w, "guji");
  if (t === "them") return;
  const exact = w.entities.filter((e) => norm(e.name) === t);
  const hits = exact.length ? exact : w.entities.filter((e) => match(t, visual(e), lib));
  if (hits.length === 1) return hits[0];
  if (/s$/.test(t)) return;
  return hits.find((e) => e.id === selected);
}
// An omitted subject requires an explicit selection. Match the whole order so
// questions, negations and requests to merely chase never authorize a meal.
function parseMeal(text: string) {
  if (/[?？]/.test(text)) return;
  const s = norm(text.trim())
    .replace(/^(?:please |hey guji |guji, )+/, "")
    .replace(/(?: right now| now| please| for me)+$/, "");
  const named = s.match(
    /^(?:(?:make|let|have|i want) )?(?:the |my |a |an )?(?:lagoon |silver reef )?(crocodile|alligator|shark),? (?:to )?/,
  );
  const rest = s.slice(named?.[0].length ?? 0);
  const action = rest.match(
    /^(?:go (?:and |to )?)?(?:chase and )?(eat|eating|swallow) (?:a |the |one )?(?:small |little )?(?:(sky blue|mint green|[a-z]+) )?(?:small |little |reef )?(?:fish|minnow)$/,
  );
  if (!action || (!named && action[1] === "eating")) return;
  const shade = action[2] === "reef" ? undefined : action[2];
  if (shade && (!Object.hasOwn(colors, shade) || !colors[shade])) return;
  return { kind: named?.[1] === "alligator" ? "crocodile" : named?.[1], shade };
}

export function mealCommand(w: World, text: string, selected?: string, reply?: ReplyTo) {
  if (/^(?:yes(?:,? please)?|ok|okay|sure|go ahead)[.!]*$/i.test(text.trim())) {
    const last = w.archive.at(-1);
    const prior = reply?.original ?? (last?.replyOnly && (last.replyOnly.original || last.request));
    // Old replies can describe an already eaten fish. Neither prose nor an
    // unbound "yes" identifies a live target, even when only one fish remains.
    if (prior && parseMeal(prior))
      return blank(
        "No hunt started. Select the hunter and tell me which fish to eat.",
        "还没有开始捕食。请点选鳄鱼或鲨鱼，再说要吃哪条鱼。",
      );
    return;
  }
  const order = parseMeal(text);
  if (!order) return;
  const { kind, shade } = order;
  const matching = w.entities.filter((e) => (kind ? predator(e) === kind : !!predator(e)));
  if (!matching.length) return;
  const hunters = matching.filter(visible);
  const h = kind && hunters.length === 1 ? hunters[0] : hunters.find((e) => e.id === selected);
  if (!h) return blank("Select the crocodile or shark first.", "请先点选要捕食的鳄鱼或鲨鱼，再下指令。");
  const fish = w.entities.filter(
    (e) =>
      smallFish(e) &&
      visible(e) &&
      (!shade || String(attr(e, "tint") || attr(e, "color")).toLowerCase() === colors[shade]),
  );
  const picked = fish.find((e) => e.id === selected);
  const available = (e: Entity) =>
    canHunt(h, e) && !w.entities.some((q) => q !== h && q.hunt?.target === e.id);
  const nearest = fish.filter(available).sort((a, b) => distance(h, a) - distance(h, b))[0];
  // Repeating an order should not reserve another fish while the first is moving.
  const f = picked ?? fish.find((e) => e.id === h.hunt?.target) ?? nearest;
  if (!fish.length)
    return blank(
      "I can't see any " + (shade ? shade + " " : "") + "fish to catch.",
      "找不到符合要求的可见小鱼，没有开始捕食。",
    );
  if (!f || !available(f))
    return blank("I can't start that hunt.", "暂时不能捕食，请检查位置锁、目标和可食状态。");
  const meal = blank(h.name + " will try to catch " + f.name + ".", h.name + " 准备捕食 " + f.name, [
    { op: "hunt", id: h.id, target: f.id },
  ]);
  const phrase = "eat the " + (shade ? shade + " " : "") + "fish";
  meal.coach = {
    natural: "Let the " + predator(h) + " " + phrase + ".",
    chunks: [{ text: phrase, meaning: "吃掉这条鱼" }],
  };
  return meal;
}

export type Fast =
  ReturnType<typeof blank> | "pause" | "play" | "faster" | "slower" | "undo" | "tomorrow" | undefined;
// Match only complete playback commands. The conversation path must not
// run the other shortcuts (including saved cues with the same spelling).
export function playback(s: string) {
  if (/^(pause|pause time|stop time|freeze time|暂停|暂停时间)$/.test(s)) return "pause";
  if (/^(play|resume|resume time|restart time|continue|继续|恢复时间)$/.test(s)) return "play";
  if (/^(speed up time|speed up|快进|加速时间)$/.test(s)) return "faster";
  if (/^(slow down time|慢一点|放慢时间)$/.test(s)) return "slower";
  if (/^(undo|undo that|撤销)$/.test(s)) return "undo";
}

export function quick(w: World, lib: Library, text: string, selected?: string): Fast {
  const meal = mealCommand(w, text, selected);
  if (meal) return meal;
  const s = command(text);
  const conversational = chat(text) || (s !== "continue" && chatReply(text));
  // A saved greeting can also be a local cue. Keep the punctuation on chat
  // lines so a question like "Hello?" cannot activate a saved "Hello!".
  const cue = conversational ? (line: string) => line.trim().toLowerCase() : norm;
  const phrase = cue(text);
  const calls = w.laws
    .filter((l) => l.on)
    .flatMap(
      (l) =>
        l.cues
          ?.filter((c) => cue(c) === phrase)
          .map((c) => ({ op: "signal" as const, id: l.id, name: c })) || [],
    );
  if (calls.length) return blank("I heard you!", "已喊出口令", calls);
  if (/^(what time is it|what's the time|几点了)$/.test(s))
    return blank("It's " + clock(w.minute) + ".", "现在是 " + clock(w.minute) + "。");
  if (conversational) return;
  const simple = [
    { phrase: "build a windmill", template: "windmill", title: "风车", en: "Windmill" },
    { phrase: "add a forager", template: "animal", title: "觅食兽", en: "Forager" },
    { phrase: "add a lamp", template: "lamp", title: "路灯", en: "Lamp" },
    { phrase: "add a snack", template: "food", title: "甜果", en: "Snack" },
  ] as const;
  const pick = simple.find((a) => a.phrase === s);
  if (pick) {
    const kind = "blueprint_" + pick.template + "_v2";
    const spec = blueprint({
      kind,
      template: pick.template,
      title: pick.title,
      en: pick.en,
      defaults:
        pick.template === "animal" ? { hunger: 78 } : pick.template === "windmill" ? { size: 0.8 } : {},
    });
    const work = blank("Meet our new " + pick.en + "!", "新增" + pick.title, [{ op: "create", kind }]);
    work.species = [spec];
    return work;
  }
  const wind = s.match(/^make it windy(?: for ([1-9][0-9]{0,3}) minutes?| (forever))?$/);
  if (wind)
    return blank("Here comes the wind!", wind[2] ? "持续吹风" : "吹风 " + (wind[1] || 3) + " 分钟", [
      {
        op: "task",
        name: "吹风",
        control: {
          to: "sky.wind",
          value: 1,
          mode: wind[2] ? "hold" : "once",
          minutes: Number(wind[1] || 3),
        },
      },
    ]);
  if (
    !s ||
    s.length > 128 ||
    /\b(and|except|when|if|then|while|until|after|before|every|whenever|unless|during|always|at night)\b/.test(
      s,
    )
  )
    return;
  const control = playback(s);
  if (control) return control;
  if (/^(next day|tomorrow|skip to tomorrow|明天)$/.test(s)) return "tomorrow";
  const wc = s.replace(/^(let it |make it |make the weather |start |bring |turn on )/, "");
  const weather: Record<string, string> = {
    rain: "rain",
    rainy: "rain",
    raining: "rain",
    sunny: "clear",
    sunshine: "clear",
    clear: "clear",
    "clear skies": "clear",
    "stop raining": "clear",
    "stop the rain": "clear",
    "stop the snow": "clear",
    snow: "snow",
    snowy: "snow",
    snowing: "snow",
    fog: "fog",
    foggy: "fog",
    storm: "storm",
    stormy: "storm",
    下雨: "rain",
    下雪: "snow",
    晴天: "clear",
    起雾: "fog",
  };
  if (Object.hasOwn(weather, wc)) {
    const val = weather[wc] as keyof typeof skies;
    return blank(
      {
        clear: "The sky is clearing!",
        rain: "Here comes the rain!",
        snow: "It's snowing!",
        fog: "The mist is rolling in.",
        storm: "A storm is coming!",
      }[val],
      skies[val] + " · 持续约 6 小时",
      [{ op: "env", data: { weather: val } }],
    );
  }
  if (
    /^(make it |switch to |turn it into |let it be )?(day|daytime|night|nighttime|sunrise|sunset|noon|dawn|midnight|morning|dusk|白天|夜晚|黄昏)$/.test(
      s,
    )
  ) {
    const hour = /midnight/.test(s)
      ? 0
      : /night|夜晚/.test(s)
        ? 21
        : /sunset|dusk|黄昏/.test(s)
          ? 18.25
          : /sunrise|dawn/.test(s)
            ? 6.3
            : /noon/.test(s)
              ? 12
              : 9;
    return blank("I changed the time.", "时间设为 " + clock(Math.round(hour * 60)), [
      { op: "env", data: { hour } },
    ]);
  }
  const group = s.match(
    /^(?:(?:create|add|give me|make|i want|put) )?(?:a )?(?:(?:small|little) )?(school|shoal|flock|group) of (.+)$/,
  );
  const add = s.match(
    /^(?:create|add|plant|grow|give me|make|build|i want|put) (?:(a|an|one|two|three|four|five|six|seven|eight|nine|ten|[1-9]) )?(?:(more) )?(.+)$/,
  );
  if (group || (add && (add[1] || add[2]))) {
    const quantity = group ? undefined : add![1],
      more = !group && add![2],
      description = group?.[2] ?? add![3];
    if (more && (quantity === "a" || quantity === "an")) return;
    const shade = Object.keys(colors).find((c) => colors[c] && description.startsWith(c + " "));
    const noun = shade ? description.slice(shade.length + 1) : description;
    // Reuse a single matching design in this world, including a revised appearance.
    // A synonym shared by multiple designs is insufficient to choose between them.
    const ranked = Object.keys(lib)
      .filter((k) => k !== "guji")
      .map((k) => ({ k, rank: match(noun, k, lib) }));
    const best = Math.max(1, ...ranked.map((item) => item.rank));
    const matches = new Set(ranked.filter((item) => item.rank === best).map((item) => item.k));
    const present = more ? w.entities.filter((e) => matches.has(visual(e))) : [];
    // Only literal object types are short-circuited. Descriptions, composite commands and novel entities go to the configured provider.
    const kinds = present.length
      ? [...new Set(present.map(visual))]
      : [...matches].filter((k) => !lib[k].family);
    const plan = /^(?:(?:little|small) )?(?:fish|fishes|minnows?)$/.test(noun)
      ? "fins"
      : /^(?:(?:little|small) )?birds?$/.test(noun)
        ? "wings"
        : undefined;
    const suggested = plan && (group || !kinds.length) ? mobileDesign(plan) : undefined;
    if (suggested && lib[suggested.kind] && lib[suggested.kind].source !== suggested.source) return;
    if (group && suggested) kinds.length = 0;
    if (!kinds.length && suggested) kinds.push(suggested.kind);
    if (!kinds.length) {
      for (const item of collection) {
        if ([item.en, ...item.tags].some((n) => forms(norm(n)).includes(noun))) kinds.push(item.kind);
      }
    }
    if (kinds.length === 1) {
      const kind = kinds[0],
        spec = lib[kind] ?? suggested ?? designs.get(kind)!;
      const travel = travelMode(spec.defaults);
      if (group && (!travel || (group[1] !== "group" && (group[1] === "flock") !== (travel === "fly"))))
        return;
      let data: Change["data"] = shade ? { color: colors[shade] } : undefined;
      if (travel && present.length) {
        const peers = new Set(present.map((e) => e.data.groupId).filter(Boolean));
        const chosen = present.find((e) => e.id === selected)?.data.groupId;
        const join = chosen ?? (peers.size === 1 ? peers.values().next().value : undefined);
        if (join) data = { ...data, groupId: join };
      }
      // Older water models can have only explicit sea coordinates, without habitat metadata.
      if (
        present.length &&
        lib[kind]?.source &&
        spec.role === "object" &&
        !spec.defaults.habitat &&
        present.every((e) => elevation(w, e.x, e.z) === 0)
      ) {
        data = { ...data, habitat: "water" };
      }
      let count = group ? 8 : 3;
      if (!quantity) {
        const slots = capacity(w);
        count = Math.min(count, slots.maxTotal - slots.total);
        if (!native[kind]) count = Math.min(count, slots.maxCustom - slots.custom);
        if (count < (group ? 2 : 1)) return;
      } else count = counts[quantity] || +quantity;
      const work = blank(
        count === 1
          ? "Meet our new " + spec.en.toLowerCase() + "!"
          : "There are " + count + " new arrivals!",
        "新增 " + count + (travel === "swim" ? " 条" : travel === "fly" ? " 只" : " 个") + spec.title,
        [{ op: "create", kind, count, data }],
      );
      if (suggested && !lib[kind]) work.species.push(suggested);
      return work;
    }
  }
  const edit = s.match(
    /^(?:make|turn|change|paint|repaint|colou?r) (.+?) (?:to |into )?([a-z]+|sky blue|mint green)$/,
  );
  if (edit) {
    const q = target(w, lib, selected, edit[1]);
    if (q) {
      const a = edit[2];
      if (
        (a === "faster" || a === "slower") &&
        !travelMode(q.data) &&
        !["companion", "walker", "wing"].includes(q.role)
      )
        return;
      const d: Change["data"] =
        Object.hasOwn(colors, a) && colors[a]
          ? { color: colors[a] }
          : a === "bigger" || a === "larger"
            ? { size: num(q, "size", 1) * 1.3 }
            : a === "smaller"
              ? { size: num(q, "size", 1) / 1.3 }
              : a === "faster"
                ? { speed: num(q, "speed", 0.04) * 1.6 }
                : a === "slower"
                  ? { speed: num(q, "speed", 0.04) / 1.6 }
                  : a === "glow"
                    ? { glow: 1.4 }
                    : undefined;
      if (d) {
        const work = blank(q.name + " looks different now!", q.name + " 的属性改变了", [
          { op: "change", id: q.id, data: d },
        ]);
        if (d.color) work.paint = true;
        return work;
      }
    }
  }
  const rename = s.match(/^(?:name|call|rename) (it|this|this one|the [a-z]+) ([a-z]{2,15})$/);
  if (rename) {
    const e = target(w, lib, selected, rename[1]),
      name = rename[2][0].toUpperCase() + rename[2].slice(1);
    if (e)
      return blank("Hello, " + name + "!", e.name + " 改名为 " + name, [
        { op: "change", id: e.id, name },
      ]);
  }
}
