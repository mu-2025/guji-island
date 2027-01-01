import { invalidatePower, powerWrite } from "./living/meter-events";
import { applyAbility } from "./living/abilities";
import { applyFitting } from "./living/fittings";
import { applyHoist } from "./living/hoist";
import { fieldKey } from "./living/cultivation";
import { bindOrder, interrupt, receipt } from "./outcomes";
import { cottage, lighter, paintIssue } from "./colors";
import { cancelHunt, startHunt } from "./living/hunt";
import { findSite } from "./living/blueprint";
import { groupSites, poseFor, travelMode } from "./living/groups";
import { conditionsOf, checkLimit, install, detach, replayOverlays } from "./living/programs";
import { detachPower, holdPower } from "./living/electricity";
import { checkChange, setMobility, clearPath, place, PositionLocked } from "./position";
import { movable } from "./types";
import { operation } from "./records";
import { make, customObjects, MAX_CUSTOM, spot } from "./library";
import {
  cap,
  type Change,
  type Data,
  type Law,
  type Library,
  one,
  type Species,
  trace,
  unique,
  size,
  type Work,
  type World,
} from "./types";
import { clean, key, coord, safeRole, climate, data } from "./properties";
export { clean, key, coord, climate, data } from "./properties";
function labels(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value
        .slice(0, 12)
        .map((v) => clean(v, 48))
        .filter(Boolean),
    ),
  ];
}
export function validateSpecies(s: Species, lib: Library): Species {
  if (!key(s.kind) || lib[s.kind])
    throw Error("这个造型未能安全保存。请选择要修改的对象，或给新物种起一个不同的名字。");
  if (s.family != null && (!key(s.family) || s.family === "guji")) throw Error("造型没有可用的原型。");
  if (!s.source || typeof s.source !== "string" || s.source.length > 65000)
    throw Error("缺少造型，或造型太复杂");
  if (!clean(s.title) || !clean(s.en)) throw Error("新物种需要名称");
  return {
    kind: s.kind,
    family: s.family,
    en: clean(s.en, 40),
    title: clean(s.title, 26),
    role: safeRole(s.role),
    height: cap(+s.height || 1, 0.1, 6),
    radius: cap(+s.radius || 0.46, 0.08, 3),
    tags: Array.isArray(s.tags) ? s.tags.slice(0, 24).map((a) => clean(a, 34)) : [],
    ...(s.aliases ? { aliases: labels(s.aliases) } : {}),
    defaults: data(s.defaults),
    source: s.source,
    desc: clean(s.desc, 720),
  };
}
export function inspectWork(work: Work, lib: Library) {
  if (
    ![work.ops, work.laws, work.species].every(Array.isArray) ||
    work.ops.length > 60 ||
    work.laws.length > 9 ||
    work.species.length > 6
  )
    throw Error("这次创作太大了，请分几次说。");
  const trial = { ...lib };
  for (const s of work.species) trial[s.kind] = validateSpecies(s, trial);
  for (const law of work.laws) {
    if (
      !key(law.id) ||
      !clean(law.title) ||
      !clean(law.en) ||
      typeof law.code !== "string" ||
      !law.code.trim() ||
      law.code.length > 18000
    )
      throw Error("法则不完整，需要重新描述。");
  }
  return trial;
}
function changeWorld(w: World, d: Data) {
  const p = climate(d);
  Object.assign(w.env, p);
  if (d.weather !== undefined)
    w.env.weatherUntil = w.minute + cap(Math.round(+d.duration || 380), 1, 100000);
  if (d.hour != null && Number.isFinite(+d.hour)) {
    const t = cap(Math.floor(+d.hour * 60), 0, 1439);
    const diff = (1440 + t - (w.minute % 1440)) % 1440;
    w.minute += diff;
    // Setting the clock skips time without simulating it; preserve all countdowns.
    w.env.weatherUntil += diff;
    for (const e of w.entities) e.until += diff;
  }
}
type Placement = { miniature: boolean; suggested: boolean; corrections: string[] };
export function applyOp(w: World, lib: Library, op: Change, placement?: Placement) {
  if (op.op === "hoist") {
    const entity = one(w, op.id);
    if (!entity) throw Error("请选择要升降的物件。");
    applyHoist(w, entity, op.hoist);
    return [entity.id];
  }
  if (op.op === "fit") {
    const e = one(w, op.id);
    if (!e) throw Error("找不到这个造物。");
    applyFitting(w, e, op.fit);
    return [e.id];
  }
  if (op.op === "ability") {
    const e = one(w, op.id);
    if (!e) throw Error("找不到这个造物。");
    applyAbility(w, e, op.ability);
    return [e.id];
  }
  if (["task", "relate", "amend", "cancel", "toggle", "persist"].includes(op.op)) {
    install(w, op);
    if (op.id && (op.op === "cancel" || (op.op === "toggle" && !op.on)))
      interrupt(w, op.id, "cancelled");
    return [];
  }
  const d = data(op.data);
  if ((op.x != null && !coord(op.x)) || (op.z != null && !coord(op.z)))
    throw Error("目标点超出沙盘范围。");
  if (op.op === "create") {
    const s = key(op.kind) && lib[op.kind!];
    if (!s || s.kind === "guji") throw Error("没有找到这个物种 " + clean(op.kind));
    const count = op.count ?? 1;
    if (!Number.isInteger(count) || count > 24 || count < 1)
      throw Error("一次可以创造 1 到 24 个同类。");
    const ids: string[] = [];
    const pos = op.x != null && op.z != null ? { x: op.x, z: op.z } : undefined;
    const footprint = s.radius * cap(Number(d.size ?? s.defaults.size ?? 1), 0.08, 5);
    const body = { ...s.defaults, ...d };
    const mode = travelMode(body);
    const sites =
      mode && !body.anchor && body.body !== "dynamic" && !body.still && (op.role ?? s.role) === "object"
        ? groupSites(
            w,
            lib,
            mode,
            count,
            footprint,
            pos,
            typeof body.groupId === "string" ? body.groupId : undefined,
          )
        : undefined;
    for (let i = 0; i < count; i++) {
      const id = op.id ? (i === 0 ? op.id : op.id + "_" + (i + 1)) : unique(w, "e");
      if (!key(id) || one(w, id)) throw Error("无法区分同名对象，已保留原来的世界。请换个名字再试。");
      let fit: number | undefined;
      const water =
        s.kind === "isle" || (w.mode === "island" && body.habitat === "water" && !body.anchor);
      let p = sites?.[i] ?? (pos && i === 0 ? pos : spot(w, lib, footprint, pos, water));
      // Only authored ground models use the new siting pass. Rule spawns,
      // manual placements, attachments and curated scenes keep their own coordinates.
      const ground =
        !sites &&
        !body.anchor &&
        body.altitude == null &&
        !body.y &&
        body.habitat !== "water" &&
        (op.role ?? s.role) !== "wing";
      const suggested = placement?.suggested && op.placement !== "fixed";
      if (
        ground &&
        (s.desc?.startsWith("Blueprint v1") || (placement && s.source && !s.kind.startsWith("island_")))
      ) {
        const preferred = p;
        let site = findSite(w, lib, p, footprint, !pos || i > 0 || !!suggested);
        // Scale only a requested miniature with no specific dimensions or anchor.
        if (!site && placement?.miniature && !pos && body.size == null && op.placement !== "fixed") {
          for (const ratio of [0.9, 0.8, 0.7, 0.6, 0.5]) {
            site = findSite(w, lib, p, footprint * ratio, true);
            if (site) {
              fit = ratio;
              placement.corrections.push("自动适配尺寸 · " + id + " → " + Math.round(ratio * 100) + "%");
              break;
            }
          }
        }
        if (!site) throw Error("这里放不下新造物，请换一块空地或缩小造型。");
        p = site;
        if (pos && i === 0 && p !== preferred)
          placement?.corrections.push(
            "自动避让 · " +
              id +
              " (" +
              preferred.x +
              ", " +
              preferred.z +
              ") → (" +
              p.x.toFixed(2) +
              ", " +
              p.z.toFixed(2) +
              ")",
          );
      }
      const item = make(w, s, p.x, p.z, {
        id,
        name: clean(op.name, 42) ? clean(op.name, 42) + (i ? " " + (i + 1) : "") : undefined,
        role: safeRole(op.role, s.role),
        data: {
          ...((op.role ?? s.role) === "walker" && s.defaults.autonomy == null ? { autonomy: true } : {}),
          ...(sites ? poseFor(p, id, String(body.groupId || ids[0] || id)) : {}),
          ...d,
          ...(fit == null ? {} : { size: fit }),
        },
      });
      if (op.movable === false || item.data.movable === false) setMobility(w, item, false);
      delete item.data.movable;
      ids.push(id);
    }
    return ids;
  }
  if (op.op === "signal") {
    const law = w.laws.find((l) => l.id === op.id && l.on);
    if (!law || !law.cues?.includes(op.name || "")) throw Error("口令对应的法则未启用。");
    law.signal = { time: w.minute, words: op.name! };
    return [];
  }
  if (op.op === "env") {
    changeWorld(w, d);
    return [];
  }
  if (op.op === "enable" || op.op === "forget") {
    const law = w.laws.find((l) => l.id === op.id);
    if (!law) {
      if (op.id && Object.hasOwn(w.traits, op.id) && op.op === "enable") {
        w.traits[op.id] = !!op.on;
        return [];
      }
      throw Error("这条法则已经改变，请重新选择。");
    }
    if (op.op === "forget" || !op.on) interrupt(w, law.id, "cancelled");
    if (op.op === "forget") w.laws = w.laws.filter((l) => l !== law);
    else {
      law.on = !!op.on;
      law.warning = undefined;
      law.active = [];
    }
    return [];
  }
  const e = one(w, op.id);
  if (!e) throw Error("这个实体已经不在当前世界里了。");
  checkChange(e, op, d);
  if (e.port?.plot && ((op.role && op.role !== "plant") || Object.keys(d).some((k) => fieldKey(e, k))))
    throw Error("要直接改动果实、种子、生长或生态角色，请先移除种植能力。");
  if (op.op === "remove") interrupt(w, e.id, "removed");
  else if (
    op.op === "place" ||
    op.op === "move" ||
    op.op === "touch" ||
    op.op === "hunt" ||
    op.op === "mobility" ||
    op.x != null ||
    op.z != null
  )
    interrupt(w, e.id, op.op === "mobility" && !op.movable ? "locked" : "cancelled");
  delete d.movable;
  if (op.op === "place" || op.op === "move" || op.op === "mobility" || op.x != null || op.z != null)
    cancelHunt(w, e);
  switch (op.op) {
    case "hunt":
      return [e.id, startHunt(w, e, op.target)];
    case "mobility":
      setMobility(w, e, op.movable!);
      break;
    case "place":
      place(w, e, op);
      break;
    case "revise": {
      const revision = key(op.kind) ? lib[op.kind!] : undefined;
      if (e.id === "guji" || !revision?.source || revision.family !== e.kind)
        throw Error("不能把这个造型应用到所选对象。");
      e.visual = revision.kind;
      e.data = { ...revision.defaults, ...e.data };
      break;
    }
    case "touch":
      e.touched = w.minute;
      e.until = w.minute + 14;
      e.action = "jump";
      e.dest = undefined;
      e.focus = undefined;
      break;
    case "move":
      if (op.x == null || op.z == null) throw Error("缺少目的地");
      e.route = undefined;
      e.dest = { x: op.x, z: op.z };
      e.action = "moving";
      e.focus = undefined;
      e.until = w.minute + 1400;
      break;
    case "change":
      if (op.name) e.name = clean(op.name, 42) || e.name;
      if (op.role && e.id !== "guji") {
        e.role = safeRole(op.role);
        e.data = {
          energy: 85,
          hunger: 40,
          growth: 1,
          fruit: 0,
          nectar: 0.4,
          ...e.data,
        };
      }
      if (op.x != null || op.z != null) {
        e.x = op.x ?? e.x;
        e.z = op.z ?? e.z;
        clearPath(e, w.minute);
      }
      if (d.yaw !== undefined) {
        e.facing = 0;
        e.oriented = false;
      }
      if (d.autonomy != null) {
        delete e.mind;
        clearPath(e, w.minute);
        e.until = w.minute;
      }
      if (w.circuit) invalidatePower(w, e.id, d);
      Object.assign(e.data, d);
      if (Object.keys(e.data).length > 80) throw Error("实体属性太多");
      break;
    case "remove":
      if (e.id === "guji") throw Error("咕叽是这个世界的居民，不能移除。");
      for (const other of w.entities)
        if (other === e || other.hunt?.target === e.id) cancelHunt(w, other);
      detach(w, e.id);
      if (w.circuit) detachPower(w, w.circuit, e.id);
      w.entities = w.entities.filter((q) => q !== e);
      for (const q of w.entities)
        if (q.focus === e.id) {
          q.focus = undefined;
          q.dest = undefined;
          q.until = w.minute;
        }
      break;
    default:
      throw Error("未能读懂这个改动。");
  }
  return [e.id];
}
// Move rooted objects with the land underneath them, unless the same request
// gives an object its own destination. Positions in explicit edits are absolute.
function carryOccupants(w: World, ops: Change[]) {
  const moved: string[] = [];
  const explicit = new Set(
    ops
      .filter((op) => op.op === "move" || op.op === "remove" || op.x != null || op.z != null)
      .map((op) => op.id),
  );
  const terrain = w.entities.filter((e) => e.kind === "isle");
  const before = w.entities.map((e) => ({ x: e.x, z: e.z, e }));
  for (const op of ops) {
    if (op.op !== "change" && op.op !== "place") continue;
    const land = terrain.find((e) => e.id === op.id);
    if (!land || (op.x == null && op.z == null && op.data?.size == null)) continue;
    if (!movable(land) && (op.x != null || op.z != null)) throw new PositionLocked(land);
    const r = size(land),
      next = cap(Number(op.data?.size ?? r), 0.08, 5);
    const nx = op.x ?? land.x,
      nz = op.z ?? land.z;
    const inside = (x: number, z: number) => Math.hypot(x - land.x, z - land.z) <= 1.78 * r;
    const shift = (q: { x: number; z: number }) => {
      const x = nx + ((q.x - land.x) * next) / r,
        z = nz + ((q.z - land.z) * next) / r;
      if (!coord(x) || !coord(z)) throw Error("移动后的居民会超出世界边界，请把目标调近一点。");
      q.x = x;
      q.z = z;
    };
    for (const { e, x, z } of before) {
      if (
        !movable(e) ||
        e.kind === "isle" ||
        moved.includes(e.id) ||
        explicit.has(e.id) ||
        !inside(x, z)
      )
        continue;
      shift(e);
      moved.push(e.id);
      if (e.dest && inside(e.dest.x, e.dest.z)) shift(e.dest);
      e.route = undefined;
      e.finish = undefined;
    }
  }
  return moved;
}
export function previewPlace(w: World, lib: Library, op: Change) {
  // Drag previews may interrupt movement in the copy only.
  const view = {
    ...w,
    entities: structuredClone(w.entities),
    orders: undefined,
    archive: [],
    history: [],
  };
  carryOccupants(view, [op]);
  applyOp(view, lib, op);
  return view;
}
export function edit(w: World, lib: Library, work: Work, request: string) {
  if ((work.origin !== "control" || work.proposal) && work.ops.some((o) => o.op === "hoist"))
    throw Error("请在造物详情确认升降台的连接和用量。");
  if (
    (work.origin !== "control" || work.proposal) &&
    work.ops.some(
      (op) =>
        op.op === "amend" ||
        op.control?.until !== undefined ||
        op.control?.unless !== undefined ||
        op.control?.nightOnly !== undefined,
    )
  )
    throw Error("请在法则预览中确认期限、例外或修改。");
  if ((work.origin !== "control" || work.proposal) && work.ops.some((o) => o.op === "fit"))
    throw Error("请在造物详情预览和确认装配。");
  if ((work.origin !== "control" || work.proposal) && work.ops.some((o) => o.op === "ability"))
    throw Error("请在造物详情里确认能力与库存。");
  if (work.origin !== "control" && work.ops.some((o) => o.op === "mobility" || o.op === "place"))
    throw Error("请在造物详情里调整位置锁。");
  if (work.proposal && work.ops.some((o) => o.op === "hunt")) throw Error("捕食需要玩家单独下令。");
  const binding =
    work.proposal && bindOrder(w, lib, request, work.proposal.selected ?? work.replyOnly?.selected);
  if (binding && (work.ops.length || work.laws.length)) {
    if ("status" in binding) throw Error(binding.cn);
    if (work.ops.some((p) => p.op === "move" && p.id !== binding.actor))
      throw Error("移动指令与行动者不符，请重新指定。");
  }
  if (work.paint) {
    const op = work.ops[0];
    if (work.ops.length !== 1 || op.op !== "change" || typeof op.data?.color !== "string")
      throw Error("请指定一个物件和一种颜色。");
    const target = one(w, op.id);
    if (
      work.paint === "brighter" &&
      (!target ||
        !cottage(target) ||
        lighter(target.data.color) !== op.data.color ||
        Object.keys(op.data).length !== 1 ||
        work.proposal)
    )
      throw Error("无法确认要调亮的屋顶。");
    const problem = paintIssue(target, op.data.color);
    if (problem) throw Error(problem);
  }
  const restoreSupply = holdPower(w, w.circuit);
  const moved = carryOccupants(w, work.ops);
  const placement: Placement | undefined =
    work.origin === "typed" || work.origin === "voice"
      ? {
          miniature:
            /\b(miniature|tiny|small|mini|little)\b/i.test(request) &&
            !/(\d|percent|scale|meters?|metres?|units?|exactly)/i.test(request),
          suggested:
            !/(?:\b(?:at|exactly|coordinates?|beside|near|next to|behind|between|under|above|on top of|in front of|left of|right of|centre|center|row|line|circle|around)\b|\b[xz]\s*=|\(\s*[-\d.]+\s*,)/i.test(
              request,
            ),
          corrections: [],
        }
      : undefined;
  const ids = [...new Set([...work.ops.flatMap((op) => applyOp(w, lib, op, placement)), ...moved])];
  if (customObjects(w).length > MAX_CUSTOM)
    throw Error(
      "内置和自创造物合计最多 " +
        MAX_CUSTOM +
        " 件，请在「万物」里移除旧的内置或自创造物。隐藏仍占名额。",
    );
  for (const item of work.laws) {
    if (Object.hasOwn(w.traits, item.id)) throw Error("基础生态法则请用开关调整。");
    const prev = w.laws.findIndex((l) => l.id === item.id);
    const fresh: Law = {
      title: clean(item.title, 58),
      en: clean(item.en, 510),
      id: item.id,
      code: item.code,
      cues: Array.isArray(item.cues)
        ? item.cues.filter((s) => typeof s === "string" && s.trim() && s.length < 110).slice(0, 12)
        : [],
      request: clean(request, 640),
      created: w.minute,
      count: 0,
      on: work.keepPaused !== item.id,
      active: [],
      affected: [],
      memory: {},
    };
    if (prev < 0) w.laws.push(fresh);
    else {
      interrupt(w, item.id, "cancelled");
      w.laws[prev] = fresh;
    }
  }
  checkLimit(w);
  if (w.programs?.some((p) => one(w, p.id) || w.laws.some((l) => l.id === p.id)))
    throw Error("请给对象和规则使用不同的编号。");
  if (
    work.laws.length ||
    work.ops.some((o) => ["forget", "enable", "toggle", "cancel", "remove", "amend"].includes(o.op))
  ) {
    w.envFx = {};
    w.entities.forEach((e) => (e.fx = {}));
    // Preserve unrelated overlays when disabling one rule with the clock stopped.
    for (const law of w.laws)
      if (law.on)
        for (const layer of law.layers || []) {
          if (layer.id) {
            const e = one(w, layer.id);
            if (e) for (const [k, v] of Object.entries(layer.values)) if (!fieldKey(e, k)) e.fx[k] = v;
          } else Object.assign(w.envFx, layer.values);
        }
  }
  replayOverlays(w);
  restoreSupply();
  const report = receipt(w, work, request, binding);
  const { en, cn } = report ?? work;
  let turn;
  if (work.ops.length || work.laws.length || report?.status === "failed") {
    const directPower =
      work.ops.length === 1 &&
      work.ops[0].op === "change" &&
      work.ops[0].data?.power !== undefined &&
      w.circuit?.sources.some((s) => s.id === work.ops[0].id);
    const single = work.ops.length === 1 && !work.laws.length ? work.ops[0] : undefined;
    const load = single?.op === "hoist" ? one(w, single.id) : undefined;
    const lift = load?.hoist;
    const liftWind =
      single?.op === "env" && single.data?.wind != null && w.entities.some((e) => e.hoist);
    const note = trace(w, {
      ...(directPower || lift || liftWind ? { parents: [], basis: "observed" as const } : {}),
      status: report?.status,
      title: clean(cn, 120) || "世界发生了变化",
      en: clean(en, 350),
      actors: ids.slice(0, 28),
      why: clean(request, 790),
      source: "player",
      operation: operation(work),
      facts: placement?.corrections.length ? placement.corrections : undefined,
      rule: work.laws[0]?.id,
    });
    turn = note.no;
    if (load && lift) {
      lift.command = note.no;
      const c = lift.control;
      note.why = "传动比 " + c.gear + " · " + load.data.mass + " kg · 摩擦系数 " + load.data.friction;
      note.facts = [
        "动力端 " + c.source.id + " · " + c.source.binding,
        "传动比 " + c.gear + " · 行程 " + c.limit + " m",
        c.engaged ? { raise: "上升", lower: "下降", hold: "制动" }[c.direction] : "断轴",
      ];
    }
    if (liftWind) {
      note.facts = ["风力 " + w.env.wind];
      if (work.origin === "control") note.why = "设定风力 " + w.env.wind;
    }
    for (const op of work.ops)
      if (op.op === "hunt") {
        const hunt = one(w, op.id)?.hunt;
        // Repeated commands share one reservation and its terminal outcome.
        if (hunt) {
          hunt.turn ??= note.no;
          turn = hunt.turn;
        }
      }
    if (note.operation) {
      const op = work.ops[0];
      if (op?.op === "place" && op.x != null && op.z != null)
        note.facts = ["坐标 " + op.x.toFixed(2) + ", " + op.z.toFixed(2)];
      if (note.operation === "paint" && op?.data)
        note.facts = ["颜色 " + String(op.data.color ?? op.data.tint)];
      (w.operations ??= []).push(note);
      if (w.operations.length > 90) w.operations.shift();
    }
    if (work.ops.some((o) => o.op === "env")) w.envCause = note.no;
    if (
      work.ops.some((o) => o.op === "env" && o.data?.wind != null) &&
      (w.circuit || w.entities.some((e) => e.hoist))
    )
      (w.evidence ??= {})["sky.wind"] = note.no;
    if (w.circuit)
      for (const op of work.ops) {
        if ((op.op === "change" || op.op === "create") && op.id && op.data?.power !== undefined)
          powerWrite(w, op.id, note.no);
      }
    if (w.programs?.length)
      for (const op of work.ops) {
        const id =
          op.op === "env" ? "sky" : op.op === "change" || op.op === "create" ? op.id : undefined;
        if (!id) continue;
        for (const k of Object.keys(op.data ?? {})) {
          const path = id + "." + k;
          if (w.programs.some((p) => conditionsOf(p.spec).some((c) => c.read === path)))
            (w.evidence ??= {})[path] = note.no;
        }
      }
  }
  if (work.origin === "control") return ids;
  w.archive.push({
    turn,
    status: report?.status,
    replyOnly: work.replyOnly,
    coach: work.coach,
    origin: work.origin ?? "control",
    time: w.minute,
    request: clean(request, 12000),
    answer: clean(en, 500),
    cn: clean(cn, 400),
    via: work.via,
    seconds: work.seconds,
  });
  w.archive = w.archive.slice(-30);
  return ids;
}
