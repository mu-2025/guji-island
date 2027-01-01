import { key } from "./changes";
import { hash, one, type Law, type Library, type Recipe, type Work, type World } from "./types";
import type { Playset, PortableLaw, Slot } from "../contracts/playset";
import type { Signal } from "../contracts/relations";
import { editable, signalTests, subjectOf } from "./relations";
import { conditionName, signals, validatePlayset } from "./playset-format";
import { plots } from "./living/cultivation";
import type { Program, Test } from "./living/programs";

// The vault stores code once, with the actual arguments inferred from its quoted
// instance ids. A fresh binding only rewrites those exact identifier literals.
const identifiers = /(['"])([A-Za-z][\w-]{0,56})\1/g;
export function recipe(w: World, l: Law, lib: Library): Recipe {
  const values = [...l.code.matchAll(identifiers)].map((m) => m[2]);
  const slots = w.entities
    .filter((e) => values.includes(e.id) && !lib[e.id])
    .map((e) => ({ id: e.id, kind: e.kind, name: e.name }));
  const needs = [...new Set(values.filter((v) => !!lib[v] && !w.entities.some((e) => e.id === v)))];
  return {
    key: "r" + hash(l.code).toString(36),
    title: l.title,
    en: l.en,
    cues: l.cues,
    slots,
    needs,
    code: l.code,
  };
}
export function reuse(w: World, work: Work, saved: Recipe[]) {
  if (!work.uses?.length) return;
  const present = w.entities.map((e) => ({ id: e.id, kind: e.kind }));
  for (const op of work.ops)
    if (op.op === "create" && op.kind && op.id) {
      present.push({ id: op.id, kind: op.kind });
      for (let i = 1; i < Math.min(24, op.count ?? 1); i++)
        present.push({ id: op.id + "_" + (i + 1), kind: op.kind });
    }
  for (const use of work.uses) {
    const r = saved.find((a) => a.key === use.key);
    if (!r) throw Error("这条法则还没保存，换一种描述再试。");
    const bindings = new Map<string, string>();
    for (const slot of r.slots) {
      const value = use.bind?.[slot.id] || slot.id;
      if (!key(value) || !present.some((e) => e.id === value && e.kind === slot.kind))
        throw Error("需要给法则指定一个对应的 " + slot.name + "。");
      bindings.set(slot.id, value);
    }
    if (new Set(bindings.values()).size < bindings.size) throw Error("同一法则的不同位置需要不同对象。");
    if (!key(use.id) || w.laws.some((l) => l.id === use.id)) throw Error("请给新法则换一个编号。");
    const code = r.code.replace(identifiers, (raw, q, id) =>
      bindings.has(id) ? q + bindings.get(id) + q : raw,
    );
    work.laws.push({
      id: use.id,
      cues: r.cues,
      title: use.title || r.title,
      en: use.en || r.en,
      code,
    });
  }
  work.uses = [];
}

// Export from confirmed, typed conditions only. Never interpolate names,
// identifiers, code, arbitrary strings or snippets from the private world.
function signalOf(tests: Test[] | undefined, subject?: string) {
  return (Object.keys(signals) as Signal[]).find((signal) => {
    const expected = signalTests(signal, subject);
    return (
      tests?.length === expected.length &&
      expected.every(
        (e, i) => tests[i].read === e.read && tests[i].op === e.op && tests[i].value === e.value,
      )
    );
  });
}
function powerClause(w: World, p: Program) {
  const c = p.spec,
    subject = subjectOf(c);
  const when = signalOf(c.when, subject),
    unless = signalOf(c.unless, subject);
  if (
    !p.on ||
    (subject && one(w, subject)?.role !== "walker") ||
    !when ||
    (c.unless?.length && !unless) ||
    unless === "always" ||
    unless === when ||
    c.effect !== "overlay" ||
    c.minutes !== 1 ||
    c.any ||
    c.limit ||
    c.delay ||
    c.cooldown ||
    typeof c.value !== "boolean" ||
    (c.until !== undefined && c.until <= w.minute)
  )
    return;
  const time: Pick<PortableLaw, "nights" | "remaining"> = {};
  if (c.nightOnly) {
    if (!c.until || c.until % 1440 !== 360) return;
    time.nights =
      Math.floor(c.until / 1440) - Math.floor(w.minute / 1440) + Number(w.minute % 1440 < 360);
    if (time.nights < 1 || time.nights > 7) return;
  } else if (c.until !== undefined) {
    time.remaining = c.until - w.minute;
    if (time.remaining > 14400) return;
  }
  return { when, ...(unless ? { unless } : {}), priority: c.priority ?? 0, value: c.value, ...time };
}
export function portableChoices(w: World) {
  return [
    ...editable(w).flatMap((p) => {
      const clause = powerClause(w, p);
      const [id, field] = p.spec.to.split(".");
      return clause
        ? [
            {
              key: "power/" + p.id,
              label:
                (one(w, id)?.name ?? id) +
                " · " +
                (clause.value ? "申请" : "暂停") +
                (field === "lit" ? "照明" : "冷藏") +
                " · " +
                conditionName(clause),
            },
          ]
        : [];
    }),
    ...plots(w).map((t) => ({ key: "crop/" + t.id, label: t.name + " · 种植配方" })),
  ];
}
export function exportPlayset(w: World, selection: string[]): Playset {
  if (
    !Array.isArray(selection) ||
    !selection.length ||
    selection.length > 8 ||
    new Set(selection).size !== selection.length
  )
    throw Error("请选择 1 至 8 项不同的规则或配方。");
  const pack: Playset = { format: "guji-playset", version: 1, slots: [], permissions: [], rules: [] };
  const index = new Map<string, number>();
  function slot(role: Slot, id: string) {
    const ref = role + "/" + id;
    if (!index.has(ref)) index.set(ref, pack.slots.push(role) - 1);
    return index.get(ref)!;
  }
  for (const item of selection) {
    const program = editable(w).find((p) => "power/" + p.id === item);
    const clause = program && powerClause(w, program);
    if (clause && program) {
      const [id, field] = program.spec.to.split(".");
      const target = slot(field as "lit" | "chilled", id),
        subject = subjectOf(program.spec);
      pack.rules.push({
        kind: "power",
        target,
        ...(subject ? { subject: slot("resident", subject) } : {}),
        ...clause,
      });
      continue;
    }
    const field = plots(w).find((t) => "crop/" + t.id === item);
    if (!field) throw Error("有一项规则已失效或不支持带走。请重新选择。");
    const { input, cost, yield: amount, minutes, when, policy } = field.port.plot.recipe;
    pack.rules.push({
      kind: "crop",
      target: slot("plant", field.id),
      input: slot("supply", input.binding + "/" + input.key),
      cost,
      yield: amount,
      minutes,
      when,
      policy,
    });
  }
  pack.permissions = [...new Set(pack.rules.map((r) => r.kind))];
  validatePlayset(pack);
  return pack;
}
