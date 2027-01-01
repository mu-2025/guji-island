import { useState } from "react";
import { Apple, Leaf, Pause, Sprout, Sunrise } from "lucide-react";
import type { CropRecipe } from "../contracts/ports";
import type { Game } from "../engine/game";
import { dayNo, stamp, type Entity } from "../engine/types";
import { phaseName, resourceName } from "../engine/living/equipment";
import {
  checkField,
  cropRecipe,
  fieldView,
  inputs,
  orchardStats,
  plots,
  policyName,
  recovery,
  sourceOf,
  stageName,
  validateCrop,
  type Tree,
} from "../engine/living/cultivation";
import { Button } from "./primitives/functional";
import "./orchard.css";

type Props = { g: Game; e: Entity };
type Input = CropRecipe["input"];
const slot = (input?: Input) =>
  input ? [input.id, input.binding, input.key, input.unit].join("/") : "";

export function CropSetup({ g, e }: Props) {
  const options = inputs(g.w),
    current = e.port?.plot?.recipe;
  const [binding, choose] = useState(() => slot(current?.input));
  const [cost, pay] = useState(String(current?.cost ?? 1));
  const [amount, pick] = useState(String(current?.yield ?? 2));
  const [duration, delay] = useState(String(current?.minutes ?? 240));
  const [phase, when] = useState<CropRecipe["when"]>(current?.when ?? "day");
  const input = options.find((i) => slot(i) === binding);
  const r: CropRecipe | undefined = input && {
    ...(current ?? cropRecipe(input)),
    input,
    cost: +cost,
    yield: +amount,
    minutes: +duration,
    when: phase,
  };
  let error = "";
  try {
    if (!current) checkField(g.w, e);
    if (r) validateCrop(g.w, r);
  } catch (issue) {
    error = issue instanceof Error ? issue.message : "请核对种植配方。";
  }
  const variable = (
    label: string,
    value: string,
    change: (x: string) => void,
    min: number,
    max: number,
  ) => (
    <label>
      {label}
      <input
        aria-label={label}
        type="number"
        className="field"
        value={value}
        min={min}
        max={max}
        onChange={(ev) => change(ev.target.value)}
      />
    </label>
  );
  if (!options.length) return <p>先给另一件造物添加水井、月光或自定资源，再回这里选原料。</p>;
  return (
    <>
      <label>
        原料
        <select
          aria-label="生长原料"
          value={input ? binding : ""}
          onChange={(ev) => {
            choose(ev.target.value);
            const next = options.find((i) => slot(i) === ev.target.value);
            if (next) {
              const source = sourceOf(g.w, next);
              if (source && source.when !== "always") when(source.when);
            }
          }}
        >
          <option value="">选择供给者</option>
          {options.map((i) => {
            const s = sourceOf(g.w, i)!;
            return (
              <option key={slot(i)} value={slot(i)}>
                {s.e.name} · {resourceName(i.key)} ({s.stock.amount} {i.unit}) · {phaseName[s.when]}
              </option>
            );
          })}
        </select>
      </label>
      <label>
        时段
        <select
          aria-label="生长时段"
          value={phase}
          onChange={(ev) => when(ev.target.value as CropRecipe["when"])}
        >
          {Object.entries(phaseName).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {variable("每次消耗", cost, pay, 1, 4)}
      {variable("每批果实", amount, pick, 1, 4)}
      {variable("生长分钟", duration, delay, 30, 720)}
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        r && (
          <p>
            {phaseName[phase]}累计 {duration} 分钟，用 {cost} 份{resourceName(r.input.key)}
            让种子长成，或让成树结 {amount} 颗果实。
            {current
              ? "只改这株，重计生长进度，保留果实和种子。"
              : "接管这株植物的自然结果和授粉，现有果实与种子保留。"}
          </p>
        )
      )}
      <Button
        wide
        disabled={!r || !!error || !!g.stepTo}
        onClick={() => {
          if (!r || error) return;
          const label = current ? "更改种植配方" : "开始跨日种植";
          g.apply(e.name + " · " + label, [
            {
              op: "ability",
              id: e.id,
              ability: e.port
                ? { kind: "tend", binding: e.port.binding, recipe: r }
                : { kind: "cultivate", recipe: r },
            },
          ]);
        }}
      >
        {current ? "确认修改这株" : "加入果园"}
      </Button>
    </>
  );
}

