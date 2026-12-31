import { deadline } from "../engine/relations";
import { Switch } from "./primitives/functional";
import type { Game } from "../engine/game";
import { section } from "./Atlas";
import { Volume2 } from "lucide-react";
export function Programs({ g, laws = false }: { g: Game; laws?: boolean }) {
  const list = g.w.programs?.filter((p) => p.kind === (laws ? "relate" : "task")) || [];
  const cues = g.w.laws.filter((l) => l.cues?.length);
  return (
    <>
      {list.length > 0 && section(laws ? "因果关系" : "进行中的指令", <small>{list.length} 条</small>)}
      {list.map((p) => (
        <div className="paper" key={p.id}>
          <div className="split">
            <b>{p.name}</b>
            {laws && (
              <Switch
                label={p.name}
                checked={p.on}
                disabled={
                  p.result === "对象已移除" ||
                  (p.spec.until != null && p.spec.until <= g.w.minute && !p.on)
                }
                onCheckedChange={(on) =>
                  g.apply((on ? "启用" : "暂停") + p.name, [{ op: "toggle", id: p.id, on }])
                }
              />
            )}
          </div>
          <p>
            {p.on ? p.result || "下一个世界分钟生效" : p.result || "已暂停"} ·{" "}
            {p.spec.mode === "hold"
              ? "持续到停止"
              : p.spec.mode === "once"
                ? "单次 · " + (p.count ? p.left : p.spec.minutes) + " 分钟"
                : "执行 " + p.count + " 次"}
          </p>
          <details>
            <summary>查看条件与结果</summary>
            {p.spec.when?.map((t, i) => (
              <p key={i}>
                {t.read} {t.op} {String(t.value)}
              </p>
            ))}
            {p.spec.unless?.map((t, i) => (
              <p key={"except" + i}>
                例外 · {t.read} {t.op} {String(t.value)}
              </p>
            ))}
            {p.spec.until != null && <p>{deadline(p.spec)}</p>}
            <p>
              {p.spec.to} → {String(p.spec.value)}
            </p>
            {p.reads?.map((s, i) => (
              <small key={i}>{s} </small>
            ))}
          </details>
          <div className="split">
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
            <button
              className="link danger"
              onClick={() => g.apply("结束 · " + p.name, [{ op: "cancel", id: p.id }])}
            >
              {laws ? "移除关系" : "停止指令"}
            </button>
          </div>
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
