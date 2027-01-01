import { Button } from "./primitives/functional";
import { semanticView } from "../engine/living/semantics";
import { endpoints, type Ready } from "../engine/relations";
import type { Comparison } from "./project-edit";
import { RelationWorkshop } from "./RelationWorkshop";
import { useState } from "react";
import { visible, type World, type Change, type Scalar } from "../engine/types";
import type { Control } from "../engine/living/programs";

export type ResourceEditor = {
  open: () => void;
  commit: (plan: Ready) => void;
  undo?: () => void;
};

// Only typed public ports are selectable. Custom scripts retain their own editor.
export function RelationEditor({
  world,
  project,
  submit,
  pause,
  beforeEditor,
}: {
  world: World;
  project?: (plan: Ready) => Comparison;
  pause?: () => void;
  beforeEditor?: (edit?: ResourceEditor) => React.ReactNode;
  submit: (label: string, op: Change) => boolean | void;
}) {
  const [open, show] = useState(false);
  const [undo, setUndo] = useState<Change[]>([]);
  const entries = world.entities.filter(visible);
  const conditions: [string, string, Scalar][] = [
    ["sky.night", "天黑了", true],
    ["sky.weather", "正在下雨", "rain"],
    ["sky.wind", "风力超过 0.5", 0.5],
  ];
  const outputs: [string, string, Scalar][] = [];
  for (const e of entries) {
    const id = e.id + ".",
      name = e.name + " · ";
    conditions.push([id + "tapped", name + "被轻触", true], [id + "contact", name + "发生碰撞", true]);
    if (e.data.windRotor || e.data.power != null) conditions.push([id + "power", name + "正在供电", 0]);
    if (e.role === "walker" || e.id === "guji") {
      conditions.push([id + "hunger", name + "饥饿超过 60", 60]);
      outputs.push([id + "still", name + "停止走动", true], [id + "action", name + "跳舞", "dance"]);
    }
    const { offered, stock } = semanticView(e);
    if (stock || e.role === "plant" || e.data.food)
      conditions.push([id + "offers_food", name + "有可食用的食物", true]);
    for (const tag of ["water", "heat", "shelter"])
      if (offered.has(tag))
        conditions.push([
          id + "offers_" + tag,
          name + { water: "提供水源", heat: "提供热量", shelter: "提供庇护" }[tag],
          true,
        ]);
    if (e.data.food || stock || e.port?.profile.wire === "chilled")
      outputs.push([id + "chilled", name + "保持新鲜", true]);
    if (e.data.lit != null || e.port?.profile.wire === "lit")
      outputs.push([id + "lit", name + "点灯", true]);
    outputs.push([id + "glow", name + "发光", 1], [id + "spin", name + "旋转", 1.2]);
  }
  const [from, pick] = useState("sky.night"),
    [to, choose] = useState(""),
    [type, set] = useState("while");
  const src = conditions.find((c) => c[0] === from),
    dest = outputs.find((c) => c[0] === to);
  function create() {
    if (!src || !dest) return;
    const control: Control = {
      when: [{ read: src[0], op: typeof src[2] === "number" ? "gt" : "eq", value: src[2] }],
      mode: type === "once" ? "once" : type === "enter" ? "enter" : "while",
      to: dest[0],
      value: dest[2],
      minutes: type === "while" ? 1 : 3,
    };
    const name = src[1] + " → " + dest[1];
    submit(name, { op: type === "once" ? "task" : "relate", name, control });
  }
  const launch =
    pause && (endpoints(world, "lit").length > 0 || endpoints(world, "chilled").length > 0)
      ? () => {
          pause();
          setUndo([]);
          show(true);
        }
      : undefined;
  function commit(plan: Ready) {
    if (submit("法则 · " + plan.name, plan.operation) === false) throw Error("提交失败，请检查目标。");
    setUndo((stack) => [...stack, plan.reverse].slice(-32));
  }
  const revert = undo.length
    ? () => {
        if (submit("撤销上次法则修改", undo[undo.length - 1]) === false)
          throw Error("法则已改变，无法撤销。");
        setUndo((stack) => stack.slice(0, -1));
      }
    : undefined;
  return (
    <>
      {beforeEditor?.(launch ? { open: launch, commit, undo: revert } : undefined)}
      {launch && (
        <Button wide variant="pale" className="open-relations" onClick={launch}>
          编辑照明和冷藏法则
        </Button>
      )}
      <details className="paper relation-editor">
        <summary>连接条件与结果</summary>
        <label>
          当
          <select value={from} aria-label="触发条件" onChange={(e) => pick(e.target.value)}>
            {conditions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          就
          <select value={to} aria-label="产生效果" onChange={(e) => choose(e.target.value)}>
            <option value="">选择对象和效果</option>
            {outputs.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          执行
          <select aria-label="执行方式" value={type} onChange={(e) => set(e.target.value)}>
            <option value="while">条件成立期间持续</option>
            <option value="enter">每次开始时持续 3 分钟</option>
            <option value="once">只执行一次，持续 3 分钟</option>
          </select>
        </label>
        <Button disabled={!src || !dest} onClick={create}>
          {type === "once" ? "加入指令" : "添加法则"}
        </Button>
      </details>
      {open && (
        <RelationWorkshop
          world={world}
          project={project}
          close={() => show(false)}
          commit={commit}
          undo={revert}
        />
      )}
    </>
  );
}
