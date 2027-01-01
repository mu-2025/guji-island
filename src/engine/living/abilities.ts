import type { Ability, AbilityEdit, PortState } from "../../contracts/ports";
import { key } from "../properties";
import { attr, isNight, one, trace, visible, type Entity, type World } from "../types";
import { validateCircuit } from "./electricity";
import { exact, validKey } from "./ports";
import { validateMission } from "./missions";
import { forgetExperiences, validateRecollections } from "./experience";
import {
  checkField,
  fieldProfile,
  maxPlots,
  plots,
  policyName,
  shadedBy,
  validateCrop,
  validatePlot,
} from "./cultivation";

const bounded = (n: number, max: number, min = 0) => Number.isSafeInteger(n) && n >= min && n <= max;
const same = (a: string[], b: string[]) => a.length === b.length && b.every((k) => a.includes(k));

export function validateAbility(p: Ability) {
  if (
    !exact(p, [
      "version",
      "group",
      "when",
      "provides",
      "stock",
      "renew",
      "descendants",
      "wire",
      "priority",
      "mission",
      "harvest",
    ]) ||
    p.version !== 1 ||
    !validKey(p.group) ||
    !["always", "day", "night"].includes(p.when) ||
    !Array.isArray(p.provides) ||
    p.provides.length > 16 ||
    !p.provides.every(validKey) ||
    new Set(p.provides).size !== p.provides.length ||
    !Array.isArray(p.stock) ||
    p.stock.length > 16 ||
    p.stock.some(
      (r) =>
        !exact(r, ["key", "unit", "capacity", "amount"]) ||
        !validKey(r.key) ||
        !validKey(r.unit) ||
        !bounded(r.capacity, 100000, 1) ||
        !bounded(r.amount, r.capacity),
    ) ||
    new Set(p.stock.map((r) => r.key)).size !== p.stock.length ||
    (p.descendants !== undefined && typeof p.descendants !== "boolean")
  )
    throw Error("请核对能力名、单位、容量与库存。数量应为不超过容量的整数。");
  if (
    p.harvest !== undefined &&
    (!exact(p.harvest, ["key", "unit", "capacity"]) ||
      p.harvest.key !== "fruit" ||
      p.harvest.unit !== "piece" ||
      p.harvest.capacity !== 99 ||
      p.stock.some((r) => r.key === "fruit") ||
      p.mission)
  )
    throw Error("采收需要绑定造物本身的果实。");
  if (p.mission !== undefined) validateMission(p, p.mission);
  if (
    p.renew !== undefined &&
    (!exact(p.renew, ["key", "every"]) ||
      !p.stock.some((r) => r.key === p.renew!.key) ||
      !bounded(p.renew.every, 1440, 1))
  )
    throw Error("补充间隔应为 1 至 1440 分钟，且要指定已有库存。");
  if (
    p.priority !== undefined &&
    (!bounded(p.priority, 10) || !(p.wire === "lit" || p.wire === "chilled"))
  )
    throw Error("用电优先级应为 0 至 10。");
  if (p.wire !== undefined) {
    if (p.wire === "source") {
      if (
        !p.provides.includes("supply") ||
        !p.stock.some((r) => r.key === "light" && r.unit === "pulse")
      )
        throw Error("供电需要光能库存，单位应为 pulse。");
    } else if (
      !(p.wire === "lit" || p.wire === "chilled") ||
      !p.provides.includes(p.wire === "lit" ? "light" : "cooling") ||
      p.when !== "always" ||
      p.descendants
    ) {
      throw Error("设备需要相符的照明或冷藏能力。用电时段请在法则里设置。");
    }
  }
}
function validateState(w: World, state: PortState) {
  if (
    !exact(state, [
      "binding",
      "profile",
      "portMinute",
      "portElapsed",
      "portJob",
      "trip",
      "recollections",
      "plot",
    ]) ||
    !key(state.binding) ||
    !/^b[1-9]\d*$/.test(state.binding) ||
    +state.binding.slice(1) > w.seq ||
    (state.portMinute !== undefined &&
      (typeof state.portMinute !== "string" ||
        !/^(0|[1-9]\d*)$/.test(state.portMinute) ||
        +state.portMinute > w.minute)) ||
    ((state.portElapsed !== undefined || state.portJob !== undefined) &&
      (!bounded(state.portElapsed!, 1439, 1) ||
        typeof state.portJob !== "string" ||
        state.portMinute === undefined ||
        state.portJob.split("/").length !== 3 ||
        !state.portJob.split("/").every(key)))
  )
    throw Error("能力绑定或行动进度无效。");
  validateAbility(state.profile);
}

