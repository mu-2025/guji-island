import { useState } from "react";
import type { Ability, AbilityEdit } from "../contracts/ports";
import type { Game } from "../engine/game";
import { attr, num, one, visible, type Entity, type World } from "../engine/types";
import { validateAbility } from "../engine/living/abilities";
import { allocatePower } from "../engine/living/electricity";
import {
  generator,
  appliance,
  supply,
  abilityName,
  phaseName,
  resourceName,
} from "../engine/living/equipment";
import { FacilitySetup, GoalSetup } from "./ResidentGoal";
import { CropSetup } from "./Orchard";
import { shadedBy } from "../engine/living/cultivation";
import { Button, Switch } from "./primitives/functional";
import "./ability.css";

const modeNames = {
  source: "供能",
  lit: "照明",
  chilled: "冷藏",
  orchard: "果园设施",
  plot: "跨日种植",
  battery: "提供电量",
  moonlight: "提供月光",
  station: "提供自定资源",
  goal: "自主完成目标",
};
function describeWire(w: World, e: Entity) {
  const wire = e.port?.profile.wire;
  if (!wire || !w.circuit) return "";
  if (!visible(e)) return "已隐藏，暂不参与分配。";
  const bill = allocatePower(w, w.circuit);
  if (wire === "source") {
    const row = bill.sources.find((s) => s.id === e.id);
    if (row?.status === "closed") return "未到供给时段，库存保留。";
    if (row?.status === "empty")
      return e.port?.profile.renew
        ? "光能用完了，可以补满或等待恢复。"
        : "光能用完了，补满后才能继续供电。";
    if (!row?.supplied) return "未接通，暂时不能供电。";
    if (!bill.charges.length) return "选另一件造物，给它装上照明或冷藏。";
    return row.used ? "有设备需要供电，预计消耗 1 份。" : "暂时用不到这份光能，保留库存。";
  }
  const row = bill.charges.find((l) => l.port === e.id + "." + wire);
  if (!row) return "暂未接线。";
  const source = bill.sources[0];
  const why =
    source &&
    {
      empty: "的光能已用完",
      closed: "未到供给时段",
      hidden: "已隐藏",
      disconnected: "已断开",
      unavailable: "无法供能",
      missing: "已移除",
      measured: "没有可用功率",
    }[source.status];
  const reasons = {
    running: "电量足够运行 1 分钟。",
    outage: source
      ? (one(w, source.id)?.name ?? source.id) + why + "。"
      : "没有电源，请给另一件造物添加供能能力。",
    yielded: "已让位给其他用电设备。",
    insufficient: "接入的电量不够启动。",
    paused: "法则暂停了申请。",
    missing: "请检查设备是否可见。",
    incompatible: "设备能力与接线不匹配。",
    idle: "没有需要保鲜的食物。",
    disconnected: "设备未接通。",
  };
  return (attr(e, wire) === true ? "本次已运行。" : "当前未运行。") + reasons[row.reason];
}

type Controls = { g: Game; e: Entity };
function Numbers({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input
        aria-label={label}
        type="number"
        className="field"
        min={min}
        max={max}
        value={value}
        onChange={(ev) => onChange(ev.target.value)}
      />
    </label>
  );
}

