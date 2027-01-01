import { attr, num, visible, visual, type Entity } from "./types";

const palette: Record<string, [string, string]> = {
  red: ["#eb6251", "红色"],
  scarlet: ["#ef483e", "猩红色"],
  orange: ["#ff9644", "橙色"],
  yellow: ["#ffcb45", "黄色"],
  pink: ["#ff90aa", "粉色"],
  purple: ["#b288ef", "紫色"],
  lilac: ["#c7a2fa", "丁香紫"],
  lavender: ["#b09dee", "薰衣草紫"],
  blue: ["#508bef", "蓝色"],
  green: ["#77c745", "绿色"],
  mint: ["#6be2ab", "薄荷色"],
  "mint green": ["#75eab1", "薄荷绿"],
  white: ["#fff9ee", "白色"],
  black: ["#3b3747", "黑色"],
  gold: ["#ffb136", "金色"],
  golden: ["#ffc244", "金黄色"],
  turquoise: ["#41d0c4", "绿松石色"],
  teal: ["#309c94", "蓝绿色"],
  brown: ["#a76e46", "棕色"],
  "sky blue": ["#74cbfc", "天蓝色"],
  rainbow: ["", "彩虹色"],
};

export const colors: Record<string, string> = Object.fromEntries(
  Object.entries(palette).map(([word, [hex]]) => [word, hex]),
);
export const colorWord = (s: string) => Object.hasOwn(colors, s.toLowerCase());
export const colorName = (word: string) => palette[word][1];

function plainColor(e: Entity) {
  return visible(e) && !attr(e, "tint") && e.fx.color == null && num(e, "opacity", 1) > 0;
}

// The native cottage renders its primary material on the roof. A custom
// appearance, including a replacement on the same entity, need not do so.
export const cottage = (e: Entity) => e.kind === "cottage" && visual(e) === "cottage";

export function paintIssue(e: Entity | undefined, value: string) {
  if (!e || !visible(e)) return "请先选中一个可见的物件。";
  if (!plainColor(e)) return "有其他效果覆盖了颜色。这次没改动小岛。";
  if (String(e.data.color).toLowerCase() === value.toLowerCase())
    return e.name + (cottage(e) ? " 的屋顶" : "") + "已经是这个颜色了。";
}

// Interpolate each sRGB channel one fifth of the way to white.
export function lighter(base: unknown) {
  if (typeof base !== "string" || !/^#[a-f0-9]{6}$/i.test(base)) return;
  return base.replace(/[a-f0-9]{2}/gi, (s) => {
    const n = parseInt(s, 16);
    return Math.round(n + (255 - n) / 5)
      .toString(16)
      .padStart(2, "0");
  });
}

export function paintResult(e: Entity | undefined, value: string, brighter = false) {
  if (brighter && e && cottage(e) && e.data.color === value && plainColor(e))
    return {
      status: "completed" as const,
      en: e.name + "'s roof is brighter now.",
      cn: e.name + " 的屋顶变亮了一点。",
    };
  const word = Object.keys(colors).find((k) => colors[k] && colors[k] === value.toLowerCase());
  if (!e || !word || e.data.color !== value || !plainColor(e))
    throw Error("无法确认颜色，保留了原来的样子。");
  const roof = cottage(e);
  return {
    status: "completed" as const,
    en: e.name + (roof ? "'s roof" : "'s color") + " is now " + word + ".",
    cn: e.name + (roof ? " 的屋顶" : " 的颜色") + "已变成" + colorName(word) + "。",
  };
}
