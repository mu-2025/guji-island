import { RelationEditor } from "../../src/ui/RelationEditor";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  PawPrint,
  Play,
  Pause,
  StepForward,
  RotateCcw,
  Undo2,
  BarChart3,
  X,
  ChevronRight,
} from "lucide-react";
import {
  compare,
  samples,
  tick,
  act,
  inspect,
  where,
  cell,
  pos,
  foods,
  profiles,
  put,
  wind,
  ids,
  labels,
  grid,
  forageTrial,
  chainTrial,
} from "./scenes";
import { one, num, attr, sky, dice, visible } from "../../src/engine/types";
import { moods } from "../../src/engine/library";
import art from "./art.svg?raw";
import "./style.css";
import { NightGame } from "./windmill/Game";

const names = ["林间觅食", "危险与避让", "风力与冷藏", "碰撞点灯", "空白地图"];
const tips = [
  "点动物看选择。把狐狸放到兔子旁边，或用岩石封住食物。",
  "兔子会在危险和饥饿之间权衡。移动狐狸，观察逃生方向。",
  "点「吹一次」后开始运行。电力会逐步传递，断电后鱼会变质。",
  "点运行。弹球撞到石墙后反弹，下一步路灯亮三分钟。",
  "先放动物，再添加食物、水和障碍。",
];
const palettes = {
  操作: ["move", "erase"],
  动物: Object.keys(profiles),
  食物: Object.keys(foods),
  环境: ["tree", "rock", "water", "home", "heater", "ball"],
};
const coord = (p) => [432 + p.x * 104, 277 + p.z * 104];
const xy = (i) => coord(pos(i));
const title = (k) => labels[k] || { move: "移动", erase: "擦除" }[k] || k;
const icon = (e) => e.data.icon;
const actors = (w) => ids(w).filter((e) => profiles[icon(e)]);
const bg = dice(137);
const ground = Array.from({ length: 195 }, (_, i) => (
  <g
    key={i}
    transform={"translate(" + bg() * 864 + " " + bg() * 554 + ") scale(" + (0.3 + bg() * 0.46) + ")"}
  >
    {i % 9 ? (
      <path
        d="M-6 -4L0 2 3 -7M6 1l4 -4"
        stroke="#619b45"
        opacity=".43"
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
      />
    ) : (
      <use href="#flower" />
    )}
  </g>
));
const Icon = ({ type }) => (
  <svg className="mini" viewBox="-30 -30 60 60" aria-hidden="true">
    <use href={"#" + type} />
  </svg>
);
function Range({ label, value, max = 100, min = 0, onChange, step = 1 }) {
  return (
    <label className="range">
      {label}
      <b>{value}</b>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(ev) => onChange(+ev.target.value)}
      />
    </label>
  );
}
function Board({ w, who, setWho, tool, plan, allPaths, execute, dragging, speed, editItem }) {
  const [cursor, highlight] = useState(-1);
  const drag = useRef(null);
  function locate(ev) {
    const box = ev.currentTarget.getBoundingClientRect();
    const x = Math.floor((((ev.clientX - box.left) * 864) / box.width - 16) / 52),
      y = Math.floor((((ev.clientY - box.top) * 554) / box.height - 17) / 52);
    return x < 0 || y < 0 || x >= 16 || y >= 10 ? -1 : cell(x, y);
  }
  const firstAt = (i) => actors(w).find((e) => where(e) === i) || ids(w).find((e) => where(e) === i);
  function down(e) {
    if (!e.isPrimary) return;
    const i = locate(e);
    if (i < 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const item = firstAt(i);
    drag.current = { from: i, id: item?.id, tool: e.button === 2 ? "erase" : tool, tiles: new Set([i]) };
    dragging(true);
    highlight(i);
  }
  function move(e) {
    const i = locate(e);
    highlight(i);
    const d = drag.current;
    if (d && i >= 0 && ["erase", "tree", "rock"].includes(d.tool)) {
      const last = Array.from(d.tiles).at(-1);
      const n = Math.max(Math.abs((i % 16) - (last % 16)), Math.abs((i >> 4) - (last >> 4)));
      for (let j = 1; j <= n; j++)
        d.tiles.add(
          cell(
            Math.round((last % 16) + (((i % 16) - (last % 16)) * j) / n),
            Math.round((last >> 4) + (((i >> 4) - (last >> 4)) * j) / n),
          ),
        );
    }
  }
  function up(e) {
    const d = drag.current,
      to = locate(e);
    drag.current = null;
    dragging(false);
    highlight(-1);
    if (!d || to < 0) return;
    if (d.tool === "move" && d.id && to === d.from) {
      const item = one(w, d.id);
      if (item?.role === "walker") {
        setWho(item.id);
        execute({ ...d, to, tap: true });
      } else if (item && foods[icon(item)]) editItem(item);
      else if (item) execute({ ...d, to, tap: true });
      return;
    }
    execute({ ...d, to });
  }
  function cancel() {
    drag.current = null;
    dragging(false);
    highlight(-1);
  }
  const paths = allPaths ? actors(w) : actors(w).filter((e) => e.id === who);
  const marker = (i, c) => (
    <rect
      key={i}
      x={xy(i)[0] - 24}
      y={xy(i)[1] - 24}
      width="48"
      height="48"
      rx="11"
      fill={c}
      stroke="#125e4c"
      strokeWidth="2.5"
    />
  );
  return (
    <svg
      className="map"
      viewBox="0 0 864 554"
      role="img"
      aria-label="可编辑的生物实验地图"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onPointerLeave={() => !drag.current && highlight(-1)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <defs dangerouslySetInnerHTML={{ __html: art }} />
      <rect width="864" height="554" fill="url(#grass)" />
      {ground}
      <rect
        x="16"
        y="17"
        width="832"
        height="520"
        rx="12"
        fill="url(#grid)"
        stroke="#63924c"
        strokeOpacity=".4"
      />
      {paths.map((e) => {
        const p = e.id === who ? plan : inspect(w, e.id);
        const points = [coord(e), ...p.path.map(xy)].map((pt) => pt.join(",")).join(" ");
        return (
          <g key={e.id} opacity={e.id === who ? 1 : 0.64}>
            {p.goal && marker(where(p.goal), "#fff5a2ab")}
            {p.path.length > 0 && (
              <>
                <polyline
                  points={points}
                  fill="none"
                  stroke="#fffee7"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
                <polyline
                  points={points}
                  fill="none"
                  stroke={e.id === who ? "#006855" : "#715084"}
                  strokeWidth="4.5"
                  strokeDasharray="2 10"
                  strokeLinecap="round"
                />
              </>
            )}
          </g>
        );
      })}
      {ids(w)
        .sort((a, b) => Number(!!profiles[icon(a)]) - Number(!!profiles[icon(b)]))
        .map((e) => {
          const k = icon(e),
            [x, y] = coord(e),
            food = foods[k],
            on = attr(e, "lit") || num(e, "glow") > 0,
            fresh = num(e, "fresh", 100);
          return (
            <g
              key={e.id}
              className="sprite"
              style={{
                transform:
                  "translate(" + x + "px," + (y - num(e, "altitude", 0.57) * 38 + 21.66) + "px)",
                transitionDuration: speed + "ms",
              }}
            >
              {who === e.id && <circle r="30" stroke="#fff" strokeWidth="4" fill="#fffbba99" />}
              {food && <use href={attr(e, "chilled") ? "#ice" : "#plate"} />}
              {on && <circle r="41" fill="#fff178" opacity=".78" />}
              <g className={attr(e, "spin") ? "turn" : attr(e, "action") === "dance" ? "dance" : ""}>
                <use
                  href={"#" + k}
                  color={on ? "#fffccc" : "#567784"}
                  style={{ filter: fresh <= 0 ? "grayscale(1)" : "" }}
                />
              </g>
              {k === "mill" && (
                <g className={num(e, "rotorSpeed") ? "turn" : ""}>
                  {Array.from({ length: num(e, "blades", 4) }, (_, i) => (
                    <path
                      key={i}
                      transform={"rotate(" + (360 * i) / num(e, "blades", 4) + ")"}
                      d="M0 0V-40H-11L-12-15H0"
                      fill="#fff4cd"
                      stroke="#985633"
                      strokeWidth="2"
                    />
                  ))}
                  <circle r="5" fill="#945239" />
                </g>
              )}
              {food && (
                <>
                  <rect x="-17" y="20" width="34" height="5" rx="2" fill="#fff4d9" />
                  <rect
                    x="-17"
                    y="20"
                    width={0.34 * fresh}
                    height="5"
                    rx="2"
                    fill={fresh > 40 ? "#258360" : "#d47533"}
                  />
                </>
              )}
              {who === e.id && <path d="M-8-41h16L0-32Z" fill="#095849" />}
              <title>{e.name}</title>
            </g>
          );
        })}
      {cursor >= 0 && marker(cursor, "#fffcbb5a")}
      {drag.current &&
        [...drag.current.tiles].filter((i) => i !== cursor).map((i) => marker(i, "#fff8e87a"))}
    </svg>
  );
}

function Results({ close }) {
  const [rows, update] = useState([]);
  const [cases] = useState(compare);
  useEffect(() => {
    let stopped = false;
    let at = 1;
    const part = () => {
      if (stopped) return;
      const group = [];
      for (let j = 0; j < 4 && at <= 100; j++) group.push(forageTrial(at++));
      update((old) => old.concat(group));
      if (at <= 100) setTimeout(part, 10);
    };
    const id = setTimeout(part, 1);
    return () => {
      stopped = true;
      clearTimeout(id);
    };
  }, []);
  const success = rows
    .filter((t) => t.possible && t.ok)
    .map((t) => t.n)
    .sort((a, b) => a - b);
  const impossible = rows.filter((t) => !t.possible);
  const values = [
    ["找到食物", success.length + " / " + (rows.length - impossible.length)],
    ["不可达时误食", impossible.filter((t) => t.ok).length + " / " + impossible.length],
    ["穿过障碍", rows.reduce((n, t) => n + t.collisions, 0)],
    ["中位步数", success[Math.floor(success.length * 0.5)] ?? "—"],
    ["95% 分位步数", success[Math.ceil(success.length * 0.95) - 1] ?? "—"],
  ];
  const href =
    "data:application/json;charset=utf-8," +
    encodeURIComponent(JSON.stringify({ maps: rows, cases }, null, 2));
  return (
    <div className="veil">
      <section role="dialog" aria-modal="true" aria-label="沙盘回测" className="modal">
        <div className="row">
          <h2>沙盘回测 · {rows.length} / 100</h2>
          <button onClick={close} aria-label="关闭">
            <X size={18} />
          </button>
        </div>
        <progress value={rows.length} max="100" />
        <p>
          固定种子 1–100。左上角出发，右下角一份无气味食物，随机摆放岩石，最多 500
          步。用独立的连通性检查区分有没有路。
        </p>
        <div className="metrics">
          {values.map(([label, n]) => (
            <div key={label}>
              <small>{label}</small>
              <strong>{n}</strong>
            </div>
          ))}
        </div>
        <h3>只改一项，谁吃到了鱼？</h3>
        {cases.slice(2, 5).map((c) => {
          const first = c.events.find((t) => t.title.includes("进食"));
          return (
            <div className="row compare" key={c.name}>
              <span>{c.name}</span>
              <b>{first ? "第 " + first.step + " 步 · " + first.title.split(" · ").at(-1) : "没吃到"}</b>
            </div>
          );
        })}
        <h3>同一阵风，关掉点灯法则</h3>
        <p>每个圆点是一个世界分钟。黄色表示灯亮。</p>
        {[true, false].map((on) => (
          <div className="plot" key={String(on)}>
            {on ? "启用" : "停用"}
            {chainTrial(on).map((d, i) => (
              <i key={i} title={"第 " + (i + 1) + " 分钟"} className={d.endsWith("1") ? "lit" : ""} />
            ))}
          </div>
        ))}
        {rows.length === 100 && (
          <a download="habitat-results.json" href={href}>
            下载 100 张地图和 6 组逐步数据
          </a>
        )}
      </section>
    </div>
  );
}

function App() {
  const [night, showNight] = useState(
    () => document.body.dataset.scene === "night" || location.hash === "#night",
  );
  const [w, set] = useState(() => samples[0]()),
    [scene, choose] = useState(0),
    [who, select] = useState("cub");
  const [tool, pick] = useState("move"),
    [group, tab] = useState("动物");
  const [running, run] = useState(false),
    [speed, pace] = useState(720),
    [all, toggle] = useState(true);
  const [message, say] = useState(""),
    [results, report] = useState(false),
    [editing, form] = useState(null);
  const [revision, resetBoard] = useState(0);
  const stack = useRef([]),
    drag = useRef(false),
    current = useRef(w);
  function replace(next) {
    current.current = next;
    set(next);
    if (!actors(next).some((e) => e.id === who)) select(actors(next)[0]?.id);
  }
  function change(fn, save = true) {
    const prior = current.current,
      next = structuredClone(prior);
    try {
      fn(next);
      if (save) stack.current = [prior, ...stack.current.slice(0, 19)];
      replace(next);
      say("");
      return true;
    } catch (err) {
      run(false);
      say(err.message);
      return false;
    }
  }
  function next() {
    change((n) => {
      tick(n);
      if (n.minute >= 1040) run(false);
    }, false);
  }
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      if (!drag.current && !document.hidden) next();
    }, speed);
    return () => clearInterval(id);
  }, [running, speed, who]);
  function load(i) {
    choose(i);
    run(false);
    tab("动物");
    pick("move");
    say("");
    stack.current = [];
    resetBoard((r) => r + 1);
    const n = samples[i]();
    replace(n);
    select(actors(n)[0]?.id);
  }
  const friends = actors(w),
    a = friends.find((e) => e.id === who) ?? friends[0],
    plan = a ? inspect(w, a.id) : null;
  const occupied = (w, i) => ids(w).some((e) => where(e) === i);
  function place({ from, id, tiles, to, tool, tap }) {
    change((n) => {
      if (tap) {
        one(n, id).touched = n.minute;
        return;
      }
      if (tool === "move") {
        if (!id) return;
        if (from === to) {
          one(n, id).touched = n.minute;
          return;
        }
        if (occupied(n, to)) throw Error("这里已有物体，请换个空格。");
        Object.assign(one(n, id), pos(to));
        return;
      }
      if (tool === "erase") {
        for (const e of ids(n))
          if (tiles.has(where(e))) act(n, { op: "remove", id: e.id, name: "移除" + e.name });
        return;
      }
      for (const at of ["rock", "tree"].includes(tool) ? tiles : [to]) {
        if (occupied(n, at)) {
          if (tiles.size === 1) throw Error("请选择空格，或切到移动工具。");
          continue;
        }
        const e = put(
          n,
          tool,
          at,
          undefined,
          tool === "ball" ? { body: "dynamic", size: 0.5, vx: 2 } : undefined,
        );
        if (e.role === "walker") select(e.id);
      }
    });
  }
  function setting(key, value) {
    change((n) => {
      one(n, a.id).data[key] = value;
    });
  }
  const editItem = (e) => {
    run(false);
    form(structuredClone(e));
  };
  const orders = w.programs?.filter((p) => p.kind === "task") || [],
    rules = w.programs?.filter((p) => p.kind === "relate") || [];
  const editProgram = (op) => change((n) => act(n, op));
  const spin = (n) => {
    change((copy) => wind(copy, n));
    run(true);
  };
  const toggleRun = () => {
    if (w.minute >= 1040) load(scene);
    run(!running);
  };
  const mill = one(w, "mill"),
    lamp = one(w, "lamp"),
    ball = one(w, "ball"),
    fish = one(w, "fish");
  if (night) return <NightGame exit={() => showNight(false)} />;
  return (
    <main>
      <header>
        <div>
          <small className="brand">
            <PawPrint size={18} /> 咕叽岛　/　实验 04
          </small>
          <h1>生物与法则实验场</h1>
        </div>
        <div className="buttons">
          <button
            onClick={() => {
              run(false);
              report(true);
            }}
          >
            <BarChart3 />
            回测数据
          </button>
          <button onClick={() => load(scene)}>
            <RotateCcw />
            重置
          </button>
          <button
            onClick={() => {
              run(false);
              next();
            }}
            disabled={w.minute >= 1040}
          >
            <StepForward />
            单步
          </button>
          <button className="primary" onClick={toggleRun}>
            {running ? <Pause /> : <Play />}
            {running ? "暂停" : "运行"}
          </button>
        </div>
      </header>
      <nav>
        <button
          onClick={() => {
            run(false);
            showNight(true);
          }}
        >
          无风之夜
        </button>
        {names.map((name, i) => (
          <button key={i} aria-pressed={scene === i} onClick={() => load(i)}>
            {name}
          </button>
        ))}
      </nav>
      <div className="layout">
        <div>
          <section className="canvas">
            <div className="tools">
              <div className="buttons">
                {Object.keys(palettes)
                  .slice(1)
                  .map((name) => (
                    <button
                      key={name}
                      aria-pressed={name === group}
                      onClick={() => {
                        tab(name);
                        pick("move");
                      }}
                    >
                      {name}
                    </button>
                  ))}
              </div>
              <div className="items">
                {[...palettes.操作, ...palettes[group]].map((t) => (
                  <button
                    aria-pressed={t === tool}
                    key={t}
                    onClick={() => {
                      pick(t);
                      say("");
                    }}
                  >
                    <Icon type={t} />
                    {title(t)}
                  </button>
                ))}
              </div>
            </div>
            <div className="tip">
              {w.minute >= 1040
                ? "已完成 500 步。点运行重新开始。"
                : message ||
                  (tool === "move"
                    ? tips[scene]
                    : tool === "erase"
                      ? "点击或拖动擦除。可用撤销还原。"
                      : "点空地放置" + title(tool) + "，切换到移动后可以拖动。")}
            </div>
            <Board
              key={revision}
              w={w}
              who={a?.id}
              setWho={select}
              tool={tool}
              plan={plan}
              allPaths={all}
              execute={place}
              dragging={(v) => (drag.current = v)}
              speed={running ? speed * 0.7 : 0}
              editItem={editItem}
            />
            <div className="row strip">
              <strong>第 {w.minute - 540} 步</strong>
              <label>
                <input type="checkbox" checked={all} onChange={() => toggle(!all)} />
                全部路线
              </label>
              <select aria-label="模拟速度" value={speed} onChange={(e) => pace(+e.target.value)}>
                <option value={1300}>慢速</option>
                <option value={720}>正常</option>
                <option value={265}>快速</option>
              </select>
              <button
                disabled={!stack.current.length}
                onClick={() => {
                  run(false);
                  replace(stack.current.shift());
                  say("回到上一次编辑前");
                }}
              >
                <Undo2 />
                撤销
              </button>
            </div>
          </section>
          <section className="log">
            <div className="row">
              <h2>因果足迹</h2>
              <small>点击查看依据</small>
            </div>
            {w.history.length === 0 && <p>运行后记录进食、避险、碰撞和法则触发。</p>}
            {w.history
              .slice(-16)
              .reverse()
              .map((t) => (
                <details key={t.no}>
                  <summary>
                    <small>
                      #{t.no} · 第 {t.time - 539} 步
                    </small>{" "}
                    {t.title}
                  </summary>
                  <p>
                    {t.why}　{t.facts?.join(" · ")}
                  </p>
                  {t.parents.map((n) => (
                    <p key={n}>
                      ← #{n} {w.history.find((e) => e.no === n)?.title || "早期记录"}
                    </p>
                  ))}
                </details>
              ))}
          </section>
        </div>
        <aside>
          {scene === 2 && (
            <section>
              <h2>风车与冷藏</h2>
              <div className="flow">
                {[
                  ["有风", sky(w).wind],
                  ["转动", mill && attr(mill, "rotorSpeed")],
                  ["供电", mill && attr(mill, "power")],
                  ["亮灯", lamp && attr(lamp, "lit")],
                ].map(([name, on]) => (
                  <span key={name} className={on ? "yes" : ""}>
                    {name}
                  </span>
                ))}
              </div>
              <p>
                {fish && visible(fish)
                  ? "鱼的新鲜度 " +
                    num(fish, "fresh") +
                    "% · " +
                    (attr(fish, "chilled") ? "冷藏中" : "没有冷藏")
                  : "鱼已离开"}
              </p>
              <div className="buttons">
                <button className="primary" onClick={() => spin(false)}>
                  吹一次
                </button>
                <button onClick={() => spin(true)}>持续吹风</button>
              </div>
              {mill && (
                <Range
                  label="风车叶片"
                  min={2}
                  max={8}
                  value={num(mill, "blades", 4)}
                  onChange={(v) => change((n) => (one(n, "mill").data.blades = v))}
                />
              )}
              <p>单次维持 3 步。每一环读取上一步的结果。</p>
            </section>
          )}
          {scene === 3 && ball && (
            <section>
              <h2>弹球与路灯</h2>
              <div className="flow">
                <span className={w.contacts?.length ? "yes" : ""}>碰撞</span>
                <span className={lamp && attr(lamp, "lit") ? "yes" : ""}>灯亮</span>
              </div>
              <p>
                水平速度 {num(ball, "vx").toFixed(2)} · 撞击{" "}
                {w.history.filter((t) => t.title === "开始接触").length} 次
              </p>
              <Range
                label="回弹系数"
                min={0}
                max={1}
                step={0.05}
                value={num(ball, "elasticity", 0.55)}
                onChange={(v) => change((n) => (one(n, "ball").data.elasticity = v))}
              />
              <button
                onClick={() => {
                  change((n) => (one(n, "ball").data.vx = 3));
                  run(true);
                }}
              >
                向右发射
              </button>
            </section>
          )}
          {(orders.length > 0 || rules.length > 0) && (
            <section>
              <h2>指令</h2>
              {orders.length === 0 && <p>没有进行中的指令</p>}
              {orders.map((p) => (
                <div className="row" key={p.id}>
                  {p.name} ·{" "}
                  {p.spec.mode === "hold"
                    ? "持续"
                    : p.count
                      ? p.left
                        ? "余 " + p.left + " 步"
                        : "已执行"
                      : "待执行"}
                  <button onClick={() => editProgram({ op: "cancel", id: p.id })}>停止</button>
                </div>
              ))}
              <h2 className="line">法则</h2>
              {rules.map((p) => (
                <div className="row" key={p.id}>
                  <label className="rule">
                    <input
                      type="checkbox"
                      checked={p.on}
                      disabled={p.result === "对象已移除"}
                      onChange={() => editProgram({ op: "toggle", id: p.id, on: !p.on })}
                    />
                    {p.name}
                    <small>{p.on ? p.result : p.result === "对象已移除" ? "对象已移除" : "暂停"}</small>
                  </label>
                  <button
                    aria-label={"移除" + p.name}
                    onClick={() => editProgram({ op: "cancel", id: p.id })}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </section>
          )}
          {a ? (
            <section>
              <div className="row">
                <h2>观察动物</h2>
                <small>{running ? "行动中" : "已暂停"}</small>
              </div>
              <div className="items animals">
                {friends.map((e) => (
                  <button key={e.id} aria-pressed={e === a} onClick={() => select(e.id)}>
                    <Icon type={icon(e)} />
                    {e.name}
                  </button>
                ))}
              </div>
              <div className="focus">
                <h3>
                  {a.name} · {moods[plan.intent] || plan.intent}
                  {plan.goal ? " " + plan.goal.name : ""}
                </h3>
                <p>{plan.why}</p>
              </div>
              <p>
                记忆 {plan.mind.known.filter((q) => q.via === "记忆").length} 条 · 已进食{" "}
                {w.history.filter((t) => t.actors[0] === a.id && t.facts?.[0] === "eat").length} 次
              </p>
              {[
                ["hunger", "饥饿"],
                ["thirst", "口渴"],
                ["energy", "精力"],
                ["fear", "警觉"],
                ["loneliness", "孤独"],
              ].map(([k, label]) => (
                <Range
                  key={k}
                  label={label}
                  value={Math.round(num(a, k))}
                  onChange={(v) => setting(k, v)}
                />
              ))}
              <details>
                <summary>感知与偏好</summary>
                <p>食谱 · {String(a.data.diet || "不限食物种类")}</p>
                <Range
                  label="视野（格）"
                  min={1}
                  max={16}
                  step={0.5}
                  value={num(a, "sight", 2.25) * 2}
                  onChange={(v) => setting("sight", v / 2)}
                />
                <Range
                  label="气味敏感度"
                  min={0}
                  max={4}
                  step={0.1}
                  value={num(a, "smell", 1)}
                  onChange={(v) => setting("smell", v)}
                />
                {Object.keys(foods).map((k) => (
                  <Range
                    key={k}
                    label={title(k)}
                    value={num(a, "likes_" + k, 60)}
                    onChange={(v) => setting("likes_" + k, v)}
                  />
                ))}
              </details>
              <h2 className="line">候选目标</h2>
              {!plan.choices.length && <p>没有发现合适的目标</p>}
              <div className="choices">
                {plan.choices.map((f) => (
                  <div className="row" key={f.id + f.need}>
                    <span>
                      {f.name} · {moods[f.need]}
                      <small>
                        {f.via} {f.steps >= 0 ? f.steps + " 格" : ""}
                      </small>
                    </span>
                    <strong>{f.reject || f.score + " 分"}</strong>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <section>
              <h2>观察动物</h2>
              <p>在地图上放置任意动物，即可查看它的决定。</p>
            </section>
          )}
          <section>
            <RelationEditor world={w} pause={() => run(false)} submit={(name, op) => editProgram(op)} />
          </section>
        </aside>
      </div>
      <footer>
        离线实验 ·
        使用游戏的世界推进逻辑，地图采用简化的二维显示。选择移动工具后可点食物调整属性。重置或换场景会清空本轮改动。
      </footer>
      {results && <Results close={() => report(false)} />}
      {editing && (
        <div className="veil">
          <section className="modal" role="dialog" aria-label="食物属性">
            <div className="row">
              <h2>食物属性</h2>
              <button aria-label="关闭" onClick={() => form(null)}>
                <X />
              </button>
            </div>
            <input
              className="name"
              maxLength={12}
              aria-label="名字"
              value={editing.name}
              onChange={(e) => form({ ...editing, name: e.target.value })}
            />
            {[
              ["fresh", "新鲜度", 100],
              ["nutrition", "营养", 100],
              ["scent", "气味", 12],
              ["decay", "每步损失", 20],
            ].map(([k, name, max]) => (
              <Range
                key={k}
                label={name}
                max={max}
                min={k === "nutrition" ? 1 : 0}
                value={editing.data[k]}
                onChange={(v) => form({ ...editing, data: { ...editing.data, [k]: v } })}
              />
            ))}
            <button
              className="primary"
              onClick={() => {
                change((n) =>
                  Object.assign(one(n, editing.id), editing, { name: editing.name.trim() || "食物" }),
                );
                form(null);
              }}
            >
              保存
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
const playtest = document.body.dataset.scene === "playtest" || location.hash === "#playtest";
createRoot(document.getElementById("root")).render(playtest ? <NightGame playtest /> : <App />);