function Setup({ g, e, apply }: { apply: (op: AbilityEdit, label: string) => void } & Controls) {
  const [mode, select] = useState<keyof typeof modeNames>(e.role === "walker" ? "goal" : "source");
  const [phase, setPhase] = useState<Ability["when"]>("day");
  const [count, setCount] = useState("16"),
    [renew, setRenew] = useState("0"),
    [rank, setRank] = useState("3");
  const [name, setName] = useState("crystal"),
    [unit, setUnit] = useState("piece"),
    [desc, setDesc] = useState(false);
  const stored = ["source", "station", "battery", "moonlight"].includes(mode);
  const install = (profile: Ability) =>
    apply({ kind: "install", profile }, "安装" + abilityName(profile));
  const menu = (
    <label>
      让它
      <select
        aria-label="选择能力"
        value={mode}
        onChange={(ev) => {
          const v = ev.target.value as keyof typeof modeNames;
          select(v);
          setPhase(v === "moonlight" ? "night" : v === "source" ? "day" : "always");
        }}
      >
        {Object.entries(modeNames)
          .filter(([k]) => (k !== "goal" || e.role === "walker") && (k !== "plot" || e.role === "plant"))
          .map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
      </select>
    </label>
  );
  if (mode === "goal")
    return (
      <>
        {menu}
        <GoalSetup g={g} e={e} install={install} />
      </>
    );
  if (mode === "orchard")
    return (
      <>
        {menu}
        <FacilitySetup install={install} />
      </>
    );
  if (mode === "plot")
    return (
      <>
        {menu}
        <CropSetup g={g} e={e} />
      </>
    );
  const profile =
    mode === "station"
      ? supply(name.trim(), unit.trim(), +count, +renew, phase)
      : mode === "source"
        ? generator(phase, +count, +renew)
        : mode === "battery" || mode === "moonlight"
          ? supply(mode, "piece", +count, +renew, phase)
          : appliance(mode, +rank);
  if (stored && e.role === "plant" && desc) profile.descendants = true;
  let problem = "";
  try {
    validateAbility(profile);
    if (stored ? !count || !renew : !rank) problem = "请填入整数。";
    if (
      stored &&
      mode === "station" &&
      (!/^[a-zA-Z][\w-]{0,31}$/.test(name) || !/^[a-zA-Z][\w-]{0,31}$/.test(unit))
    )
      problem = "用英文字母开头，只含字母、数字、短横线或下划线。";
    if (profile.wire === "source" && (g.w.circuit?.sources.length ?? 0) >= 32)
      problem = "电源已满，请先移除一个。";
    if (!stored && (g.w.circuit?.loads.length ?? 0) >= 32) problem = "设备已满，请先移除一个。";
  } catch (error) {
    problem = error instanceof Error ? error.message : "请核对能力设置。";
  }
  return (
    <>
      {menu}
      {mode === "station" && (
        <>
          <label>
            资源名
            <input
              className="field"
              maxLength={32}
              value={name}
              onChange={(ev) => setName(ev.target.value)}
            />
          </label>
          <label>
            单位
            <input
              className="field"
              maxLength={32}
              value={unit}
              onChange={(ev) => setUnit(ev.target.value)}
            />
          </label>
        </>
      )}
      {stored && (
        <label>
          时段
          <select
            aria-label="供给时段"
            value={phase}
            onChange={(ev) => setPhase(ev.target.value as Ability["when"])}
          >
            {Object.entries(phaseName).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      )}
      <p>
        {mode === "source"
          ? "接入全岛电路，每分钟最多供 1 份光能。没有设备取用就不扣。"
          : stored
            ? "资源只交给单位匹配、靠近并实际完成行动的使用者。"
            : mode === "lit"
              ? "每亮 1 分钟需要 1 份光能。可在「法则」里设置开灯时段。"
              : "每分钟需 1 份光能。有电时让放在这里的食物保持新鲜，空箱不耗电。"}
      </p>
      <details>
        <summary>
          {stored
            ? "库存 " + count + " 份 · " + (+renew ? "每 " + renew + " 分钟补 1 份" : "手动补充")
            : "用电优先级 " + rank}
        </summary>
        {stored ? (
          <>
            <Numbers label="初始库存" value={count} onChange={setCount} />
            <Numbers label="补充间隔" value={renew} onChange={setRenew} max={1440} />
            <p>按造物出生时间计，供给时段内才补充。填 0 关闭，最多存 100 份。</p>
            {e.role === "plant" && (
              <div className="split">
                <span>新芽继承能力，库存从零开始</span>
                <Switch label="新芽继承能力" checked={desc} onCheckedChange={setDesc} />
              </div>
            )}
          </>
        ) : (
          <>
            <Numbers label="优先级" value={rank} onChange={setRank} max={10} />
            <p>0 至 10，数字大先用电，同级轮流。法则可以临时改变顺序。</p>
          </>
        )}
      </details>
      {problem && <p role="alert">{problem}</p>}
      <Button
        wide
        disabled={!!problem}
        onClick={() => apply({ kind: "install", profile }, "安装" + abilityName(profile))}
      >
        确认添加
      </Button>
    </>
  );
}
export function AbilityEditor({ g, e }: Controls) {
  const state = e.port,
    p = state?.profile;
  const [pending, confirm] = useState(false);
  const apply = (ability: AbilityEdit, label: string) => {
    const activate =
      ability.kind === "install" && ability.profile.mission && attr(e, "autonomy") !== true;
    g.apply(e.name + " · " + label, [
      { op: "ability", id: e.id, ability },
      ...(activate ? [{ op: "change" as const, id: e.id, data: { autonomy: true } }] : []),
    ]);
    confirm(false);
  };
  const wire = describeWire(g.w, e);
  const shade = p?.wire === "source" && p.renew && p.when === "day" && shadedBy(g.w, e);
  const ration = { food: "fruit", servings: 1, fresh: 100, decay: 1, edible: true };
  const hasRoom = Object.keys({ ...e.data, ...ration }).length <= 56;
  return (
    <details className="paper ability-editor">
      <summary>能力与库存{state?.plot ? " · 跨日种植" : p ? " · " + abilityName(p) : ""}</summary>
      {p && state ? (
        <>
          <p>
            {state.plot
              ? "停用后恢复自然生长，保留树上的果实与种子。"
              : p.mission
                ? "目标只在自主决策开启时执行。"
                : wire || phaseName[p.when] + "提供，单位和库存须与需求匹配。"}
            {p.harvest ? "树上还有 " + num(e, "fruit") + " 颗果实。" : ""}
            {p.descendants ? "新芽也会继承，初始库存为零。" : ""}
          </p>
          {shade && <p>受到{shade.name}遮荫，白天只在偶数次补充时蓄能。移到树荫外可恢复。</p>}
          {p.stock.map((s) => (
            <div key={s.key} className="stock-box">
              <b>
                {p.wire === "source" ? "光能" : resourceName(s.key)}　{s.amount} / {s.capacity}{" "}
                {p.wire === "source" || s.unit === "piece" ? "份" : s.unit === "bucket" ? "桶" : s.unit}
              </b>
              <meter min="0" max={s.capacity} value={s.amount} aria-label={s.key + "库存"} />
              {!p.mission && !p.harvest ? (
                <div className="split">
                  <span>
                    {p.renew?.key === s.key ? "每 " + p.renew.every + " 分钟补 1 份" : "手动补充"}
                  </span>
                  {s.capacity > 1 && (
                    <Button
                      variant="pale"
                      disabled={s.amount >= s.capacity}
                      onClick={() =>
                        apply(
                          { kind: "supply", key: s.key, amount: s.amount + 1, binding: state.binding },
                          "补 1 份" + resourceName(s.key),
                        )
                      }
                    >
                      补 1 份
                    </Button>
                  )}
                  <Button
                    variant="pale"
                    disabled={s.amount === s.capacity}
                    onClick={() =>
                      apply(
                        { kind: "supply", key: s.key, amount: s.capacity, binding: state.binding },
                        "补满库存",
                      )
                    }
                  >
                    补满
                  </Button>
                </div>
              ) : p.mission?.demand.key === s.key && s.amount > 0 ? (
                <Button
                  variant="pale"
                  onClick={() =>
                    apply(
                      { kind: "supply", key: s.key, amount: s.amount - 1, binding: state.binding },
                      "使用 1 份" + resourceName(s.key),
                    )
                  }
                >
                  使用 1 份
                </Button>
              ) : null}
            </div>
          ))}
          {p.wire === "chilled" && (
            <>
              {num(e, "servings") > 0 && num(e, "fresh", 100) > 0 ? (
                <p>
                  还有 {num(e, "servings")} 份食物 · 鲜度 {Math.round(num(e, "fresh", 100))}%
                </p>
              ) : (
                e.data.consumable !== true &&
                !num(e, "fruit") && (
                  <Button
                    wide
                    disabled={!hasRoom}
                    variant="pale"
                    onClick={() =>
                      g.apply("放入一份食物", [
                        {
                          op: "change",
                          id: e.id,
                          data: ration,
                        },
                      ])
                    }
                  >
                    {hasRoom
                      ? (num(e, "servings") > 0 ? "更换为一份食物" : "放入一份食物") +
                        " · 断电每分钟减 1% 鲜度"
                      : "属性已满，请换一件造物"}
                  </Button>
                )
              )}
            </>
          )}
          {pending ? (
            <>
              <p>
                {state.plot
                  ? "移除后清空种植配方、进度和种植记录，可用撤销恢复。"
                  : "移除后清空这项能力的库存，可用撤销恢复。"}
              </p>
              <div className="split">
                <Button variant="pale" onClick={() => confirm(false)}>
                  取消
                </Button>
                <Button
                  variant="danger"
                  onClick={() => apply({ kind: "detach", binding: state.binding }, "移除能力")}
                >
                  确认移除
                </Button>
              </div>
            </>
          ) : (
            <Button wide variant="pale" onClick={() => confirm(true)}>
              移除能力
            </Button>
          )}
        </>
      ) : (
        <Setup g={g} e={e} apply={apply} />
      )}
    </details>
  );
}
