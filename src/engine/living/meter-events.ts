import type { Charge, PowerBill } from "../../contracts/electricity";
import { one, trace, type World } from "../types";

const reasons = {
  running: "获得供电",
  disconnected: "接线已断开",
  missing: "缺少设备或目标",
  incompatible: "缺少所需能力",
  idle: "没有需要保鲜的食物",
  paused: "收到暂停请求",
  outage: "电源没有供给",
  insufficient: "总供给不足以启动",
  yielded: "其他设备先获得供电",
};
const ids = (items: (number | undefined)[]) => [...new Set(items.filter((x): x is number => x != null))];

// These traces observe a finished allocation. Neither the history nor its
// retention window participates in deciding which appliance gets a unit.
export function recordMeter(w: World, bill: PowerBill) {
  const evidence = (w.evidence ??= {});
  const scriptedWind =
    w.laws.some((l) => l.on && l.layers?.some((a) => !a.id && a.values.wind != null)) &&
    !w.programs?.some((p) => p.won && p.spec.to === "sky.wind");
  const supply = trace(w, {
    title: "本分钟可供电 " + bill.supply + " 单位",
    source: "nature",
    actors: [],
    basis: scriptedWind || bill.sources.length > 5 ? "unknown" : "observed",
    parents: scriptedWind ? [] : ids(bill.sources.map((s) => evidence[s.id + ".power"])),
    en: "Available electricity: " + bill.supply + ".",
    why:
      bill.sources.map((s) => (one(w, s.id)?.name ?? s.id) + " 供电 " + s.supplied).join("，") ||
      "没有已接入的电源",
  });
  const label = (row: Charge) => one(w, row.device)?.name ?? row.port;
  const rows = [...bill.charges].sort((a, b) => b.received - a.received);
  // At most 12 recorded outlets, 2 entries each, plus shared generation.
  // A port outside the budget must not inherit last minute's cause.
  for (const row of rows) delete evidence[row.port];
  for (const row of rows.slice(0, 12)) {
    const [target, field] = row.port.split(".");
    const name = label(row);
    const program = w.programs?.find((p) => p.id === row.rule);
    const before = row.ahead.map((p) => bill.charges.find((r) => r.port === p)!);
    const parents = ids([
      ...before.map((r) => evidence[r.port]),
      row.requested ? supply.no : undefined,
      program?.event,
      !program && row.requested ? evidence[target + ".priority_" + field] : undefined,
      evidence[target + ".wire_" + field],
    ]);
    const choice = trace(w, {
      source: "system",
      actors: [target],
      rule: row.rule,
      parents,
      basis:
        parents.length > 5 ||
        (program && !program.event) ||
        (row.reason === "paused" && !program) ||
        before.some((r) => !evidence[r.port])
          ? "unknown"
          : "observed",
      title:
        name + " · " + (before.length ? "让位给" + before.map(label).join("、") : reasons[row.reason]),
      en: "Requested " + row.requested + ", received " + row.received + ".",
      why:
        (program ? program.name + " · " : "") +
        "优先级 " +
        row.priority +
        "，申请 " +
        row.requested +
        "，实得 " +
        row.received +
        " 单位",
      facts: [row.port, row.reason],
    });
    const effect = row.received
      ? choice
      : trace(w, {
          source: "system",
          actors: [target],
          parents: [choice.no],
          title: name + " 未运行",
          en: "The appliance did not run.",
          why: field === "chilled" ? "这一分钟没有保鲜效果。" : "这一分钟没有照明效果。",
        });
    evidence[row.port] = effect.no;
  }
}

export function recordDecay(w: World, id: string, before: number, after: number) {
  const evidence = (w.evidence ??= {});
  const service = evidence[id + ".chilled"];
  if (after >= before) return;
  if (!service) {
    delete evidence[id + ".fresh"];
    return;
  }
  const event = trace(w, {
    source: "nature",
    actors: [id],
    parents: [service],
    title: (one(w, id)?.name ?? id) + (after === 0 ? " 已变质" : " 鲜度下降"),
    en: "Freshness fell from " + before + " to " + after + ".",
    why: "鲜度从 " + before + "% 降至 " + after + "%，损失 " + (before - after) + " 个百分点。",
  });
  evidence[id + ".fresh"] = event.no;
}
