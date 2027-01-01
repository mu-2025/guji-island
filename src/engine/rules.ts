import { invalidatePower } from "./living/meter-events";
import { renewAbilities } from "./living/abilities";
import { fieldKey, morning } from "./living/cultivation";
import { tickFittings } from "./living/fittings";
import { driveLifts } from "./living/transmission";
import { updateAnswer, observeRule, resolveOrders, type Observations } from "./outcomes";
import { huntStep } from "./living/hunt";
import { semanticView } from "./living/semantics";
import { physics } from "./living/physics";
import type { PowerBill } from "../contracts/electricity";
import { settlePower } from "./living/electricity";
import { schedule, settle } from "./living/programs";
import { applyOp, clean, climate, coord, data, edit, key } from "./changes";
import { positionFields } from "./position";
import { movable } from "./types";
import { ecology, stride } from "./ecology";
import { native, customObjects, MAX_CUSTOM } from "./library";
import {
  attr,
  cap,
  dayNo,
  type Effect,
  type Entity,
  hash,
  isNight,
  type Law,
  type Library,
  MAX_OBJECTS,
  one,
  type Report,
  type Work,
  sky,
  trace,
  type World,
} from "./types";
export function describe(e: Entity) {
  return {
    id: e.id,
    kind: e.kind,
    role: e.role,
    offers: [...semanticView(e).offered],
    ...(movable(e) ? {} : { movable: false }),
    name: e.name,
    // Law decisions and movement must see exactly the same position.
    x: e.x,
    z: e.z,
    born: e.born,
    touched: e.touched,
    focus: e.hunt?.target ?? e.focus,
    action: e.action,
    d: { ...e.data, ...e.fx },
    base: e.data,
  };
}
export function state(w: World) {
  const now = w.minute;
  return {
    now,
    day: dayNo(now),
    hour: Math.floor(now / 60) % 24,
    minute: now % 60,
    night: isNight(now),
    ...sky(w),
    all: w.entities.map(describe),
  };
}
export function jobs(w: World) {
  const frame = state(w);
  return w.laws
    .filter((l) => l.on)
    .map((l) => ({
      id: l.id,
      code: l.code,
      state: {
        ...frame,
        mem: l.memory,
        words: l.signal?.time === w.minute ? l.signal.words : "",
        called: l.signal?.time === w.minute,
        rand: hash(l.id + ":" + w.seed + ":" + w.minute),
      },
    }));
}
function safeEffects(items: Effect[], w: World, lib: Library): Effect[] {
  const out: Effect[] = [];
  for (const item of items) {
    if (!["spawn", "remove", "set", "go", "env", "show", "say"].includes(item.op))
      throw Error("未知效果");
    const p: Effect = {
      id: clean(item.id),
      op: item.op,
      en: clean(item.en, 160),
      reason: clean(item.reason, 210),
      because: Array.isArray(item.because) ? item.because.slice(0, 6).filter(key) : [],
    };
    if (["show", "set", "go", "remove"].includes(item.op) && !one(w, p.id)) continue;
    const subject = one(w, p.id);
    if (p.op === "go" && subject && (!movable(subject) || subject.hunt)) continue;
    if (item.op === "remove" && p.id === "guji") throw Error("无法移除咕叽");
    if (item.op === "go" || item.op === "spawn") {
      if (!coord(item.x) || !coord(item.z)) throw Error("无法到达这个位置。");
      p.x = item.x;
      p.z = item.z;
      if (item.op === "spawn") {
        if (!key(item.kind) || !lib[item.kind!] || item.kind === "guji")
          throw Error("法则引用的物种不存在。");
        p.kind = item.kind;
      }
    }
    p.data = p.op === "env" ? climate(data(item.data)) : data(item.data);
    if (p.op === "show" || p.op === "set") {
      if (subject && Object.keys(p.data).some((k) => fieldKey(subject, k)))
        throw Error("种植地的果实、种子和生长由种植配方结算。");
      delete p.data.movable;
      if (subject && !movable(subject)) {
        for (const k of positionFields) delete p.data[k];
        if (!Object.keys(p.data).length) continue;
      }
    }
    out.push(p);
  }
  return out;
}
export function lawError(e: unknown) {
  const raw = String(e).replace(/^(?:(?:Error|SyntaxError|ReferenceError|TypeError):\s*)+/, "");
  if (/redefinition|already been declared|duplicate parameter/i.test(raw))
    return "法则里有重复命名，未应用这次修改。原世界已保留。";
  if (/interrupted|timeout|out of memory/i.test(raw)) return "计算超出安全上限，已停止这条法则。";
  return "未能运行，原世界已保留。" + raw.slice(0, 140);
}
export function applyReports(
  w: World,
  lib: Library,
  reports: Report[],
  strict = false,
  failed?: (l: Law) => void,
  observations?: Observations,
) {
  const assist = new Set<string>();
  // Overlays last one tick. Unchanged rules must reaffirm them, so removing a law releases its effects.
  for (const e of w.entities) e.fx = {};
  w.envFx = {};
  for (const r of reports) {
    const law = w.laws.find((x) => x.id === r.id);
    if (!law || !law.on) continue;
    try {
      if (r.error) throw Error(r.error);
      const effects = safeEffects(r.effects, w, lib);
      const observe = observations && observeRule(w, lib, law.id, observations);
      const steps = new Set<string>();
      const layers: NonNullable<Law["layers"]> = [];
      const active = new Set<string>();
      const causes = new Set<string>(),
        affected = new Set<string>();
      const facts: string[] = [];
      let fresh = false,
        utterance = "";
      for (const p of effects) {
        const e = one(w, p.id);
        const d = p.data!;
        if (e && facts.length < 7) {
          const names: Record<string, string> = {
            hunger: "饥饿",
            energy: "精力",
            fruit: "果实",
            size: "大小",
            color: "颜色",
            y: "离地高度",
            glow: "发光",
            visible: "可见",
            spin: "旋转",
            tint: "染色",
            joy: "心情",
            speed: "速度",
            anchor: "跟随对象",
            dy: "垂直偏移",
            dx: "横向偏移",
            dz: "纵向偏移",
          };
          const show = (v: unknown) =>
            typeof v === "number"
              ? String(Math.round(v * 100) / 100)
              : v === true
                ? "是"
                : v === false
                  ? "否"
                  : v == null
                    ? "默认"
                    : one(w, String(v))?.name || String(v).slice(0, 44);
          for (const [key, value] of Object.entries(d)) {
            if (facts.length >= 7) break;
            if (attr(e, key) === value) continue;
            facts.push(
              e.name + " · " + (names[key] || key) + "  " + show(attr(e, key)) + " → " + show(value),
            );
          }
        }
        const signature = [
          p.op,
          p.id,
          p.kind || "",
          (p.reason || "").replace(/[0-9.]+/g, "#"),
          ...Object.keys(d).sort(),
        ].join("|");
        if (p.op === "spawn") {
          if (
            w.entities.length >= MAX_OBJECTS ||
            (!native[p.kind!] && customObjects(w).length >= MAX_CUSTOM)
          )
            continue;
          const ids = applyOp(w, lib, {
            op: "create",
            x: p.x,
            z: p.z,
            kind: p.kind,
            data: d,
          });
          affected.add(ids[0]);
          fresh = true;
        } else if (p.op === "env") {
          Object.assign(w.envFx, d);
          layers.push({ values: d });
        } else if (p.op === "say") {
          utterance = p.en || "";
        } else if (e) {
          if (p.op === "remove") {
            applyOp(w, lib, { op: "remove", id: e.id });
            fresh = true;
          } else if (p.op === "go") {
            const { x, z } = e;
            stride(e, { x: p.x!, z: p.z! }, +d.speed);
            if (x !== e.x || z !== e.z) steps.add(e.id);
            if (!e.fx.action) {
              e.fx.action = "遵循法则";
              layers.push({ id: e.id, values: { action: "遵循法则" } });
            }
            assist.add(e.id);
          } else {
            if (
              Object.keys(e.data).length +
                Object.keys(d).filter((k) => !Object.hasOwn(e.data, k)).length >
              80
            )
              throw Error("状态过多");
            if (p.op !== "show" && w.circuit) invalidatePower(w, e.id, d);
            Object.assign(p.op === "show" ? e.fx : e.data, d);
            if (e.hoist && (d.y !== undefined || d.altitude !== undefined)) assist.add(e.id);
            if (p.op === "show") layers.push({ id: e.id, values: d });
            if (d.still || d.sleeping) assist.add(e.id);
          }
          affected.add(e.id);
        } else continue;
        active.add(signature);
        if (!law.active.includes(signature)) fresh = true;

        for (const id of p.because || []) if (one(w, id)) causes.add(id);
      }
      observe?.(steps);
      law.layers = layers;
      law.memory = r.memory;
      if (fresh) {
        law.count++;
        const who = [...affected];
        law.affected = [...new Set([...who, ...law.affected])].slice(0, 18);
        if (law.last === undefined || w.minute - law.last >= 5 || law.active.length === 0) {
          const names = who
            .slice(0, 3)
            .map((id) => one(w, id)?.name || id)
            .join("、");
          const why = "法则触发 · " + law.id;
          trace(w, {
            title:
              (utterance ? "角色台词" : steps.size ? "法则移动" : "法则触发") +
              (names ? " · " + names : ""),
            facts,
            why,
            en: utterance
              ? "Dialogue: “" + utterance + "”"
              : steps.size
                ? "A rule moved an object."
                : "A rule fired.",
            source: "law",
            rule: law.id,
            actors: who,
            parents: [...[...causes, ...who].map((id) => one(w, id)?.cause), w.envCause].filter(
              (a): a is number => a != null,
            ),
          });
        }
        law.last = w.minute;
      }
      law.active = [...active];
    } catch (err) {
      if (strict) throw Error("「" + law.title + "」" + lawError(err));
      law.on = false;
      law.layers = [];
      law.warning = lawError(err);
      failed?.(law);
      law.active = [];
      trace(w, {
        title: "已暂停「" + law.title + "」",
        why: "这次计算无法完成，其他法则仍正常。" + law.warning,
        en: "I paused this rule to keep our world safe.",
        source: "system",
        actors: [],
        rule: law.id,
      });
    }
  }
  return assist;
}
export function attach(w: World, lib: Library) {
  for (const e of w.entities) {
    if (!movable(e)) continue;
    const id = attr(e, "anchor");
    if (typeof id !== "string" || !id || id === e.id) continue;
    const parent = one(w, id);
    if (!parent || attr(parent, "anchor")) {
      e.fx.visible = false;
      continue;
    }
    const offset = (k: string) => cap(Number(attr(e, k)) || 0, -8, 8);
    e.x = cap(parent.x + offset("dx"), -18, 18);
    e.z = cap(parent.z + offset("dz"), -18, 18);
    e.fx.y = cap(
      (+attr(parent, "y") || 0) +
        lib[parent.visual ?? parent.kind].height * (+attr(parent, "size") || 1) +
        offset("dy"),
      -1,
      12,
    );
    e.facing = parent.facing;
    if (attr(parent, "visible") === false) e.fx.visible = false;
  }
}
// Both an approved edit and its preview start from a private copy. Resolve
// attachments before the next rule sample, without advancing the world.
export function editSnapshot(w: World, lib: Library, work: Work, request: string) {
  const affected = edit(w, lib, work, request);
  attach(w, lib);
  return affected;
}
export function advance(
  w: World,
  lib: Library,
  reports: Report[],
  failed?: (l: Law) => void,
  habitat?: import("./living/perception").Habitat,
  residents?: import("../contracts/resident").ResidentOptions,
  bills?: PowerBill[],
) {
  const before = w.serial;
  const pending = schedule(w);
  const observations: Observations | undefined = w.orders?.length ? new Map() : undefined;
  const assisted = applyReports(w, lib, reports, false, failed, observations);
  settle(w, pending);
  const vertical = w.contacts?.filter((t) => t.ny);
  physics(w, lib, assisted, habitat);
  renewAbilities(w);
  if (w.circuit) {
    const bill = settlePower(w, w.circuit);
    bills?.push(bill);
  }
  tickFittings(w);
  driveLifts(w, lib, assisted, vertical);
  const hunters: Entity[] = [];
  for (const h of w.entities) {
    if (!h.hunt) continue;
    hunters.push(h);
    assisted.add(h.id);
    if (h.hunt.bite) assisted.add(h.hunt.target);
  }
  ecology(w, lib, assisted, habitat, residents, observations);
  for (const e of [...w.entities]) {
    if (
      e.role === "object" &&
      e.data.consumable === true &&
      e.data.servings === 0 &&
      e.data.visible === false
    )
      applyOp(w, lib, { op: "remove", id: e.id });
  }
  attach(w, lib);
  let outcome;
  for (const h of hunters) {
    const a = h.hunt;
    if (!a) continue;
    const fish = one(w, a.target);
    const result = fish ? huntStep(w, h, fish, a) : "lost";
    if (result !== "caught" && result !== "lost") continue;
    delete h.hunt;
    const caught = result === "caught" && fish;
    if (caught) applyOp(w, lib, { op: "remove", id: caught.id });
    outcome = trace(w, {
      source: "nature",
      status: caught ? "completed" : "failed",
      actors: [h.id, a.target],
      parents: [h.cause, fish?.cause].filter((v): v is number => v != null),
      title: caught ? h.name + " 吃掉了 " + caught.name : h.name + " 停止了追逐",
      en: caught ? h.name + " ate " + caught.name + "." : h.name + " couldn't catch the fish.",
      why: caught ? "追到小鱼并合上嘴，岛上少了一条鱼。" : "目标不可达或状态已改变，没有吃掉小鱼。",
    });
    updateAnswer(w, a.turn, outcome);
  }
  if (observations) outcome = resolveOrders(w, lib, observations) ?? outcome;
  if (!outcome && w.serial !== before)
    outcome = w.history.findLast((t) => t.no > before && t.status === "failed");
  w.minute++;
  morning(w);
  return outcome;
}
