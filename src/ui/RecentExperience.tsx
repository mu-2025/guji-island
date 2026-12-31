import { useState } from "react";
import { clock, one, stamp, type Entity } from "../engine/types";
import type { Game } from "../engine/game";
import type { Experience } from "../contracts/ports";
import { identity } from "../engine/living/ports";
import { experiences } from "../engine/living/experience";
import { intentName } from "../engine/living/mission-labels";
import { Button } from "./primitives/functional";

export function RecentExperience({ g, e, reason }: { g: Game; e: Entity; reason?: Experience }) {
  const [confirm, ask] = useState(false);
  const w = g.w,
    state = e.port;
  if (!state?.profile.mission) return null;
  const list = experiences(w, identity(e));
  const name = (r: Experience) => one(w, r.target.id)?.name ?? "原地点";
  return (
    <>
      {reason && (
        <p className="recall-reason">
          上次在{name(reason)}落空，这次换一处试试。{clock(reason.expires)} 后不再参考这条经历。
        </p>
      )}
      <details
        className="recent-events"
        onToggle={(ev) => {
          if (!ev.currentTarget.open) ask(false);
        }}
      >
        <summary>近期经历 · {list.length} 条</summary>
        <p>只参考亲自经历的结果，最多 8 条，每条最多影响之后 12 分钟。</p>
        {!list.length ? (
          <p>暂时没有可参考的经历。</p>
        ) : (
          <>
            {list.map((item) => (
              <div className="memory-item" key={item.event}>
                <b>
                  {name(item)} · {item.outcome === "completed" ? "成功" : "落空"}
                </b>
                <p>
                  {stamp(item.minute)}　{item.outcome === "shortage" ? "尝试" : ""}
                  {intentName(item.action)}
                  {item.effort && (
                    <>
                      {" "}
                      · 共 {item.effort.minutes} 分钟，其中赶路 {item.effort.walking} 分钟
                    </>
                  )}
                </p>
                <small>
                  结算记录 #{item.event} · {stamp(item.expires)} 失效
                </small>
                {w.history.some((t) => t.no === item.event && t.portEvent) && (
                  <Button variant="pale" wide onClick={() => g.seen(item.event)}>
                    查看这次足迹
                  </Button>
                )}
              </div>
            ))}
            {confirm ? (
              <>
                <p>只重置{e.name}的近期经历，保留库存、足迹和其他居民的经历。</p>
                <div className="split">
                  <Button variant="pale" onClick={() => ask(false)}>
                    取消
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => {
                      g.apply(e.name + " · 重置近期经历", [
                        { op: "ability", id: e.id, ability: { kind: "forget", binding: state.binding } },
                      ]);
                      ask(false);
                    }}
                  >
                    确认重置
                  </Button>
                </div>
              </>
            ) : (
              <Button wide variant="pale" onClick={() => ask(true)}>
                重置近期经历
              </Button>
            )}
          </>
        )}
      </details>
    </>
  );
}
