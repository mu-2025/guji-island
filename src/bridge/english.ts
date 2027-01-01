import { studyEnglish } from "./browserAI";
import { lite } from "../edition";
import { coaching, english } from "../engine/english";
import { safeCoaching } from "../engine/intent";
import type { World, Library, Coaching, Chunk, Work } from "../engine/types";
import { clock, one, sky } from "../engine/types";
export type Example = { en: string; cn: string };
export type Entry = World["archive"][number];
export type Saved = Chunk & { line: string };
async function ask(
  mode: "ideas" | "coach" | "translate",
  text: string,
  context: string,
  signal: AbortSignal,
  id?: number,
) {
  if (lite) {
    const input =
      mode === "ideas"
        ? context
        : JSON.stringify(mode === "translate" ? { text } : { request: text, reply: context });
    return studyEnglish(id, mode, input, signal);
  }
  const res = await fetch("/english", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Genesis": "world-v1" },
    body: JSON.stringify({ mode, text, context }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
  });
  if (!res.ok) throw Error("本机英语助手没有连接。请检查咕叽岛服务。");
  const value = await res.json();
  if (value.error) throw Error(value.error);
  return value;
}
export async function translate(text: string, signal: AbortSignal, id?: number) {
  const res = await ask("translate", text, "", signal, id);
  const s = english(res.natural);
  if (!s) throw Error("没能译成英文，请换一个说法。");
  return s;
}
export function savedPhrases(values: unknown): Saved[] {
  return Array.isArray(values)
    ? values.filter(
        (s) =>
          typeof s?.text === "string" && typeof s?.meaning === "string" && typeof s?.line === "string",
      )
    : [];
}
export async function revise(entry: Entry, signal: AbortSignal, id?: number) {
  const res = coaching(await ask("coach", entry.request, entry.answer, signal, id));
  if (!res || !safeCoaching(res)) throw Error("没有整理出可用的英文。");
  return res;
}
export function knownPhrases(w: World, lib: Library, id?: string): Example[] {
  const e = one(w, id);
  if (e) {
    const name = english(e.name, 70) || english(lib[e.kind].en, 70) || "it";
    const who = name === "it" ? "it" : name;
    const ideas: Example[] = [{ en: "What is " + who + " doing right now?", cn: "询问它此刻的行为。" }];
    if (e.role === "walker" || e.role === "companion") {
      ideas.push(
        { en: "Have " + who + " take one step at a time.", cn: "让它一步一步地走。" },
        { en: "Let " + who + " pause every few steps.", cn: "让它每走几步停一下。" },
      );
    } else if (e.role === "plant") {
      ideas.push(
        { en: "Make it bloom only after it rains.", cn: "限定开花的条件。" },
        { en: "Let its petals curl up at dusk.", cn: "描述花瓣在黄昏时的变化。" },
      );
    } else {
      ideas.push(
        { en: "Make it glow a little brighter.", cn: "描述变化的程度。" },
        { en: "Let it sway gently in the breeze.", cn: "描述风中的动作。" },
      );
    }
    return ideas;
  }
  return [
    { en: "I’d like to create…", cn: "我想创造……　先说出脑海里的事物。" },
    { en: "Every time …, I want … to …", cn: "每当……，我都想让……做……" },
    { en: "What made that happen?", cn: "刚才那件事是怎么发生的？" },
  ];
}
export async function ideas(
  w: World,
  lib: Library,
  id: string | undefined,
  signal: AbortSignal,
  connectionId?: number,
) {
  const e = one(w, id);
  const chosen = e
    ? [e]
    : w.entities
        .slice()
        .sort((a, b) => b.born - a.born)
        .slice(0, 7);
  const note = {
    focus: [
      "an unexpected change in movement",
      "a difference between day and night",
      "a friendly question and a conditional instruction",
      "changes in shape and size",
      "how one resident could affect another",
    ][Math.floor(Math.random() * 5)],
    selected: chosen.map((q) => [q.name, lib[q.visual ?? q.kind].en, q.action]),
    time: clock(w.minute),
    weather: sky(w).weather,
    recent:
      lite || w.history.at(-1)?.portEvent || w.history.at(-1)?.cropEvent
        ? undefined
        : w.history.at(-1)?.en,
  };
  const res = await ask("ideas", "", JSON.stringify(note), signal, connectionId);
  const arr = Array.isArray(res.ideas)
    ? res.ideas.filter((s: Example) => english(s?.en, 220) && typeof s.cn === "string" && s.cn.trim())
    : [];
  if (!arr.length) throw Error("暂时没有新灵感。");
  return (arr as Example[]).slice(0, 3).map((item) => ({
    en: english(item.en, 220),
    cn: (/\bGuji\b/i.test(item.en)
      ? item.cn.replace(/古吉|咕吉|古基|古叽|谷吉/g, "咕叽")
      : item.cn
    ).slice(0, 180),
  }));
}
export function canStudy(entry: Entry) {
  return entry.origin !== "control" && !!english(entry.request, 12000);
}
export function shortForm(work: Work, w: World, lib: Library, text: string): Coaching | undefined {
  const op = work.ops[0];
  const e = one(w, op?.id);
  const shape = op?.kind && lib[op.kind];
  const subject = (e && english(e.name, 70)) || "it";
  function card(natural: string, key: string, meaning: string) {
    return coaching({ natural, chunks: [{ text: key, meaning }] });
  }
  if (op?.op === "create" && shape) {
    const what = text
      .trim()
      .replace(/^(?:please |hey guji |guji, |could you |can you |would you )+/i, "")
      .replace(/^(?:create|add|plant|grow|give me|make|build|i want|put) /i, "")
      .replace(/[,.!?。！？，]+$/g, "")
      .replace(/( for me| please| now)$/i, "");
    return card("Could you add " + what + "?", "Could you add", "可以添上……吗？");
  }
  if (op?.op === "change" && e) {
    if (op.name)
      return card("Let’s call " + subject + " " + op.name + ".", "Let’s call", "我们把它叫作……吧");
    if (op.data?.color) {
      const color = text
        .toLowerCase()
        .match(/(sky blue|mint green|[a-z]+)(?: for me| please| now)?[.,!?]*$/i)?.[1];
      if (color)
        return card(
          "Turn " + subject + " " + color + ".",
          "Turn " + subject + " " + color,
          "把它变成这种颜色",
        );
    }
    if (op.data?.size || op.data?.speed) {
      const adjective = text.toLowerCase().match(/larger|bigger|smaller|faster|slower/)?.[0];
      if (adjective) {
        const main = op.data.speed ? "Have " + subject + " move " : "Make " + subject + " ";
        return card(
          main + "a little " + adjective + ".",
          "a little " + adjective,
          "稍微" +
            ({ larger: "大", bigger: "大", smaller: "小", faster: "快", slower: "慢" }[adjective] ||
              "变化") +
            "一点",
        );
      }
    }
    if (op.data?.glow) return card("Make " + subject + " glow.", "glow", "发出柔和的光");
  }
  if (op?.op === "env" && op.data) {
    if (op.data.weather) {
      const word = {
        clear: "clear up",
        fog: "get foggy",
        snow: "snow",
        storm: "turn stormy",
        rain: "rain",
      }[String(op.data.weather)];
      if (word) return card("Could you make it " + word + "?", "make it " + word, "让天气发生这个变化");
    }
    if (op.data.hour != null)
      return card(
        "Set the time to " + clock(+op.data.hour * 60) + ".",
        "Set the time to",
        "把时间调到……",
      );
  }
  if (!op && work.en.startsWith("It's "))
    return card("What time is it now?", "What time is it", "现在几点了？");
  return;
}