export function validateAbilities(w: World) {
  if (plots(w).length > maxPlots) throw Error("种植地超过容量。");
  if (w.entities.filter((e) => e.port?.profile?.mission).length > 8)
    throw Error("最多同时配置 8 名居民的目标。");
  const seen = new Set<string>();
  for (const e of w.entities) {
    if (e.port === undefined) continue;
    validateState(w, e.port);
    validatePlot(w, e);
    validateRecollections(w, e);
    if (seen.has(e.port.binding)) throw Error("能力绑定重复。");
    seen.add(e.port.binding);
    const { wire } = e.port.profile;
    if (
      wire === "source"
        ? !w.circuit?.sources.some((s) => s.id === e.id && s.stockBinding === e.port!.binding)
        : wire &&
          !w.circuit?.loads.some((l) => l.device === e.id && l.target === e.id && l.field === wire)
    )
      throw Error("存档里的供电连接与能力不符。");
  }
  for (const s of w.circuit?.sources ?? []) {
    const port = one(w, s.id)?.port;
    if (
      s.stockBinding !== undefined &&
      (s.stockBinding !== port?.binding || port.profile.wire !== "source")
    )
      throw Error("未找到接线指向的库存。");
  }
}
function install(w: World, e: Entity, profile: Ability) {
  validateAbility(profile);
  if (
    profile.mission &&
    (e.role !== "walker" || w.entities.filter((q) => q.port?.profile.mission).length >= 8)
  )
    throw Error("请选择地面居民。每座岛最多同时设置 8 个居民目标。");
  if (e.port) throw Error("已有能力，请先移除后再安装。");
  if (!Number.isSafeInteger(w.seq + 1) || w.seq + 1 >= 1e12) throw Error("对象编号已用完。");
  const binding = "b" + (w.seq + 1);
  const { wire, priority } = profile;
  if (wire) {
    const c = w.circuit ?? { version: 1, sources: [], loads: [], paths: [], cursor: 0 };
    // Validate the new circuit before changing the world. Keep existing outlet
    // references so a paused control edit can still restore the actual bill.
    if (wire === "source") {
      const source = { id: e.id, capacity: 1, connected: true, stockBinding: binding };
      validateCircuit({ ...c, sources: [...c.sources, source] });
      c.sources.push(source);
    } else {
      const line = {
        target: e.id,
        field: wire,
        device: e.id,
        connected: true,
        units: 1,
        priority: priority ?? 5,
      };
      validateCircuit({ ...c, loads: [...c.loads, line] });
      c.loads.push(line);
      e.fx[wire] = false;
    }
    w.circuit = c;
  }
  e.port = { binding, profile: structuredClone(profile) };
  w.seq++;
}

