import { conditionsOf } from "./living/programs";
import { clean, key, data } from "./changes";
import {
  type Entity,
  type Library,
  type World,
  type Species,
  type Work,
  type Revision,
  hash,
  one,
  visual,
} from "./types";

// Definitions are immutable. A makeover changes only one actor's visual key.
// Game state, saved laws, snapshots and other instances keep their original identity.
function fresh(raw: string, exists: (id: string) => boolean) {
  if (key(raw) && !exists(raw)) return raw;
  const stem = raw.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40);
  const base = key(stem) ? stem : "item_" + hash(raw).toString(36);
  let k = base,
    i = 2;
  while (exists(k)) k = base + "_" + i++;
  return k;
}
function target(w: World, value: string) {
  const byId = one(w, value);
  if (byId) return byId;
  const matching = w.entities.filter((e) => e.name.toLowerCase() === value.toLowerCase());
  return matching.length === 1 ? matching[0] : undefined;
}
function mapReferences(work: Work, aliases: Map<string, string>) {
  if (!aliases.size) return;
  for (const op of work.ops)
    if (op.control) {
      const rebind = (path: string) => path.replace(/^[^.]+/, (id) => aliases.get(id) ?? id);
      op.control.to = rebind(op.control.to);
      if (op.control.to.endsWith(".follow") && typeof op.control.value === "string")
        op.control.value = aliases.get(op.control.value) ?? op.control.value;
      for (const cond of conditionsOf(op.control)) cond.read = rebind(cond.read);
    }
  for (const l of work.laws) {
    // Only rewrite literal lookup arguments, never arbitrary identifiers, statements or user strings.
    l.code = l.code.replace(/\b(find|of|spawn)\(\s*(["'])([^"'\\\n]+)\2/g, (token, fn, _, ref) =>
      aliases.has(ref) ? fn + "(" + JSON.stringify(aliases.get(ref)) : token,
    );
  }
  for (const o of work.ops) {
    for (const field of ["anchor", "tether"]) {
      const ref = o.data?.[field];
      if (o.data && typeof ref === "string") o.data[field] = aliases.get(ref) ?? ref;
    }
  }
  for (const entry of work.uses ?? [])
    if (entry.bind)
      for (const slot of Object.keys(entry.bind)) {
        const v = entry.bind[slot];
        entry.bind[slot] = aliases.get(v) ?? v;
      }
}
export function prepare(w: World, lib: Library, work: Work, selected?: string, utterance = "") {
  const additions: Species[] = [],
    updates: Revision[] = [...(work.revisions || [])];
  const reserved = new Set(Object.keys(lib)),
    staged = new Set<string>();
  const assigned = new Set(w.entities.map((e) => e.id)),
    aliases = new Map<string, string>();
  // A display name is not an instance reference. Only recover a legacy
  // create-as-edit for an exact id with explicit evidence of an edit.
  const creating = /\b(create|build|summon|another|second|new|duplicate|copy|clone|add|more)\b/i.test(
    utterance,
  );
  const editing =
    /\b(edit|change|redesign|modify|replace|revise|transform|turn|update|repaint|reshape)\b/i.test(
      utterance,
    );
  const legacyEdit = (e: Entity) => !creating && (editing || selected === e.id);
  const newIds = new Set(work.ops.filter((o) => o.op === "create" && o.id).map((o) => o.id));
  if (
    creating &&
    !editing &&
    updates.some(
      (u) =>
        newIds.has(u.id) ||
        (!work.ops.some((o) => o.op === "create") && /\b(create|build|summon)\b/i.test(utterance)),
    )
  )
    throw Error("新增与修改指向同一对象，请分别操作。");
  const mark = (e: Entity, def: Species) => updates.push({ ...def, id: e.id, source: def.source! });
  for (const original of work.species) {
    const raw = clean(original.kind, 120);
    const refs = work.ops.filter((op) => op.kind === original.kind);
    if (raw && staged.has(raw)) throw Error("收到了两个同名造型，请分开描述它们。");
    staged.add(raw);
    const existing = key(raw) ? lib[raw] : undefined;
    if (existing?.source && original.source?.trim() === existing.source.trim()) continue;
    const tagged = work.ops
      .filter((op) => (op.op === "change" && !(op.id && newIds.has(op.id))) || op.op === "create")
      .map((op) => ({ op, e: op.op === "create" ? one(w, op.id) : target(w, op.id || "") }))
      .filter(({ op, e }) => {
        if (!e || e.id === "guji") return false;
        return (
          (op.kind === raw &&
            (op.op === "change" || (legacyEdit(e) && (e.kind === raw || visual(e) === raw)))) ||
          (op.op === "change" && !op.kind && (e.kind === raw || visual(e) === raw))
        );
      });
    const chosen = selected ? one(w, selected) : undefined;
    const exact =
      tagged.length === 1
        ? tagged[0].e
        : !refs.length && !creating && chosen && (chosen.kind === raw || visual(chosen) === raw)
          ? chosen
          : undefined;
    if (exact && tagged.length <= 1) {
      mark(exact, original);
      if (tagged.length) {
        const op = tagged[0].op;
        if (op.op === "create") {
          delete op.x;
          delete op.z;
          delete op.role;
          delete op.name;
        }
        op.op = "change";
        op.id = exact.id;
        delete op.kind;
      }
      continue;
    }
    if (existing && !refs.length) {
      throw Error("没法确认要改哪一个。请选中原来的对象再说，不需要重新创造。");
    }
    const id = key(raw) && !reserved.has(raw) ? raw : fresh(raw || "species", (k) => reserved.has(k));
    if (id !== raw) {
      for (const op of refs) op.kind = id;
      if (raw) aliases.set(raw, id);
    }
    reserved.add(id);
    additions.push({ ...original, kind: id });
  }
  const revised = new Set<string>();
  for (const u of updates) {
    const e = target(w, clean(u.id, 120));
    if (!e || e.id === "guji") throw Error("请选择需要改造的对象，咕叽本身不能替换。");
    if (revised.has(e.id)) throw Error("同一个对象有两份不同的动作，请分两次修改。");
    revised.add(e.id);
    const base = lib[visual(e)];
    const defaults = data({ ...base.defaults, ...u.defaults });
    const next: Species = {
      ...base,
      source: u.source,
      defaults,
      family: e.kind,
      desc: clean(u.desc, 720) || base.desc,
      en: clean(u.en, 40) || base.en,
      title: clean(u.title, 26) || base.title,
      tags: Array.isArray(u.tags) ? [...new Set([...base.tags, ...u.tags])] : base.tags,
      aliases: u.aliases ?? base.aliases,
      height: u.height ?? base.height,
      radius: u.radius ?? base.radius,
    };
    const digest = hash(
      JSON.stringify([e.kind, next.source, defaults, next.height, next.radius]),
    ).toString(36);
    const name = e.kind.slice(0, 35) + "_v" + digest;
    if (lib[name]?.source === next.source) next.kind = name;
    else {
      next.kind = fresh(name, (k) => reserved.has(k));
      reserved.add(next.kind);
      additions.push(next);
    }
    // Older outputs sometimes try to delete and recreate the actor to replace the geometry.
    work.ops = work.ops.filter((op) => op.id !== e.id || op.op !== "remove");
    for (const op of work.ops)
      if (op.id === e.id && op.op === "create") {
        op.op = "change";
        delete op.x;
        delete op.z;
        delete op.name;
        delete op.role;
        delete op.kind;
      }
    work.ops.unshift({ op: "revise", id: e.id, kind: next.kind });
  }
  work.species = additions;
  work.revisions = [];
  for (const op of work.ops) {
    if (op.op === "create") {
      const raw = clean(op.id, 150),
        existing = raw ? one(w, raw) : undefined;
      if (
        existing &&
        legacyEdit(existing) &&
        existing.kind === op.kind &&
        existing.id !== "guji" &&
        op.count == null &&
        (!op.name || op.name === existing.name) &&
        (existing.id === selected || work.laws.length > 0)
      ) {
        op.op = "change";
        delete op.kind;
        delete op.x;
        delete op.z;
        delete op.name;
        delete op.role;
        continue;
      }
      if (
        raw &&
        assigned.has(raw) &&
        (work.ops.some(
          (o) =>
            (o !== op && o.id === raw) ||
            o.data?.anchor === raw ||
            o.data?.tether === raw ||
            (o.control &&
              (o.control.to.startsWith(raw + ".") ||
                (o.control.to.endsWith(".follow") && o.control.value === raw) ||
                conditionsOf(o.control).some((t) => t.read.startsWith(raw + ".")))),
        ) ||
          work.laws.some(
            (l) => l.code.includes(JSON.stringify(raw)) || l.code.includes("'" + raw + "'"),
          ))
      )
        throw Error("新旧对象的名字太接近，法则无法区分。请给新对象起一个不同的名字。");
      const id = fresh(raw || "actor", (k) => assigned.has(k));
      if (raw !== id && raw && !assigned.has(raw)) aliases.set(raw, id);
      op.id = id;
      assigned.add(id);
      for (let i = 2; i <= Math.min(op.count ?? 1, 24); i++) assigned.add(id + "_" + i);
    } else if (
      op.id &&
      !["task", "relate", "cancel", "toggle", "persist"].includes(op.op) &&
      op.op !== "forget" &&
      op.op !== "enable" &&
      op.op !== "signal"
    ) {
      op.id = aliases.get(op.id) ?? (newIds.has(op.id) ? op.id : (target(w, op.id)?.id ?? op.id));
    }
  }
  mapReferences(work, aliases);
  return work;
}
