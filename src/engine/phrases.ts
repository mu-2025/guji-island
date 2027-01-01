import type { RelationDraft, Signal } from "../contracts/relations";

const prioritySuffix = /,\s*(?:优先级\s*|priority )(10|[0-9])$/i;
export function withPriority(phrase: string, priority: number) {
  const body = phrase
    .normalize("NFKC")
    .trim()
    .replace(/[。.!！]$/, "")
    .trim()
    .replace(prioritySuffix, "")
    .trim();
  return body + (/[\u3400-\u9fff]/.test(body) ? "，优先级 " : ", priority ") + priority;
}

// A deliberately small offline grammar for the relation editor. Unrecognized
// clauses are rejected as a whole, never silently stripped or sent elsewhere.
export function relationPhrase(raw: string): RelationDraft {
  const text = raw
    .normalize("NFKC")
    .trim()
    .replace(/[。.!！]$/, "")
    .trim()
    .toLowerCase();
  if (text.length > 150) throw Error("短句过长，请分开预览。");
  const rank = text.match(/^(?:优先级改为\s*|change the priority to )(10|[0-9])$/);
  if (rank) return { version: 1, op: "patch", patch: { priority: +rank[1] } };
  const nights = text.match(
    /^(?:only for the next |接下来|只在接下来|只用)(one|two|一|两|二|[1-7])(?: nights?|个?夜晚|晚)$/,
  );
  if (nights) {
    const count = ["two", "二", "两"].includes(nights[1])
      ? 2
      : ["one", "一"].includes(nights[1])
        ? 1
        : Number(nights[1]);
    return { version: 1, op: "patch", patch: { duration: { kind: "nights", count } } };
  }
  const change = text.match(/^(?:change it to |only until |until |改到|只到|改为)\s*(\d\d:\d\d)$/);
  if (change)
    return { version: 1, op: "patch", patch: { duration: { kind: "clock", time: change[1] } } };
  const minutes = text.match(
    /^(?:only for (?:the next )?|缩短到|改为)\s*(\d{1,5})(?: minutes?|\s*分钟)$/,
  );
  if (minutes)
    return { version: 1, op: "patch", patch: { duration: { kind: "minutes", count: +minutes[1] } } };
  if (
    /^(?:pause this rule|暂停这条法则|暂停这条规则|resume this rule|恢复这条法则|恢复这条规则)$/.test(
      text,
    )
  )
    return { version: 1, op: "patch", patch: { enabled: /^(resume|恢复)/.test(text) } };
  const order = text.match(prioritySuffix);
  const body = order ? text.slice(0, order.index).trim() : text;
  const timed = body.match(/(?: until |直到|到)\s*(\d\d:\d\d)$/);
  const sentence = timed ? body.slice(0, timed.index).trim() : body;
  const inputs: Record<string, Signal> = {
    "someone is outside after dark": "nightOutside",
    天黑后有人在外面: "nightOutside",
    天黑后有人在外: "nightOutside",
    "someone is outside": "outside",
    有人在外: "outside",
    有人在外面: "outside",
    "everyone is home": "home",
    大家都到家: "home",
    "it is dark": "night",
    天黑: "night",
    下雨: "rain",
    "it rains": "rain",
    "the wind stops": "calm",
    停风: "calm",
  };
  const parts = sentence.split(/(?:,? unless |,?除非| when | while )/);
  const exception = /(?: unless |除非)/.test(sentence);
  const condition = inputs[parts[1]];
  const prefixes: Record<string, Signal> = {
    天黑后: "night",
    入夜后: "night",
    下雨时: "rain",
    有人在外时: "outside",
    天黑后有人在外时: "nightOutside",
    大家到家后: "home",
    大家都到家后: "home",
    停风时: "calm",
  };
  const command = parts[0].match(
    /^(?:(天黑后有人在外时|天黑后|入夜后|下雨时|有人在外时|大家到家后|大家都到家后|停风时),?\s*)?(优先冷藏|给食物保鲜|保持冷藏|暂停冷藏|优先照明|开灯|关灯|keep food cold|pause cooling|turn on the lamp|keep the light on|turn off the lamp)( after dark)?$/,
  );
  if (
    !command ||
    parts.length > 2 ||
    (parts.length === 2 && !Object.hasOwn(inputs, parts[1])) ||
    ((command[1] || command[3]) && parts.length === 2 && !exception) ||
    (command[1] && command[3])
  )
    throw Error("这句话还不能完整表达。请检查短句格式，或改用手动设置。");
  const action = command[2];
  return {
    version: 1,
    op: "add",
    field: /冷藏|保鲜|food|cooling/.test(action) ? "chilled" : "lit",
    value: !/(暂停|关灯|off|pause)/.test(action),
    when: command[1]
      ? prefixes[command[1]]
      : command[3]
        ? "night"
        : !exception && condition
          ? condition
          : "always",
    ...(exception ? { unless: condition } : {}),
    priority: order ? +order[1] : 5,
    ...(timed ? { duration: { kind: "clock", time: timed[1] } } : {}),
  };
}
