import { clock, one, type Scalar, type Trace, type World } from "../engine/types";
import type { Control, Program, Test } from "../engine/living/programs";
import { deadline } from "../engine/relations";
import { resourceName } from "../engine/living/equipment";

// Keep identity in the command. Only the label changes when two objects share a name.
export function objectName(w: World, id: string) {
  const e = one(w, id);
  if (!e) return "已移除的对象";
  const peers = w.entities.filter((item) => item.name === e.name);
  return peers.length === 1 ? e.name : e.name + "（" + (peers.indexOf(e) + 1) + "）";
}
export function programName(w: World, p: Program) {
  const title = (q: Program) => (q.name === q.id ? effectName(w, q.spec) : q.name);
  const name = title(p);
  const peers = w.programs?.filter((q) => q.kind === p.kind && title(q) === name) ?? [];
  return peers.length > 1 ? name + "（" + (peers.indexOf(p) + 1) + "）" : name;
}

const properties: Record<string, string> = {
  wind: "风力",
  temperature: "气温",
  weather: "天气",
  minute: "时间",
  power: "供电量",
  hunger: "饥饿值",
  thirst: "口渴值",
  energy: "体力",
  joy: "心情",
  fresh: "鲜度",
  growth: "成长进度",
  fruit: "果实数量",
  nectar: "花蜜",
  speed: "速度",
  opacity: "透明度",
  spin: "转速",
  glow: "亮度",
  bounce: "弹跳",
  rotorSpeed: "叶片转速",
  danger: "危险程度",
  color: "颜色",
  tint: "颜色",
  action: "动作",
  servings: "食物份数",
  x: "横向位置",
  y: "高度",
  z: "纵向位置",
};
const flags: Record<string, [string, string]> = {
  night: ["天黑", "天亮"],
  residentsOutside: ["有人在外", "没有人在外"],
  outsideShelter: ["还在外面", "已回家"],
  tapped: ["被轻触", "没有被轻触"],
  contact: ["发生碰撞", "没有碰撞"],
  hit: ["刚发生碰撞", "没有新的碰撞"],
  lit: ["亮着", "没有亮"],
  chilled: ["在冷藏", "没有冷藏"],
  still: ["停下了", "在活动"],
  visible: ["可见", "不可见"],
  heat: ["在发热", "没有发热"],
  offers_food: ["有食物", "没有食物"],
  offers_water: ["提供水源", "不提供水源"],
  offers_heat: ["提供热量", "不提供热量"],
  offers_shelter: ["可以避风", "不能避风"],
};
const comparisons = { eq: "为", gt: "超过", gte: "至少", lt: "低于", lte: "不超过" };
const weather: Record<string, string> = {
  rain: "下雨",
  sun: "晴天",
  clear: "晴天",
  cloud: "多云",
  snow: "下雪",
  storm: "暴风雨",
  fog: "有雾",
};
const actions: Record<string, string> = {
  dance: "跳舞",
  sleep: "睡觉",
  jump: "跳跃",
  walk: "走动",
  idle: "休息",
};
function label(key: string) {
  return Object.hasOwn(properties, key)
    ? properties[key]
    : key.startsWith("custom_")
      ? "自定义属性"
      : "其他属性";
}
function printed(key: string, value: Scalar) {
  if (typeof value === "boolean") return value ? "开启" : "关闭";
  if (typeof value === "number")
    return key === "minute" && Number.isInteger(value) && value >= 0 && value < 1440
      ? clock(value)
      : String(value);
  if (key === "action" && Object.hasOwn(actions, value)) return actions[value];
  if (key === "weather" && Object.hasOwn(weather, value)) return weather[value];
  return "指定值";
}
export function testName(w: World, t: Test) {
  const [id, key] = t.read.split(".");
  const name = id === "sky" ? "" : objectName(w, id);
  if (t.read === "sky.minute" && t.op === "gte" && t.value === 0) return "始终";
  if (t.op === "eq") {
    if (typeof t.value === "boolean" && Object.hasOwn(flags, key))
      return name + flags[key][t.value ? 0 : 1];
    if (t.read === "sky.wind" && t.value === 0) return "停风";
    if (t.read === "sky.weather" && typeof t.value === "string" && Object.hasOwn(weather, t.value))
      return weather[t.value];
  }
  return name + label(key) + comparisons[t.op] + printed(key, t.value);
}
export function conditions(w: World, c: Control) {
  const when = c.when?.map((t) => testName(w, t)).join(c.any ? "或" : "且") || "始终";
  const except = c.unless?.map((t) => testName(w, t)).join("且");
  return { when, except };
}
export function clauseText(w: World, c: Control) {
  const { when, except } = conditions(w, c);
  return when === "始终" && except === "天黑" && !c.nightOnly
    ? "白天"
    : when + (except ? "，但" + except + "时除外" : "");
}
export function effectName(w: World, c: Control) {
  const [id, key] = c.to.split(".");
  const name = id === "sky" ? "" : objectName(w, id);
  if (c.effect === "add")
    return name + label(key) + (Number(c.value) < 0 ? "减少" : "增加") + Math.abs(Number(c.value));
  if (key === "lit") return (c.value ? "点亮" : "熄灭") + name;
  if (key === "chilled") return (c.value ? "冷藏" : "停止冷藏") + name;
  if (key === "still") return "让" + name + (c.value ? "停下" : "恢复走动");
  if (key === "visible") return (c.value ? "显示" : "隐藏") + name;
  if (key === "glow" && c.value === 1) return "让" + name + "发光";
  if (key === "spin" && c.value === 1.2) return "让" + name + "旋转";
  if (key === "action" && typeof c.value === "string" && Object.hasOwn(actions, c.value))
    return "让" + name + actions[c.value];
  if (key === "follow" && typeof c.value === "string")
    return "让" + name + "跟随" + objectName(w, c.value);
  if (key === "heat") return "让" + name + (c.value ? "发热" : "停止发热");
  return "把" + name + label(key) + "设为" + printed(key, c.value);
}

