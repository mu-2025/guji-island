import { Button } from "./primitives/functional";
import { ChevronDown } from "lucide-react";
import "./law-panel.css";
import { ruleOptions } from "./law-options";
import { endpoints, type Ready } from "../engine/relations";
import type { Comparison } from "./project-edit";
import { RelationWorkshop } from "./RelationWorkshop";
import { useState } from "react";
import { type World, type Change } from "../engine/types";
import type { Control } from "../engine/living/programs";

// Only typed public ports are selectable. Custom scripts retain their own editor.
export function RelationEditor({
  world,
  project,
  submit,
  pause,
}: {
  world: World;
  project?: (plan: Ready) => Comparison;
  pause?: () => void;
  submit: (label: string, op: Change) => boolean | void;
}) {
  const [open, show] = useState(false);
  const [undo, setUndo] = useState<Change[]>([]);
  const { conditions, outputs } = ruleOptions(world);
  const [from, pick] = useState("sky.night"),
    [to, choose] = useState(""),
    [type, set] = useState("while");
  const src = conditions.find((c) => c[0] === from),
    dest = outputs.find((c) => c[0] === to);
  const [created, report] = useState("");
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
    if (submit(name, { op: type === "once" ? "task" : "relate", name, control }) === false) return;
    report(type === "once" ? "已加入指令" : "法则已添加");
    choose("");
  }
  return (
    <>
      {pause && (endpoints(world, "lit").length > 0 || endpoints(world, "chilled").length > 0) && (
        <Button
          wide
          variant="pale"
          className="open-relations"
          onClick={() => {
            pause();
            setUndo([]);
            show(true);
          }}
        >
          编辑照明和冷藏法则
        </Button>
      )}
      <details className="paper relation-editor" onChange={() => report("")}>
        <summary>添加条件法则</summary>
        <div className="relation-builder">
          <label>
            当
            <span>
              <select value={from} aria-label="触发条件" onChange={(e) => pick(e.target.value)}>
                {conditions.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" size={16} />
            </span>
          </label>
          <label>
            就
            <span>
              <select value={to} aria-label="产生效果" onChange={(e) => choose(e.target.value)}>
                <option value="">选择要发生的事</option>
                {outputs.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" size={16} />
            </span>
          </label>
          <label className="relation-frequency" hidden={!dest && type === "while"}>
            <span>
              <select aria-label="执行方式" value={type} onChange={(e) => set(e.target.value)}>
                <option value="while">条件满足时持续生效</option>
                <option value="enter">每次触发后持续 3 分钟</option>
                <option value="once">只执行一次，持续 3 分钟</option>
              </select>
              <ChevronDown aria-hidden="true" size={15} />
            </span>
          </label>
          <Button wide disabled={!src || !dest} onClick={create}>
            {type === "once" ? "加入指令" : "添加法则"}
          </Button>
          {created && <p role="status">{created}</p>}
        </div>
      </details>
      {open && (
        <RelationWorkshop
          world={world}
          project={project}
          close={() => show(false)}
          commit={(plan) => {
            if (submit("法则 · " + plan.name, plan.operation) === false)
              throw Error("提交失败，请检查目标。");
            setUndo([...undo, plan.reverse].slice(-32));
          }}
          undo={
            undo.length
              ? () => {
                  if (submit("撤销上次法则修改", undo[undo.length - 1]) === false)
                    throw Error("法则已改变，无法撤销。");
                  setUndo(undo.slice(0, -1));
                }
              : undefined
          }
        />
      )}
    </>
  );
}
