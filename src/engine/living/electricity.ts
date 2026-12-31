import { key } from "../properties";
import { attr, cap, isNight, num, one, visible, type World } from "../types";
import { offers } from "./semantics";
import { recordMeter } from "./meter-events";

import type { Circuit, Outlet, Charge, PowerBill, Supply } from "../../contracts/electricity";

export const port = (line: Pick<Outlet, "target" | "field">) => line.target + "." + line.field;
const units = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 10000;
const unique = (ids: string[]) => new Set(ids).size === ids.length;
const bounded = (rows: unknown[]) => Array.isArray(rows) && rows.length <= 32;
const rank = (n: number) => Number.isInteger(n) && n >= 0 && n <= 10;
export function validateCircuit(c: Circuit) {
  if (
    !c ||
    c.version !== 1 ||
    !Number.isSafeInteger(c.cursor) ||
    c.cursor < 0 ||
    !bounded(c.sources) ||
    !bounded(c.loads) ||
    !bounded(c.paths) ||
    c.sources.some(
      (s) =>
        !s ||
        !key(s.id) ||
        !units(s.capacity) ||
        typeof s.connected !== "boolean" ||
        (s.stockBinding !== undefined && (!key(s.stockBinding) || s.capacity !== 1)),
    ) ||
    c.loads.some(
      (l) =>
        !l ||
        !key(l.target) ||
        !["lit", "chilled"].includes(l.field) ||
        (l.device !== undefined && !key(l.device)) ||
        !units(l.units) ||
        !rank(l.priority) ||
        typeof l.connected !== "boolean",
    ) ||
    c.paths.some(
      (r) =>
        !r ||
        !key(r.walker) ||
        !bounded(r.lights) ||
        !r.lights.every(key) ||
        !unique(r.lights) ||
        !Number.isFinite(r.darkSpeed) ||
        r.darkSpeed < 0 ||
        r.darkSpeed > 1,
    )
  )
    throw Error("电路版本、端口或用量无效。");
  const devices = [
    ...c.sources.map((s) => s.id),
    ...c.loads.flatMap((l) => (l.device ? [l.device] : [])),
  ];
  if (!unique(devices) || !unique(c.loads.map(port)) || !unique(c.paths.map((p) => p.walker)))
    throw Error("请勿重复接入同一设备、用电端口或路段。");
}

export function compatible(w: World, device: string, field: Outlet["field"]) {
  const e = one(w, device);
  return !!e && offers(e, field === "lit" ? "light" : "cooling");
}

function request(w: World, load: Outlet): Charge {
  const target = one(w, load.target);
  const device = one(w, load.device);
  const id = port(load);
  const program = w.programs?.find((p) => p.on && p.won && p.spec.to === id);
  const scripted = w.laws.some(
    (l) =>
      l.on &&
      l.layers?.some((layer) => layer.id === load.target && layer.values[load.field] !== undefined),
  );
  const order = program?.spec.value ?? (scripted ? target?.fx[load.field] : undefined);
  const row: Charge = {
    port: id,
    device: load.device,
    received: 0,
    requested: 0,
    ahead: [],
    priority: program?.spec.priority ?? load.priority,
    rule: program?.id,
    reason: "missing",
  };
  if (!device || !target || !visible(device) || !visible(target)) return row;
  if (!load.connected) row.reason = "disconnected";
  else if (!compatible(w, device.id, load.field)) row.reason = "incompatible";
  else if (order === false) row.reason = "paused";
  else if (load.field === "chilled" && (!offers(target, "food") || num(target, "decay") <= 0))
    row.reason = "idle";
  else row.requested = load.units;
  return row;
}