export function describeRule(w: World, c: Control) {
  const { when, except } = conditions(w, c);
  const how = effectName(w, c);
  if (
    c.mode === "while" &&
    !c.any &&
    !except &&
    c.when?.length === 2 &&
    c.when[0].read === "sky.night" &&
    c.when[0].op === "eq" &&
    c.when[0].value === true &&
    c.when[1].read.endsWith(".outsideShelter") &&
    c.when[1].op === "eq" &&
    c.when[1].value === true
  ) {
    return "天黑后，" + objectName(w, c.when[1].read.split(".")[0]) + "没回家就" + how + "。";
  }
  if (c.mode === "exit") return "当条件不再满足时，" + how + "。条件为" + clauseText(w, c) + "。";
  const prefix =
    c.mode === "every"
      ? "每隔 " + (c.interval ?? 1) + " 分钟，"
      : c.mode === "enter"
        ? "每次满足条件时，"
        : "";
  if (when === "始终" && except === "天黑" && c.mode === "while" && !c.nightOnly)
    return "白天" + how + "。";
  const trigger = when === "始终" ? "" : c.mode === "enter" ? "条件为" + when + "。" : when + "时，";
  return trigger + prefix + how + (except ? "，但" + except + "时除外" : "") + "。";
}

export function timing(c: Control) {
  const parts: string[] = [];
  if (c.mode === "once") parts.push("只执行一次");
  if (c.delay) parts.push("延后 " + c.delay + " 分钟");
  if (c.effect === "overlay" && c.mode !== "while" && c.mode !== "hold" && c.minutes)
    parts.push("持续 " + c.minutes + " 分钟");
  if (c.cooldown) parts.push("冷却 " + c.cooldown + " 分钟");
  if (c.limit) parts.push("最多 " + c.limit + " 次");
  if (c.until != null) parts.push(deadline(c));
  return parts.join(" · ");
}
export function forecastText(w: World, value: string) {
  if (!value.includes(" · ")) return value;
  let display = value;
  for (const e of w.entities) {
    const raw = e.name + " · " + e.id;
    if (display.includes(raw)) display = display.replaceAll(raw, () => objectName(w, e.id));
  }
  return display;
}
export function candidateName(w: World, id: string, editing: boolean) {
  if (!editing) return objectName(w, id);
  const rule = w.programs?.find((p) => p.id === id);
  return rule ? programName(w, rule) + " · " + describeRule(w, rule.spec) : "这条法则已移除";
}

