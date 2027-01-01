import type { Playset, PortableLaw, Slot } from "../contracts/playset";
import type { CropRecipe } from "../contracts/ports";
import { applyOp } from "./changes";
import { checkField, inputs, sourceOf, policyName } from "./living/cultivation";
import { resourceName, phaseName } from "./living/equipment";
import { compatible } from "./living/electricity";
import { advance, editSnapshot } from "./rules";
import type { PowerBill } from "../contracts/electricity";
import { conditionName, validatePlayset, roles } from "./playset-format";
import { previewRelation } from "./relations";
import { one, visible, type World, type Change, type Library } from "./types";

type Option = { value: string; label: string; id: string; input?: CropRecipe["input"] };
export function choicesFor(w: World, role: Slot): Option[] {
  if (role === "supply")
    return inputs(w).flatMap((input) => {
      const s = sourceOf(w, input);
      if (!s || !visible(s.e)) return [];
      return [
        {
          value: [s.e.id, input.binding, input.key, input.unit].join("/"),
          label:
            s.e.name +
            " · " +
            s.e.id +
            " · " +
            resourceName(input.key) +
            " (" +
            s.stock.amount +
            " " +
            input.unit +
            ") · " +
            phaseName[s.when],
          id: s.e.id,
          input,
        },
      ];
    });
  return w.entities
    .filter((e) => {
      if (!visible(e)) return false;
      if (role === "resident") return e.role === "walker";
      if (role === "plant") {
        if (e.port || e.role !== "plant") return false;
        try {
          checkField(w, e);
          return true;
        } catch {
          return false;
        }
      }
      return (
        e.port?.profile.wire === role &&
        compatible(w, e.id, role) &&
        w.circuit?.loads.some(
          (l) => l.connected && l.target === e.id && l.device === e.id && l.field === role,
        )
      );
    })
    .map((e) => ({
      id: e.id,
      value: [e.id, e.port?.binding ?? "", e.born].join("/"),
      label: e.name + " · " + e.id,
    }));
}
export function slotLabel(p: Playset, i: number) {
  const role = p.slots[i];
  return roles[role] + " " + (1 + p.slots.slice(0, i).filter((r) => r === role).length);
}
export function ruleTime(rule: PortableLaw) {
  if (rule.remaining) return rule.remaining + " 分钟";
  if (rule.nights) return "仅接下来 " + rule.nights + " 晚";
  return "长期";
}
export function clauseLabel(p: Playset, i: number) {
  const r = p.rules[i];
  if (r.kind === "crop")
    return (
      phaseName[r.when] +
      "累计 " +
      r.minutes +
      " 分钟，用 " +
      r.cost +
      " 份原料育苗或结 " +
      r.yield +
      " 颗果实，" +
      policyName[r.policy]
    );
  return (
    conditionName(r) +
    "，" +
    (r.value ? "申请" : "暂停") +
    (p.slots[r.target] === "lit" ? "照明" : "冷藏") +
    " · 优先级 " +
    r.priority +
    " · " +
    ruleTime(r)
  );
}
const caption = "导入跨岛玩法";
const unavailable = "玩法包或目标已改变，请重新预览。";
function compile(w: World, lib: Library, p: Playset, bindings: string[]) {
  validatePlayset(p);
  if (!Array.isArray(bindings) || bindings.length !== p.slots.length)
    throw Error("每个位置都要手动指定对象。");
  const choices = p.slots.map((role, i) => {
    const item = choicesFor(w, role).find((s) => s.value === bindings[i]);
    if (!item) throw Error(slotLabel(p, i) + " 缺少符合条件的对象，请重新选择。");
    return item;
  });
  if (new Set(bindings).size !== bindings.length)
    throw Error("不同位置不能重复使用同一个对象或同一份原料。");
  const trial = structuredClone(w);
  const operations: Change[] = [];
  const lines: string[] = [];
  const warnings = new Set<string>();
  const loads = new Set<string>();
  for (const [i, r] of p.rules.entries()) {
    const e = choices[r.target];
    let op: Change;
    if (r.kind === "crop") {
      const supplier = choices[r.input];
      const input = supplier.input!;
      const recipe: CropRecipe = {
        version: 1,
        input,
        cost: r.cost,
        yield: r.yield,
        minutes: r.minutes,
        policy: r.policy,
        when: r.when,
      };
      op = { op: "ability", id: e.id, ability: { kind: "cultivate", recipe } };
      lines.push(e.label + " ← " + supplier.label + "。" + clauseLabel(p, i) + "。");
      const slot = sourceOf(w, input)!;
      if (slot.stock.amount < r.cost) warnings.add(slot.e.name + " 库存不足，要等补货。");
      if (!w.traits.garden) warnings.add("生长与结果已关闭，开启后才会生长。");
    } else {
      const field = p.slots[r.target] as "lit" | "chilled";
      const person = r.subject === undefined ? undefined : choices[r.subject];
      const next = previewRelation(trial, {
        version: 1,
        op: "add",
        field,
        target: e.id,
        priority: r.priority,
        value: r.value,
        when: r.when,
        ...(person ? { subject: person.id } : {}),
        ...(r.unless ? { unless: r.unless } : {}),
        ...(r.remaining
          ? { duration: { kind: "minutes", count: r.remaining } }
          : r.nights
            ? { duration: { kind: "nights", count: r.nights } }
            : {}),
      });
      if (next.status !== "ready") throw Error(next.reason);
      if (
        trial.programs?.some(
          (q) =>
            q.on && q.kind === "relate" && JSON.stringify(q.spec) === JSON.stringify(next.next.spec),
        )
      )
        throw Error(e.label + " 已有相同法则，取消重复项再导入。");
      if (next.conflicts.length)
        warnings.add(e.label + " 已有同类规则。原规则保留，同时满足时按优先级和编号决定。");
      op = next.operation;
      const port = e.id + "." + field;
      loads.add(port);
      lines.push(e.label + (person ? " · 观察 " + person.label : "") + "。" + clauseLabel(p, i) + "。");
    }
    applyOp(trial, lib, op);
    operations.push(op);
  }
  // Rehearse the same atomic edit Game.commit will make. Never advance time,
  // run player code or consume power on the live world to estimate a cost.
  const after = structuredClone(w);
  editSnapshot(
    after,
    lib,
    { origin: "control", cn: caption, en: "", ops: operations, species: [], laws: [] },
    caption,
  );
  let maxDemand = 0,
    sample: string | undefined;
  const forecast: string[] = [];
  if (after.circuit && p.permissions.includes("power")) {
    const circuit = after.circuit;
    if (
      p.rules.some((r) => r.kind === "power" && r.value) &&
      !circuit.sources.some((s) => {
        const source = one(after, s.id);
        return s.connected && source && visible(source);
      })
    )
      throw Error("缺少已接通的可见电源。先在「万物」安装供能能力，再回来预览。");
    maxDemand = circuit.loads.reduce(
      (n, l) => n + (loads.has(l.target + "." + l.field) ? l.units : 0),
      0,
    );
    const bills: PowerBill[] = [];
    if (after.laws.some((l) => l.on)) warnings.add("这座岛有脚本法则，预演未计入脚本影响。");
    advance(after, lib, [], undefined, undefined, undefined, bills);
    const bill = bills[0];
    sample =
      "下一分钟全岛可供 " + bill.supply + " 份电，预计使用 " + (bill.supply - bill.remaining) + " 份。";
    for (const item of bill.charges.filter((c) => loads.has(c.port))) {
      const name = one(w, item.port.split(".")[0])!.name;
      forecast.push(
        name +
          " · " +
          (item.received
            ? "获得 " + item.received + " 份电"
            : item.requested
              ? "未分到电"
              : item.reason === "paused"
                ? "已暂停"
                : "无需求"),
      );
      if (item.reason === "idle") warnings.add(name + " 目前没有需要冷藏的食物。");
      if (item.requested > item.received) warnings.add(name + " 下一分钟分不到足够的电。");
    }
  }
  return {
    at: [w.seed, w.minute, w.seq, w.serial],
    operations,
    lines,
    warnings: [...warnings],
    maxDemand,
    sample,
    forecast,
  };
}
export function previewPlayset(w: World, lib: Library, pack: Playset, bindings: string[]) {
  const p = structuredClone(pack),
    map = [...bindings];
  const preview = compile(w, lib, p, map);
  const evidence = JSON.stringify(preview);
  return {
    lines: preview.lines,
    warnings: preview.warnings,
    maxDemand: preview.maxDemand,
    sample: preview.sample,
    forecast: preview.forecast,
    confirm(current: World, library: Library) {
      if (current !== w) throw Error(unavailable);
      const verified = compile(current, library, p, map);
      if (JSON.stringify(verified) !== evidence) throw Error(unavailable);
      return { label: caption + " · " + verified.operations.length + " 项", ops: verified.operations };
    },
  };
}