export function applyAbility(w: World, e: Entity, op?: AbilityEdit) {
  if (!op) throw Error("请选择要安装的能力。");
  if (op.kind === "cultivate") {
    if (!same(Object.keys(op), ["kind", "recipe"])) throw Error("种植配方无效。");
    checkField(w, e);
    validateCrop(w, op.recipe);
    install(w, e, fieldProfile());
    e.data.seeds ??= 0;
    e.data.fruit ??= 0;
    e.port!.plot = { recipe: structuredClone(op.recipe), ticks: 0, log: [] };
    return;
  }
  if (op.kind === "install" && same(Object.keys(op), ["kind", "profile"])) {
    install(w, e, op.profile);
    return;
  }
  const state = e.port;
  if (!state || op.kind === "install" || state.binding !== op.binding)
    throw Error("连接已变化，请重新选择。");
  if (op.kind === "tend" && state.plot && same(Object.keys(op), ["kind", "binding", "recipe"])) {
    validateCrop(w, op.recipe);
    state.plot.recipe = structuredClone(op.recipe);
    state.plot.ticks = 0;
    delete state.plot.blocked;
    return;
  }
  if (
    op.kind === "harvest" &&
    state.plot &&
    same(Object.keys(op), ["kind", "binding", "policy"]) &&
    typeof op.policy === "string" &&
    Object.hasOwn(policyName, op.policy)
  ) {
    state.plot.recipe.policy = op.policy;
    return;
  }
  if (op.kind === "forget" && same(Object.keys(op), ["kind", "binding"]) && state.profile.mission) {
    forgetExperiences(w, { id: e.id, binding: state.binding }, true);
    return;
  }
  if (op.kind === "supply" && same(Object.keys(op), ["kind", "binding", "key", "amount"])) {
    const s = state.profile.stock.find((r) => r.key === op.key);
    if (!s || !bounded(op.amount, s.capacity)) throw Error("库存必须在 0 与当前容量之间。");
    s.amount = op.amount;
    return;
  }
  if (op.kind !== "detach" || !same(Object.keys(op), ["kind", "binding"])) throw Error("能力编辑无效。");
  const wire = state.profile.wire;
  const c = w.circuit;
  if (c && wire) {
    if (wire === "source") c.sources = c.sources.filter((s) => s.stockBinding !== state.binding);
    else {
      c.loads = c.loads.filter((l) => l.device !== e.id || l.field !== wire);
      delete e.fx[wire];
      if (w.evidence) delete w.evidence[e.id + "." + wire];
    }
    if (!c.sources.length && !c.loads.length && !c.paths.length) delete w.circuit;
  }
  delete e.port;
}

// Descendants opt into group discovery, never into an individual binding.
// No inherited balance and no automatic replacement of a wired device.
export function inheritAbility(w: World, parent: Entity, child: Entity) {
  const p = parent.port?.profile;
  if (!p?.descendants || (p.wire === "source" && (w.circuit?.sources.length ?? 0) >= 32)) return;
  install(w, child, { ...p, stock: p.stock.map((s) => ({ ...s, amount: 0 })) });
}

export function renewAbilities(w: World) {
  for (const e of w.entities) {
    const p = e.port?.profile,
      r = p?.renew;
    if (!p || !visible(e) || w.minute <= e.born) continue;
    const m = p.mission;
    if (
      m?.consumeEvery &&
      w.traits.life &&
      e.role === "walker" &&
      attr(e, "autonomy") === true &&
      (w.minute - e.born) % m.consumeEvery === 0
    ) {
      const s = p.stock.find((r) => r.key === m.demand.key)!;
      if (s.amount > 0) {
        s.amount--;
        trace(w, {
          title: e.name + " · 消耗 1 " + s.unit,
          actors: [e.id],
          source: "nature",
          parents: [],
          basis: "observed",
          why: "按设定间隔使用储备，" + s.key + " " + (s.amount + 1) + " → " + s.amount + "。",
          en: "Used one unit of reserves.",
        });
      }
    }
    if (
      !r ||
      (p.when !== "always" && (p.when === "night") !== isNight(w.minute)) ||
      (w.minute - e.born) % r.every
    )
      continue;
    const s = p.stock.find((s) => s.key === r.key)!;
    if (s.amount >= s.capacity) continue;
    if (
      p.wire === "source" &&
      p.when === "day" &&
      ((w.minute - e.born) / r.every) % 2 === 1 &&
      shadedBy(w, e)
    )
      continue;
    s.amount++;
    trace(w, {
      title: e.name + " · 补充 1 " + s.unit,
      actors: [e.id],
      source: "nature",
      parents: [],
      basis: "observed",
      why: "进入补充时刻，库存 " + (s.amount - 1) + " → " + s.amount + "。",
      en: "Stock increased by one.",
    });
  }
}
