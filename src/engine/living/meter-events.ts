import type { Charge, PowerBill } from "../../contracts/electricity";
import { attr, one, trace, type Data, type Trace, type World } from "../types";

const sourceLabels = {
  missing: "未找到电源",
  disconnected: "电源已断开",
  hidden: "电源不可见",
  unavailable: "没有有效功率",
  empty: "库存已用完",
  closed: "未到供给时段",
};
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

// The persistent value and a temporary overlay have different lifetimes.
// Only store a trace reference, never a second copy of the power reading.
export function invalidatePower(w: World, id: string, data: Data) {
  if (
    !w.evidence ||
    (data.power === undefined && data.windRotor === undefined) ||
    !w.circuit?.sources.some((s) => s.id === id)
  )
    return;
  if (data.power !== undefined) delete w.evidence[id + ".storedPower"];
  delete w.evidence[id + ".power"];
}
export function powerWrite(w: World, id: string, no: number) {
  if (!w.circuit?.sources.some((s) => s.id === id)) return;
  const evidence = (w.evidence ??= {});
  evidence[id + ".storedPower"] = no;
  evidence[id + ".power"] = no;
}

// These traces observe a finished allocation. Neither the history nor its
// retention window participates in deciding which appliance gets a unit.
export function recordMeter(w: World, bill: PowerBill) {
  const evidence = (w.evidence ??= {});
  const scriptedWind =
    w.laws.some((l) => l.on && l.layers?.some((a) => !a.id && a.values.wind != null)) &&
    !w.programs?.some((p) => p.won && p.spec.to === "sky.wind");
  // A disconnected or hidden source never contributed a power sample.
  // The wind can only explain the output of a rotor that was actually read.
  const parents: number[] = [];
  let unknown = false;
  for (const sample of bill.sources) {
    if (sample.status !== "measured" || sample.used !== undefined) continue;
    const source = one(w, sample.id);
    const path = sample.id + ".power";
    if (source && attr(source, "windRotor")) {
      if (scriptedWind) unknown = true;
      else if (evidence[path]) parents.push(evidence[path]);
    } else {
      const overlay = w.programs?.find(
        (p) => p.won && p.spec.effect === "overlay" && p.spec.to === path,
      );
      const scripted = w.laws.some(
        (l) => l.on && l.layers?.some((a) => a.id === sample.id && a.values.power != null),
      );
      if (overlay?.event) parents.push(overlay.event);
      else if (scripted) unknown = true;
      else {
        // A completed set/add no longer has an active program. Older worlds
        // can still have the corresponding event on the effective field.
        const stored = evidence[sample.id + ".storedPower"] ?? evidence[path];
        if (stored) parents.push(stored);
      }
    }
  }
  const supply = trace(w, {
    title: "本分钟可供电 " + bill.supply + " 单位",
    source: "nature",
    actors: [],
    basis: unknown || new Set(parents).size > 5 ? "unknown" : "observed",
    parents,
    en: "Available electricity: " + bill.supply + ".",
    why:
      bill.sources
        .map(
          (s) =>
            (one(w, s.id)?.name ?? s.id) +
            " · " +
            (s.used !== undefined
              ? "可供 1，实际消耗 " + s.used
              : s.status === "measured"
                ? "供电 " + s.supplied
                : sourceLabels[s.status]),
        )
        .join("，") || "没有已接入的电源",
  });
  const label = (row: Charge) => one(w, row.device)?.name ?? row.port;
  const rows = [...bill.charges].sort((a, b) => b.received - a.received);
  // At most 12 recorded outlets, 2 entries each, plus shared generation.
  // A port outside the budget must not inherit last minute's cause.
  for (const row of rows) delete evidence[row.port];
  for (const row of rows.slice(0, 12)) {
    const [target, field] = row.port.split(".");
    const name = label(row);
    // Priority matters only to competitors. An outage cannot be explained
    // by which appliance would have won a unit had one been available.
    const contested = row.reason === "yielded" || rows.some((other) => other.ahead.includes(row.port));
    const program =
      contested || row.reason === "paused" ? w.programs?.find((p) => p.id === row.rule) : undefined;
    const before = row.ahead.map((p) => bill.charges.find((r) => r.port === p)!);
    const parents = ids([
      ...before.map((r) => evidence[r.port]),
      row.requested ? supply.no : undefined,
      program?.event,
      !program && contested ? evidence[target + ".priority_" + field] : undefined,
      row.received || contested || row.reason === "disconnected"
        ? evidence[target + ".wire_" + field]
        : undefined,
    ]);
    const choice = trace(w, {
      source: "system",
      actors: [target],
      rule: program?.id,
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
        (contested ? "优先级 " + row.priority + "，" : "") +
        "申请 " +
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

// Only a live receipt can attest to the values used by this step. Keep the
// numbers off saved traces, and never recover them from a translated label.
const decays = new WeakMap<Trace, Readonly<{ id: string; before: number; after: number }>>();
export function decayReceipt(event: Trace) {
  return decays.get(event);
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
  decays.set(event, { id, before, after });
  evidence[id + ".fresh"] = event.no;
}