// Read the current physics sample without advancing the clock or the tie breaker.
// A port runs for the whole minute or draws nothing. Leftovers do not accumulate.
export function allocatePower(w: World, c: Circuit): PowerBill {
  validateCircuit(c);
  const sources = c.sources.map(({ id, capacity, connected, stockBinding }): Supply => {
    const e = one(w, id);
    if (!e) return { id, supplied: 0, status: "missing" };
    if (!connected) return { id, supplied: 0, status: "disconnected" };
    if (!visible(e)) return { id, supplied: 0, status: "hidden" };
    if (stockBinding !== undefined) {
      const p = e.port?.profile;
      const stock = p?.stock.find((s) => s.key === "light" && s.unit === "pulse");
      if (!p || p.wire !== "source" || e.port?.binding !== stockBinding || !stock)
        return { id, supplied: 0, status: "unavailable" };
      if (p.when !== "always" && (p.when === "night") !== isNight(w.minute))
        return { id, supplied: 0, status: "closed" };
      if (!stock.amount) return { id, supplied: 0, status: "empty" };
      return { id, supplied: 1, status: "measured", used: 0 };
    }
    const output = attr(e, "power");
    if (typeof output !== "number" || !Number.isFinite(output))
      return { id, supplied: 0, status: "unavailable" };
    return { id, supplied: Math.floor(cap(output, 0, 1) * capacity), status: "measured" };
  });
  const supply = sources.reduce((sum, s) => sum + s.supplied, 0);
  const charges = c.loads.map((l) => request(w, l));
  const served: string[] = [];
  let remaining = supply;
  for (let priority = 10; priority >= 0; priority--) {
    const peers = charges
      .filter((r) => r.requested && r.priority === priority)
      .sort((a, b) => (a.port < b.port ? -1 : 1));
    if (!peers.length) continue;
    const start = c.cursor % peers.length;
    for (let i = 0; i < peers.length; i++) {
      const row = peers[(start + i) % peers.length];
      if (remaining >= row.requested) {
        row.received = row.requested;
        row.reason = "running";
        served.push(row.port);
        remaining -= row.received;
      } else if (supply < row.requested) {
        row.reason = supply ? "insufficient" : "outage";
      } else {
        row.reason = "yielded";
        row.ahead = served.slice();
      }
    }
  }
  // Use non-storable production first. Only committed demand can draw reserves.
  let draw = Math.max(0, sources.filter((s) => s.used !== undefined).length - remaining);
  for (const s of sources)
    if (s.used !== undefined && draw > 0) {
      s.used = 1;
      draw--;
    }
  const nextCursor = served.length ? (c.cursor + 1) % 1000000000 : c.cursor;
  return { minute: w.minute, supply, sources, charges, remaining, nextCursor };
}

// Edits can rebuild overlays while paused. Reuse the actual outcome, never a
// program's requested value, and never bill again for repainting that state.
export function holdPower(w: World, c?: Circuit) {
  const running = new Set(c?.loads.filter((l) => one(w, l.target)?.fx[l.field] === true && l.device));
  return () => {
    // The first circuit may have been created in this very edit. New
    // outlets have no settled result even if a prior rule requested power.
    for (const l of w.circuit?.loads ?? []) {
      const target = one(w, l.target);
      if (target) target.fx[l.field] = running.has(l) && !!l.device;
    }
  };
}

export function detachPower(w: World, c: Circuit, id: string) {
  c.sources = c.sources.filter((s) => s.id !== id);
  c.loads = c.loads.filter((l) => l.target !== id);
  for (const l of c.loads)
    if (l.device === id) {
      delete l.device;
      l.connected = false;
      const target = one(w, l.target);
      if (target) target.fx[l.field] = false;
    }
  c.paths = c.paths.filter((path) => path.walker !== id);
  for (const path of c.paths) path.lights = path.lights.filter((light) => light !== id);
  if (one(w, id)?.port?.profile.wire && !c.sources.length && !c.loads.length && !c.paths.length)
    delete w.circuit;
}

// Called only by advance, after generation and before ecology and navigation.
export function settlePower(w: World, c: Circuit) {
  const bill = allocatePower(w, c);
  for (const s of bill.sources)
    if (s.used) {
      const slot = one(w, s.id)!.port!.profile.stock.find((r) => r.key === "light")!;
      slot.amount -= s.used;
    }
  c.cursor = bill.nextCursor;
  for (const [i, l] of c.loads.entries()) {
    const target = one(w, l.target);
    const row = bill.charges[i];
    if (target) target.fx[l.field] = row.received > 0;
    const rule = row.rule && w.programs?.find((p) => p.id === row.rule);
    if (rule)
      rule.result = row.received ? "已供电" : row.reason === "paused" ? "已暂停用电" : "申请未获供电";
  }
  if (isNight(w.minute)) {
    for (const path of c.paths) {
      const actor = one(w, path.walker);
      const lit = path.lights.some((id) => {
        const light = one(w, id);
        return light && visible(light) && attr(light, "lit") === true;
      });
      if (actor && !lit) actor.fx.speed = num(actor, "speed", 0.052) * path.darkSpeed;
    }
  }
  recordMeter(w, bill);
  return bill;
}
