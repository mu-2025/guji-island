import { useState } from "react";
import { ArrowRight, Clock3, Footprints, StepForward } from "lucide-react";
import type { Ability, Instance } from "../contracts/ports";
import type { Game } from "../engine/game";
import { attr, num, one, stamp, visible, type Entity } from "../engine/types";
import { validateAbility } from "../engine/living/abilities";
import { consider } from "../engine/living/brain";
import { prepareStep } from "../engine/living/decisions";
import { resourceName } from "../engine/living/equipment";
import { facility, forage, collect, type Facility } from "../engine/living/missions";
import { explainPort, intentName } from "../engine/living/mission-labels";
import { island, terrain } from "../engine/living/perception";
import { identity } from "../engine/living/ports";
import { Button } from "./primitives/functional";
import { RecentExperience } from "./RecentExperience";

const targets = { forage: "吃到果实", battery: "充电", moonlight: "吸收月光", custom: "收集自定资源" };
const equipment = { rack: "提供水桶", well: "提供井水", tree: "浇水后结果", snack: "提供现成果实" };

export function FacilitySetup({ install }: { install: (p: Ability) => void }) {
  const [type, pick] = useState<Facility>("rack");
  const [count, setCount] = useState("3");
  const [every, setEvery] = useState("0");
  const stock = type === "snack" || type === "well";
  const profile = facility(type, stock ? +count : 1, stock ? +every : 0);
  const valid =
    !stock ||
    (count !== "" &&
      every !== "" &&
      Number.isInteger(+count) &&
      +count >= 0 &&
      +count <= 100 &&
      Number.isInteger(+every) &&
      +every >= 0 &&
      +every <= 1440);
  return (
    <>
      <label>
        用途
        <select value={type} aria-label="果园设施" onChange={(ev) => pick(ev.target.value as Facility)}>
          {Object.entries(equipment).map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <p>
        {
          {
            rack: "可取走 1 只水桶，取走后由居民携带。",
            well: "有桶的居民可以来取水，每次消耗 1 份井水。",
            tree: "浇 1 桶水，连续照料 3 分钟后多结 1 颗真正的果实。",
            snack: "提供无需浇水就能取用的果实。库存可以从零开始。",
          }[type]
        }
      </p>
      {stock && (
        <>
          <label>
            初始库存
            <input
              aria-label="初始库存"
              type="number"
              className="field"
              min="0"
              max="100"
              value={count}
              onChange={(ev) => setCount(ev.target.value)}
            />
          </label>
          <details>
            <summary>每隔几分钟补 1 份</summary>
            <label>
              间隔
              <input
                type="number"
                className="field"
                min="0"
                max="1440"
                value={every}
                onChange={(ev) => setEvery(ev.target.value)}
              />
            </label>
            <p>填 0 只手动补货，最多 1440 分钟。</p>
          </details>
        </>
      )}
      {!valid && <p role="alert">库存填 0 至 100 的整数，间隔填 0 至 1440 的整数。</p>}
      <Button wide disabled={!valid} onClick={() => install(profile)}>
        确认添加
      </Button>
    </>
  );
}

export function GoalSetup({ g, e, install }: { g: Game; e: Entity; install: (p: Ability) => void }) {
  const [target, set] = useState<keyof typeof targets>("forage");
  const [name, rename] = useState("crystal"),
    [unit, measure] = useState("piece");
  const [count, setCount] = useState("1"),
    [duration, setDuration] = useState("2"),
    [every, setEvery] = useState("0");
  const [bind, choose] = useState(""),
    [strict, fixed] = useState(false);
  const resource = target === "custom" ? name : target;
  const denomination = target === "custom" ? unit : "piece";
  const stations = g.w.entities.filter(
    (q) =>
      q !== e &&
      visible(q) &&
      q.port?.profile.group === "stations" &&
      q.port.profile.stock.some((s) => s.key === resource && s.unit === denomination),
  );
  const selected = stations.find((q) => q.port?.binding === bind);
  const ref: Instance | undefined = selected && identity(selected);
  const direct = target !== "forage";
  const p = direct
    ? collect(
        resource,
        denomination,
        +count,
        1.2,
        +duration,
        strict ? ref : undefined,
        !strict ? ref : undefined,
        +every || undefined,
      )
    : forage();
  let problem = "";
  try {
    validateAbility(p);
    if (g.w.entities.filter((r) => r.port?.profile.mission).length >= 8)
      problem = "岛上最多同时设置 8 个居民目标。";
    if (direct && (!every || +count > 8)) problem = "一次最多筹备 8 份。请核对目标与消耗时间。";
    if (direct && bind && !ref) problem = "已选择的供给者不在，请重新选择。";
  } catch (error) {
    problem = error instanceof Error ? error.message : "请核对设置。";
  }
  return (
    <>
      <label>
        目标
        <select
          aria-label="居民目标"
          value={target}
          onChange={(ev) => {
            set(ev.target.value as keyof typeof targets);
            choose("");
          }}
        >
          {Object.entries(targets).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {direct ? (
        <>
          {target === "custom" && (
            <>
              <label>
                资源名
                <input
                  className="field"
                  value={name}
                  maxLength={32}
                  onChange={(ev) => {
                    rename(ev.target.value);
                    choose("");
                  }}
                />
              </label>
              <label>
                单位
                <input
                  className="field"
                  value={unit}
                  maxLength={32}
                  onChange={(ev) => {
                    measure(ev.target.value);
                    choose("");
                  }}
                />
              </label>
            </>
          )}
          <p>
            储备不足就去找{resourceName(resource)}，每次取 1 份。
            {stations.length
              ? "可以让它自己选，也可以指定供给者。"
              : "还没有匹配的补给点。选另一件造物，添加对应的供应能力。"}
          </p>
          <label>
            备足
            <input
              className="field"
              aria-label="目标份数"
              type="number"
              min="1"
              max="8"
              value={count}
              onChange={(ev) => setCount(ev.target.value)}
            />
          </label>
          <label>
            去哪里
            <select aria-label="选择供给者" value={bind} onChange={(ev) => choose(ev.target.value)}>
              <option value="">自动寻找</option>
              {stations.map((q) => (
                <option key={q.id} value={q.port!.binding}>
                  {q.name} · {q.id}
                </option>
              ))}
            </select>
          </label>
          {ref && (
            <label>
              绑定
              <select
                aria-label="绑定方式"
                value={strict ? "fixed" : "favor"}
                onChange={(ev) => fixed(ev.target.value === "fixed")}
              >
                <option value="favor">耗时相同时优先</option>
                <option value="fixed">只去这里</option>
              </select>
            </label>
          )}
          <details>
            <summary>取用时长与日常消耗</summary>
            <label>
              取用分钟
              <input
                className="field"
                type="number"
                min="1"
                max="1440"
                value={duration}
                onChange={(ev) => setDuration(ev.target.value)}
              />
            </label>
            <label>
              消耗间隔
              <input
                className="field"
                type="number"
                min="0"
                max="1440"
                value={every}
                onChange={(ev) => setEvery(ev.target.value)}
              />
            </label>
            <p>每隔指定的世界分钟消耗 1 份。填 0 不自动消耗。</p>
          </details>
        </>
      ) : (
        <p>饿了就寻找果实。给附近的造物添加「果园设施」，让它自己找水、浇树或去果摊。</p>
      )}
      {attr(e, "autonomy") !== true && <p>确认时会同时打开这名居民的「自主决策」。</p>}
      {problem && <p role="alert">{problem}</p>}
      <Button wide disabled={!!problem} onClick={() => install(p)}>
        确认目标
      </Button>
    </>
  );
}

function outlook(g: Game, e: Entity) {
  if (!visible(e) || e.role !== "walker" || !g.w.traits.life || attr(e, "autonomy") !== true) return;
  return prepareStep(g.w, e, terrain(g.w, g.library, island), consider(g.w, g.library, e), new Set());
}

export function ResidentGoal({ g, e }: { g: Game; e: Entity }) {
  const w = g.w,
    p = e.port?.profile,
    m = p?.mission;
  if (!m || !p || !e.port) return null;
  const report = outlook(g, e);
  const view = typeof report === "object" ? report : undefined;
  const target = view?.selected;
  const plan = view?.reference;
  const steps = plan?.status === "ready" ? plan.steps : [];
  const route = steps.map((id) => intentName(id));
  const d = m.demand;
  const balance = m.nutrition ? num(e, "hunger") : p.stock.find((s) => s.key === d.key)!.amount;
  const title = m.nutrition ? "吃到果实" : "备足 " + d.minimum + " 份" + resourceName(d.key);
  const latest = w.history.findLast(
    (t) => t.portEvent?.actor.id === e.id && t.portEvent.actor.binding === e.port!.binding,
  );
  const reason =
    view?.idle === "unavailable"
      ? view.rejected.find((r) =>
          ["ineligible", "unit", "closed", "unreachable", "unseen"].includes(r.reason),
        )?.reason
      : undefined;
  const empty =
    view?.idle === "unavailable" &&
    view.view.actions.find(
      (a) =>
        a.unavailable === "shortage" &&
        Object.entries(a.spend).some(
          ([key, n]) =>
            key.startsWith(a.target.id + ".") &&
            view.view.stock[key] < n &&
            !view.view.actions.some((b) => b.give[key]),
        ),
    );
  const status =
    typeof report === "string"
      ? explainPort(report)
      : view
        ? reason === "ineligible"
          ? explainPort(reason)
          : empty
            ? (one(w, empty.target.id)?.name ?? "供给者") + "库存不足"
            : explainPort(reason ?? view.idle)
        : !w.traits.life
          ? "先在法则里开启「生活与休息」"
          : !visible(e)
            ? "居民已隐藏"
            : "请开启自主决策";
  const others =
    view?.idle === "satisfied" ? [] : (view?.view.actions.filter((a) => !steps.includes(a.id)) ?? []);
  const carrying = p.stock.find((s) => s.key === "bucket")?.amount;
  const water = p.stock.find((s) => s.key === "water")?.amount;
  const reasons = [
    ...new Set(view?.rejected.map((r) => r.reason).filter((s) => s !== "capability") ?? []),
  ];
  return (
    <div className="paper resident-goal">
      <div className="split">
        <b>
          <Footprints size={16} />
          {title}
        </b>
        <span>{m.nutrition ? "饥饿 " + Math.round(balance) : "已有 " + balance + " 份"}</span>
      </div>
      {target ? (
        <>
          <p className="next-action">
            下一步　{intentName(target.id)} · {one(w, target.target.id)?.name}
          </p>
          <ol>
            {route.map((item, i) => (
              <li key={i}>
                {i > 0 && <ArrowRight size={12} />}
                {item}
              </li>
            ))}
          </ol>
          <small>
            <Clock3 size={13} /> 按当前路线约需 {plan?.status === "ready" ? plan.cost : "—"}{" "}
            分钟，库存尚未预扣
          </small>
        </>
      ) : (
        <p>
          {status}
          {view?.idle === "unavailable" ? "，先按日常习惯行动。" : ""}
        </p>
      )}
      {m.nutrition && !!carrying && <p>随身携带 · {water ? "一桶水" : "空水桶"}</p>}
      <RecentExperience key={e.port.binding} g={g} e={e} reason={view?.reason} />
      {latest && (
        <p>
          上次结果 · {stamp(latest.time)}
          <br />
          {latest.title}
        </p>
      )}
      {view?.idle !== "satisfied" && (others.length > 0 || reasons.length > 0) && (
        <details>
          <summary>还有哪些选择</summary>
          {others.slice(0, 5).map((a) => (
            <p key={a.id}>
              {one(w, a.target.id)?.name} · {intentName(a.id)} ·{" "}
              {a.unavailable
                ? explainPort(a.unavailable)
                : a.steps + " 格，操作 " + a.remaining + " 分钟，未选用"}
            </p>
          ))}
          {reasons.map((r) => (
            <p key={r}>{explainPort(r)}</p>
          ))}
        </details>
      )}
      {!g.speed ? (
        <div className="split">
          <Button onClick={() => g.play(1)}>开始观察</Button>
          <Button variant="pale" onClick={() => void g.stepMinute()}>
            <StepForward size={15} />走 1 分钟
          </Button>
        </div>
      ) : (
        <Button wide variant="pale" onClick={g.pause}>
          暂停观察
        </Button>
      )}
    </div>
  );
}