// Trace explanations describe the readings at the time, not today's edited rule.
function readingText(w: World, s: string) {
  const match = s.match(/^([^.\s]+\.[^.\s]+) = (.+)$/);
  if (!match) return;
  const [, read, raw] = match;
  if (raw === "未设置") return "当时没有读数";
  const value =
    raw === "true" ? true : raw === "false" ? false : /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : raw;
  return testName(w, { read, op: "eq", value });
}
const supplyStatus: Record<string, string> = {
  running: "已供电",
  disconnected: "未接线",
  missing: "缺少设备",
  incompatible: "设备不匹配",
  idle: "当前无需用电",
  paused: "已暂停用电",
  outage: "没有供电",
  insufficient: "电量不足",
  yielded: "其他设备先用电",
};
export function visibleTrace(w: World, t: Trace): Trace {
  if (t.operation) return t;
  const rule =
    (t.source === "law" || t.source === "player") && /^(Power request for|Rule applied to) /.test(t.en);
  if (rule) {
    const path = t.title.match(/^(用电请求|写入属性) · ([^.\s]+)\.([^.\s]+)$/);
    const readings = t.why.split("，").map((v) => readingText(w, v));
    const why =
      readings.length && readings.every(Boolean)
        ? readings.join("，") + "。"
        : t.why === "玩家指令"
          ? "按你的指令执行。"
          : "当时的条件没有完整记录。";
    if (!path) return { ...t, title: "法则已执行", en: "The rule took effect.", why, facts: [] };
    const [, kind, id, key] = path;
    const name = id === "sky" ? "" : objectName(w, id);
    if (kind === "用电请求") {
      const pause = t.facts?.[0] === "请求暂停";
      return {
        ...t,
        title: name + " · " + (pause ? "请求暂停" : "请求") + (key === "lit" ? "照明" : "冷藏"),
        en: pause ? "The device asked to stop using power." : "The device requested power.",
        why,
        facts: [],
      };
    }
    return {
      ...t,
      title: name + " · " + (Object.hasOwn(flags, key) ? "状态" : label(key)) + "变化",
      en: "The rule took effect.",
      why,
      facts: [],
    };
  }
  if (t.source === "system" && t.en === "The exchange completed." && t.facts) {
    const facts = t.facts.flatMap((line) => {
      const found = line.match(/^([^. ]+)\.([^ ]+) (-?[\d.]+) → (-?[\d.]+) ([a-zA-Z0-9_-]+)$/);
      if (!found) return [];
      const [, owner, key, before, after] = found;
      const resource = resourceName(key);
      return [
        objectName(w, owner) +
          " · " +
          (resource === key ? "库存" : resource) +
          " " +
          before +
          " → " +
          after,
      ];
    });
    return { ...t, facts };
  }
  if (t.source === "system" && t.en === "Stock was insufficient on arrival.") return { ...t, facts: [] };
  const [port, state] = t.facts ?? [];
  if (t.source === "system" && /\.(lit|chilled)$/.test(port) && Object.hasOwn(supplyStatus, state)) {
    return { ...t, facts: [supplyStatus[state]] };
  }
  return t;
}
