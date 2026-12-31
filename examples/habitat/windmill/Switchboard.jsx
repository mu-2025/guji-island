import React from "react";
import { BookOpen, Cable, Check, Wind, Lightbulb, Snowflake, Repeat2, Zap } from "lucide-react";
import { compatible, port } from "../../../src/engine/living/electricity";
import { adjust, stepNight } from "./scenario";

const names = { "post.lit": "照明", "catch.chilled": "冷藏" };
const reasons = {
  running: "工作中",
  disconnected: "已断开",
  missing: "设备或目标不在",
  incompatible: "能力不匹配",
  idle: "没有需要保鲜的食物",
  paused: "法则暂停",
  outage: "没有供电",
  insufficient: "供给不足",
};
const explain = (r) =>
  r.reason === "yielded" ? "让位给" + r.ahead.map((p) => names[p] ?? p).join("、") : reasons[r.reason];

export function Bill({ bill, forecast = false }) {
  return (
    <div className="power-bill">
      <div className="power-line">
        <b>{forecast ? "下一分钟预演" : "实际用电"}</b>
        <span>
          供给 {bill.supply} · 余 {bill.remaining}
        </span>
      </div>
      {!bill.charges.length && <p>还没有接入用电设备</p>}
      {bill.charges.map((row) => (
        <div className="power-line" key={row.port}>
          <span>{names[row.port] ?? row.port}</span>
          <span>
            申请 {row.requested} · {forecast ? "预计" : "实得"} {row.received}
          </span>
          <b data-on={row.received > 0}>{forecast && row.received ? "可运行" : explain(row)}</b>
        </div>
      ))}
    </div>
  );
}

const options = [
  ["post.lit", "照明优先", Lightbulb],
  ["catch.chilled", "冷藏优先", Snowflake],
  [null, "轮换", Repeat2],
];

export function Switchboard({
  playtest,
  edit,
  night,
  finished,
  draft,
  propose,
  commit,
  cancel,
  locked = false,
}) {
  const pending = draft ? adjust(night, draft) : night;
  const w = pending.world;
  const c = w.circuit;
  const first = c.loads.find((l) => l.priority);
  const active = first ? port(first) : null;
  const bill = !finished && stepNight(pending).record.bill;
  return (
    <section className="switchboard">
      <div className="power-line">
        <h2>
          <Zap /> 配电箱
        </h2>
        <button onClick={edit} disabled={finished || !!draft || locked}>
          <BookOpen />
          编辑法则
        </button>
      </div>
      <div className="policy" role="group" aria-label="供电优先级">
        {options.map(([id, label, Icon]) => (
          <button
            key={label}
            aria-pressed={active === id}
            disabled={finished || locked || (!!draft && draft.op !== "priority")}
            onClick={() => propose({ op: "priority", first: id })}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      {playtest && !finished && (
        <p className="policy-note">
          {locked
            ? "开局设置已锁定。可以暂停、看账单或重置。"
            : "选一个默认顺序。想让顺序随时间改变，可以用「编辑法则」。"}
        </p>
      )}
      <Connections compact={playtest}>
        {c.loads.map((line) => (
          <label key={port(line)}>
            <Cable />
            {names[port(line)]}
            <select
              aria-label={names[port(line)] + "接线"}
              disabled={finished || locked || (!!draft && draft.port !== port(line))}
              value={line.connected ? line.device : ""}
              onChange={(e) => propose({ op: "wire", port: port(line), device: e.target.value || null })}
            >
              <option value="">断开</option>
              {w.entities
                .filter((e) => compatible(w, e.id, line.field))
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
          </label>
        ))}
        {!playtest && (
          <label>
            <Wind />
            风力
            <select
              aria-label="风力"
              disabled={finished || (!!draft && draft.op !== "wind")}
              value={pending.wind ?? "auto"}
              onChange={(e) =>
                propose({ op: "wind", level: e.target.value === "auto" ? null : +e.target.value })
              }
            >
              <option value="auto">跟随天气</option>
              <option value="0">停风</option>
              <option value="1">微风</option>
              <option value="2">强风</option>
            </select>
          </label>
        )}
      </Connections>
      {playtest && (
        <div className="natural-wind">
          <Wind />
          自然天气<span>风力随时间变化</span>
        </div>
      )}
      {bill && <Bill bill={bill} forecast />}
      {!!night.world.programs?.length && (
        <p>
          已保存 {night.world.programs.length} 条法则，启用{" "}
          {night.world.programs.filter((p) => p.on).length} 条。
          {night.world.programs.every((p) => p.result === "已到期")
            ? "法则已到期，恢复默认配电顺序。"
            : "实际结果见账单。"}
        </p>
      )}
      {draft ? (
        <div className="approval" role="group" aria-label="确认调整">
          <button onClick={cancel}>取消</button>
          <button className="primary" onClick={commit}>
            <Check />
            确认调整
          </button>
        </div>
      ) : (
        (!locked || finished) && (
          <p>
            {finished
              ? "本轮已结束，重置可以从入夜重新开始。"
              : "调整后先看预演，确认后从下一分钟生效。"}
          </p>
        )
      )}
    </section>
  );
}
function Connections({ compact, children }) {
  const lines = <div className="wires">{children}</div>;
  return compact ? (
    <details className="connections">
      <summary>更换设备或断开接线</summary>
      {lines}
    </details>
  ) : (
    lines
  );
}