const hint = {
  gather: "果子全留给居民。老根没种子，恢复要多等两个周期。",
  seed: "附近有空地或老根时，留 1 颗果实播种，少吃一颗换新树。",
  carry: "居民吃到果实才带籽，能种到哪里取决于它吃饭的位置。",
};
export function Orchard({ g, e }: Props) {
  if (!e.port?.plot) return null;
  const w = g.w,
    fields = plots(w),
    p = e.port.plot,
    r = p.recipe;
  const { source, stage, shade, paused, required, closed, blocked } = fieldView(w, e as Tree);
  const policy = fields.every((t) => t.port.plot.recipe.policy === r.policy) ? r.policy : undefined;
  const { hunger, bearing, fruit, seeds } = orchardStats(w);
  const current = w.mornings?.[0],
    dawn = current?.time === w.minute;
  const win = dawn && current.fruit >= 2 && current.hunger <= 50 && current.bearing >= 2;
  const residents = w.entities.filter((q) => q.role === "walker" || q.role === "companion");
  const log = fields
    .flatMap((t) => t.port.plot.log)
    .sort((a, b) => b.no - a.no)
    .slice(0, 12);
  const latest = log[0];
  const harvest = (k: CropRecipe["policy"]) =>
    g.apply(
      "全园采收 · " + policyName[k],
      fields.map((t) => ({
        op: "ability",
        id: t.id,
        ability: { kind: "harvest", binding: t.port.binding, policy: k },
      })),
    );
  return (
    <section className="paper orchard" aria-label="果园">
      <div className="split">
        <h3>明天还有果子吗</h3>
        <small>{stamp(w.minute)}</small>
      </div>
      <p>清晨 8 点，留住 2 株结果树、2 颗果实，所有居民的饥饿都不超过 50。</p>
      {fields.length === 1 && <p>再选一株植物，给它添加「跨日种植」能力。</p>}
      <div className="harvest-count">
        <div>
          <Sprout size={16} />
          结果树<b>{bearing} 株</b>
        </div>
        <div>
          <Apple size={16} />
          果实<b>{fruit} 颗</b>
        </div>
        <div>
          <Leaf size={16} />
          待发芽<b>{seeds} 粒</b>
        </div>
      </div>
      <div className="field-hunger">
        <b>饥饿</b>
        {residents.slice(0, 3).map((a) => (
          <span key={a.id}>
            {a.name} {Math.ceil(+a.data.hunger)}
          </span>
        ))}
        {residents.length > 3 && <span>全岛最高 {hunger}</span>}
      </div>
      {dawn && (
        <div className={"dawn-result" + (win ? " met" : "")} role="status">
          {win
            ? "今天达标了。明早还能保持吗？"
            : current.hunger > 50
              ? "还有居民饿着。看看树上有多少能吃的果子。"
              : current.bearing < 2
                ? "树还不够。让果实落地生根，或等老根恢复。"
                : "存果不够。检查用水和采收方式。"}
        </div>
      )}
      <h3>全园采收 · {fields.length} 株</h3>
      <div className="options" role="group" aria-label="全园采收">
        {(Object.keys(policyName) as CropRecipe["policy"][]).map((k) => (
          <button
            type="button"
            key={k}
            disabled={!!g.stepTo}
            aria-pressed={policy === k}
            onClick={() => {
              if (k !== policy) harvest(k);
            }}
          >
            {policyName[k]}
          </button>
        ))}
      </div>
      <p>{policy ? hint[policy] : "当前各株的规则不同。选择一种，统一全园的采收方式。"}</p>
      <div className="split orchard-actions">
        {g.speed ? (
          <Button wide onClick={g.pause}>
            <Pause size={16} />
            {g.stepTo ? "停止推演" : "暂停观察"}
          </Button>
        ) : (
          <>
            <Button variant="pale" onClick={() => void g.stepMinute()}>
              走 1 分钟
            </Button>
            <Button onClick={g.tomorrow}>
              <Sunrise size={17} />
              推演到明早
            </Button>
          </>
        )}
      </div>
      {latest && (
        <p className="latest-crop">
          <b>{latest.title}</b>
          <br />
          {latest.why}
        </p>
      )}
      <details>
        <summary>清晨对照与收支 · {w.mornings?.length ?? 0} 天</summary>
        {w.mornings?.length ? (
          <table>
            <caption>每天 8 点 · 最近 7 次</caption>
            <thead>
              <tr>
                <th>日期</th>
                <th>结果树</th>
                <th>果实</th>
                <th>种子</th>
                <th>最饿</th>
              </tr>
            </thead>
            <tbody>
              {w.mornings.map((m) => (
                <tr key={m.time}>
                  <th>第{dayNo(m.time)}天</th>
                  <td>{m.bearing}</td>
                  <td>{m.fruit}</td>
                  <td>{m.seeds}</td>
                  <td>{m.hunger}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>推演到明早，记录第一组结果。调钟不会补算收成。</p>
        )}
        {log.map((row) => (
          <div className="crop-entry" key={row.no}>
            <small>{stamp(row.time)}</small>
            <b>{row.title}</b>
            {row.why}
          </div>
        ))}
      </details>
      <div className="crop-progress">
        <div className="split">
          <b>
            {e.name} · {stageName[stage]}
          </b>
          <span>{e.data.fruit} 颗果</span>
        </div>
        <small>
          {source
            ? source.e.name +
              " · " +
              resourceName(source.stock.key) +
              "余 " +
              source.stock.amount +
              " 份"
            : "原料连接已断开"}
        </small>
        <progress aria-label="本轮生长进度" max={required} value={p.ticks} />
        <small>
          {paused ||
            (blocked && recovery[blocked]) ||
            (closed
              ? "等待供给时段"
              : (shade ? shade.name + " 遮荫，生长减半。" : "") +
                "还差 " +
                Math.ceil((required - p.ticks) / 2) +
                " 生长分钟")}
        </small>
      </div>
      <details className="ability-editor">
        <summary>
          改这株的配方 · {resourceName(r.input.key)} × {r.cost}
        </summary>
        <CropSetup g={g} e={e} />
      </details>
      <details>
        <summary>为什么会缺果</summary>
        <p>
          一株新成树可结三批，随后要休养。种子用一个周期就能长成，老根自己恢复要三个周期。原料不足会等补货，一批果子装不下就等采收。
        </p>
        <p>
          留种先找附近的苗地，再找老根，最远能传 4.5 个距离单位。吃完带籽只找居民身边 2
          个距离单位内的地块。白天树荫让附近作物生长变慢，也会减少白天电源的补充。
        </p>
      </details>
    </section>
  );
}
