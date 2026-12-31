import type { Trace } from "./types";

export type TrailItem =
  | { kind: "entry"; depth: number; entry: Trace }
  | { kind: "empty" | "missing" | "cycle" | "limit" | "unknown"; depth: number; no?: number };

// Follow recorded edges only. Two events sharing a minute or actor are not
// evidence of causation. Duplicate identities in an imported log are ambiguous.
export function causes(history: readonly Trace[], no?: number, budget = 16): TrailItem[] {
  if (no === undefined) return [{ kind: "empty", depth: 0 }];
  const byId = new Map<number, Trace | undefined>();
  for (const event of history.slice(-180)) byId.set(event.no, byId.has(event.no) ? undefined : event);
  const path = new Set<number>();
  const visited = new Set<number>();
  const out: TrailItem[] = [];
  let clipped = false;
  const limit = Number.isSafeInteger(budget) ? Math.max(1, Math.min(32, budget)) : 16;
  function visit(id: number, depth: number) {
    if (out.length >= limit) {
      if (!visited.has(id) || path.has(id)) clipped = true;
      return;
    }
    if (path.has(id)) {
      out.push({ kind: "cycle", depth, no: id });
      return;
    }
    if (visited.has(id)) return;
    visited.add(id);
    const entry = byId.get(id);
    if (!entry) {
      out.push({ kind: "missing", depth, no: id });
      return;
    }
    const unknown = entry.basis === "unknown" || (!entry.parents.length && entry.basis !== "observed");
    if (out.length === limit - 1 && (entry.parents.length || unknown)) {
      out.push({ kind: "limit", depth, no: id });
      return;
    }
    out.push({ kind: "entry", depth, entry });
    path.add(id);
    for (const parent of entry.parents.slice(0, 5)) visit(parent, depth + 1);
    path.delete(id);
    if (unknown || entry.parents.length > 5) {
      if (out.length < limit)
        out.push({ kind: unknown ? "unknown" : "limit", depth: depth + 1, no: id });
      else clipped = true;
    }
  }
  visit(no, 0);
  if (clipped) out[limit - 1] = { kind: "limit", depth: 0 };
  return out;
}
