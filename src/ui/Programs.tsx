import { editable } from "../engine/relations";
import { useState } from "react";
import { describeRule, programName, timing } from "./law-text";
import "./law-panel.css";
import { Switch } from "./primitives/functional";
import type { Game } from "../engine/game";
import { section } from "./Atlas";
import { Volume2 } from "lucide-react";
export function Programs({
  g,
  laws = false,
  edit,
}: {
  g: Game;
  laws?: boolean;
  edit?: (id: string) => void;
}) {
  const changeable = edit ? new Set(editable(g.w).map((p) => p.id)) : undefined;
  const [removing, setRemoving] = useState("");
  const list = g.w.programs?.filter((p) => p.kind === (laws ? "relate" : "task")) || [];
  if (laws) list.reverse();
  const cues = g.w.laws.filter((l) => l.cues?.length);
  return (
    <>
      {list.length > 0 && section(laws ? "岛上的法则" : "进行中的指令")}
      {list.map((p) => (
        <div className={"paper program-summary" + (laws ? " saved-rule" : "")} key={p.id}>
          {laws ? (
            <Switch
              label={describeRule(g.w, p.spec)}
              checked={p.on}
              disabled={
                p.result === "对象已移除" ||
                (p.spec.until != null && p.spec.until <= g.w.minute && !p.on)
              }
              onCheckedChange={(on) =>
                g.apply((on ? "启用" : "暂停") + programName(g.w, p), [{ op: "toggle", id: p.id, on }])
              }
            />
          ) : (
            <>
              <b>{programName(g.w, p)}</b>
              <p className="program-sentence">{describeRule(g.w, p.spec)}</p>
            </>
          )}
          <details
            onToggle={(event) => {
              if (!event.currentTarget.open && removing === p.id) setRemoving("");
            }}
          >
            <summary>
              {laws ? (
                <>
                  <span>{describeRule(g.w, p.spec)}</span>
                  {timing(p.spec) && <small>{timing(p.spec)}</small>}
                  {!p.on && (
                    <small>
                      {p.result === "对象已移除" || p.result === "已到期" ? p.result : "已暂停"}
                    </small>
                  )}
                </>
              ) : p.on ? (
                p.result || "等待下一分钟"
              ) : (
                p.result || "已暂停"
              )}
            </summary>
            {laws && (
              <p>
                {p.on ? p.result || "等待下一分钟" : "未启用"}
                {p.count > 0 && " · 已执行 " + p.count + " 次"}
              </p>
            )}
            {!laws && timing(p.spec) && <p>{timing(p.spec)}</p>}
            {p.spec.mode === "once" && p.left > 0 && <p>还剩 {p.left} 分钟</p>}
            <div className="program-tools">
              {edit && changeable?.has(p.id) && (
                <button type="button" className="link" onClick={() => edit(p.id)}>
                  改这条法则
                </button>
              )}
              {p.kind === "task" && p.spec.mode === "once" && p.spec.effect === "overlay" && (
                <button
                  className="link"
                  onClick={() => g.apply("改为持续", [{ op: "persist", id: p.id }])}
                >
                  改为持续
                </button>
              )}
              {p.event && g.w.history.some((t) => t.no === p.event) && (
                <button className="link" onClick={() => g.seen(p.event!)}>
                  查看足迹
                </button>
              )}
              {laws && removing === p.id ? (
                <div className="program-remove">
                  <p>移除「{programName(g.w, p)}」？这条法则以后不再执行。</p>
                  <button className="link" onClick={() => setRemoving("")}>
                    取消
                  </button>
                  <button
                    className="link danger"
                    onClick={() => {
                      g.apply("结束 · " + p.name, [{ op: "cancel", id: p.id }]);
                      setRemoving("");
                    }}
                  >
                    确认移除
                  </button>
                </div>
              ) : (
                <button
                  className="link"
                  onClick={() =>
                    laws ? setRemoving(p.id) : g.apply("结束 · " + p.name, [{ op: "cancel", id: p.id }])
                  }
                >
                  {laws ? "移除关系" : "停止指令"}
                </button>
              )}
            </div>
          </details>
        </div>
      ))}
      {!laws && cues.length > 0 && (
        <>
          {section("已保存的口令")}
          <div className="pills">
            {cues.flatMap((l) =>
              l.cues!.map((c, i) => (
                <button disabled={!l.on} key={l.id + i} onClick={() => g.enqueue(c)}>
                  <Volume2 size={13} />
                  {c}
                </button>
              )),
            )}
          </div>
        </>
      )}
      {!laws && (
        <details className="paper">
          <summary>试试风力与造物</summary>
          <p>一次吹风持续 3 个世界分钟。选择持续吹风后，可随时回到这里停止。</p>
          <div className="pills">
            {[
              ["Make it windy.", "吹一次"],
              ["Make it windy forever.", "持续吹风"],
              ["Build a windmill.", "造风车"],
              ["Add a lamp.", "造路灯"],
              ["Add a forager.", "造觅食动物"],
              ["Add a snack.", "放食物"],
            ].map(([en, title]) => (
              <button key={en} onClick={() => g.enqueue(en)}>
                {title}
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
