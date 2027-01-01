import { useState } from "react";
import { Feather, Pause, Play, Check, Undo2 } from "lucide-react";
import { wingAsset, type Socket, type WingStyle } from "../contracts/fittings";
import type { Game } from "../engine/game";
import { partAt, drives, sockets, wing, wingState, stateName } from "../engine/living/fittings";
import { previewFitting } from "../engine/mount-edit";
import { type Entity, visible } from "../engine/types";
import { Button } from "./primitives/functional";
import "./wing.css";

type Props = { g: Game; e: Entity };
const palette = [
  ["薄荷", "#37b9ad"],
  ["金黄", "#ffb523"],
  ["珊瑚", "#ee705e"],
  ["天空", "#548cdc"],
  ["紫藤", "#ae78db"],
  ["奶白", "#fff2c9"],
];
function Paint({ label, color, choose }: { label: string; color: string; choose: (x: string) => void }) {
  return (
    <div className="wing-paint" role="group" aria-label={label}>
      <span>{label}</span>
      {palette.map(([name, c]) => (
        <button
          key={c}
          type="button"
          aria-pressed={color === c}
          aria-label={label + " · " + name}
          title={name}
          onClick={() => choose(c)}
          style={{ background: c }}
        >
          {color === c && <Check size={15} />}
        </button>
      ))}
    </div>
  );
}
function Configure({ g, e, socket }: { socket: Socket } & Props) {
  const current = partAt(e, socket);
  const [style, update] = useState(() => current?.style ?? wing(socket));
  const [draft, set] = useState<ReturnType<typeof previewFitting>>();
  const [error, say] = useState("");
  const same =
    current &&
    Object.keys(style).every(
      (k) => style[k as keyof WingStyle] === current.style[k as keyof WingStyle],
    ) &&
    (style.drive !== "light" || e.port?.binding === current.lamp);
  function change(part: Partial<WingStyle>) {
    say("");
    set(undefined);
    update({ ...style, ...part });
  }
  function show(remove = false) {
    g.pause();
    say("");
    try {
      set(previewFitting(g.w, g.library, e.id, socket, remove ? undefined : style));
    } catch (err) {
      say(err instanceof Error ? err.message : "请检查这件造物。");
    }
  }
  if (draft)
    return (
      <div className="mount-confirm">
        <b>{draft.label}</b>
        {draft.notes.map((s, i) => (
          <p key={i}>{s}</p>
        ))}
        {error && <p role="alert">{error}</p>}
        <div className="split">
          <Button
            variant="pale"
            onClick={() => {
              set(undefined);
              say("");
            }}
          >
            返回调整
          </Button>
          <Button
            onClick={() => {
              try {
                const changes = draft.confirm(g.w);
                const old = g.w;
                g.apply(draft.label, changes);
                if (g.w === old) throw Error(g.error || "请重新预演。");
              } catch (err) {
                say(err instanceof Error ? err.message : "无法装配。");
              }
            }}
          >
            {draft.newLamp ? "确认加灯并装配" : "确认修改"}
          </Button>
        </div>
      </div>
    );
  const mode = socket === "hub" ? "转动" : "摆动";
  return (
    <>
      <label>
        关节
        <select
          aria-label="翼片关节"
          value={style.drive}
          onChange={(ev) => {
            const drive = ev.target.value as WingStyle["drive"];
            change({ drive, joint: drive === "still" ? "fixed" : socket === "hub" ? "axle" : "hinge" });
          }}
        >
          <option value="wind">随风{mode}</option>
          <option value="light">灯亮时{mode}</option>
          <option value="still">固定不动</option>
        </select>
      </label>
      <Paint label="翼尖" color={style.tip} choose={(tip) => change({ tip })} />
      <details>
        <summary>翼面、尺寸和速度</summary>
        <Paint label="翼面" color={style.color} choose={(color) => change({ color })} />
        <label>
          长度
          <input
            type="range"
            min={60}
            max={135}
            step={5}
            value={style.span}
            aria-label="翼片长度"
            onChange={(ev) => change({ span: +ev.target.value })}
          />
          <output>{style.span}%</output>
        </label>
        <label>
          弧度
          <input
            type="range"
            min={0}
            max={40}
            step={5}
            value={style.bend}
            aria-label="翼片弧度"
            onChange={(ev) => change({ bend: +ev.target.value })}
          />
          <output>{style.bend}</output>
        </label>
        <label>
          速度
          <select
            aria-label="翼片速度"
            value={style.speed}
            disabled={style.drive === "still"}
            onChange={(ev) => change({ speed: +ev.target.value as 1 | 2 | 3 })}
          >
            <option value="1">慢</option>
            <option value="2">中</option>
            <option value="3">快</option>
          </select>
        </label>
      </details>
      <p>
        {socket === "hub" ? "三片翼共用前转轴。" : "按造物自身的左右安装，装翼不获得飞行能力。"}
        {style.drive === "light"
          ? e.port?.profile.wire === "lit"
            ? "只跟随灯的实际供电。"
            : e.port
              ? "已有其他能力，不能直接加灯。"
              : "将一起安装照明，请先预演用电。"
          : style.drive === "wind"
            ? "风停时静止，不产生电力。"
            : ""}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="split">
        {current && (
          <Button variant="pale" onClick={() => show(true)}>
            取下
          </Button>
        )}
        <Button
          disabled={!!same || !!g.active || !!g.queue.length || g.switching}
          onClick={() => show()}
        >
          {current ? "预演修改" : "预演安装"}
        </Button>
      </div>
    </>
  );
}
export function WingEditor({ g, e }: Props) {
  const parts = e.mounts?.parts;
  const [socket, select] = useState<Socket>(parts?.[0]?.socket ?? "left");
  const current = partAt(e, socket);
  const status = current && wingState(g.w, e, current);
  const active = !!parts?.length;
  const power = current?.style.drive === "light";
  return (
    <details className="paper wing-editor" open={active || undefined}>
      <summary>
        <Feather size={16} /> 装配翼片{active ? " · " + parts.length + " 组" : ""}
      </summary>
      {!visible(e) ? (
        <p>先显示造物再修改装配。</p>
      ) : (
        <>
          <div className="options" role="group" aria-label="装配位置">
            {(Object.keys(sockets) as Socket[]).map((key) => (
              <button type="button" aria-pressed={key === socket} key={key} onClick={() => select(key)}>
                {sockets[key]}
                {partAt(e, key) ? " · 已装" : ""}
              </button>
            ))}
          </div>
          {status && current && (
            <div className="wing-reading">
              <div className="split">
                <b>
                  {drives[current.style.drive]} · {stateName[status]}
                </b>
                <Button variant="pale" onClick={() => (g.speed ? g.pause() : g.play(1))}>
                  {g.speed ? <Pause size={14} /> : <Play size={14} />}
                  {g.speed ? "暂停观察" : "播放观察"}
                </Button>
              </div>
              {power && (
                <p>
                  {current.lamp !== e.port?.binding
                    ? "原灯已移除，重新预演可接入新灯。"
                    : status === "unpowered"
                      ? "播放后有电才会动。电用完了，可以补充光能，也可以改成随风。"
                      : "跟随已接通的灯，不额外扣电。"}
                </p>
              )}
            </div>
          )}
          <Configure key={socket + "-" + (e.mounts?.revision ?? 0)} g={g} e={e} socket={socket} />
          <details>
            <summary>部件来源与标记</summary>
            <p>
              {wingAsset.source} · 弧形翼片 v{wingAsset.version} · {wingAsset.license}
            </p>
            <p>亮心表示运动，橙色叉表示未供电，双线表示静止。轴心标记不会改变造物原来的能力。</p>
            <p>
              已装部件 {current?.id ?? "无"} · 第 {e.mounts?.revision ?? 0} 版
            </p>
            <p>
              <Undo2 size={13} /> 在岛屿底部可撤销最近的编辑。
            </p>
          </details>
        </>
      )}
    </details>
  );
}
