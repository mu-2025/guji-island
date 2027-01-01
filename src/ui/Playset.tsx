import { useRef, useState } from "react";
import { Download, PackageOpen, Ship, Undo2, Upload } from "lucide-react";
import type { Playset, Slot } from "../contracts/playset";
import type { Signal } from "../contracts/relations";
import type { Game } from "../engine/game";
import type { World } from "../engine/types";
import { clock, num, one } from "../engine/types";
import { portableChoices, exportPlayset } from "../engine/recipes";
import { parsePlayset, maxBytes, signals } from "../engine/playset-format";
import { choicesFor, previewPlayset, slotLabel, clauseLabel } from "../engine/playsets";
import { Sheet } from "./Sheet";
import { Button } from "./primitives/functional";
import "./playset.css";

const help: Record<Slot, string> = {
  resident: "在「万物」添加或显示一名地面居民。",
  lit: "在「万物」给一件造物添加照明能力。",
  chilled: "在「万物」给一件造物添加冷藏能力。",
  plant: "找一株可见、尚未安装能力的植物。每岛最多种 8 株。",
  supply: "给另一件造物添加水井或资源供给。",
};
const message = (e: unknown) => (e instanceof Error ? e.message : "暂时无法读取这个玩法包。");
function save(p: Playset) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }));
  a.download = "guji-playset-v1.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
function Manifest({ pack: p }: { pack: Playset }) {
  return (
    <div className="pack-note">
      <b>玩法包 v1 · {p.rules.length} 项</b>
      <p>所需对象　{p.slots.map((_, i) => slotLabel(p, i)).join("、")}</p>
      {p.permissions.includes("power") && <p>允许读取触发条件，向本岛设备申请或暂停用电。</p>}
      {p.permissions.includes("crop") && (
        <p>允许消耗本岛原料，替代所选植物的自然结果与授粉。成树也会给附近作物和白天蓄能的电源遮荫。</p>
      )}
      <small>仅在导入的岛上生效。不包含脚本，不联网。</small>
    </div>
  );
}
function Take({ g, receive }: { g: Game; receive: (p: Playset) => void }) {
  const [chosen, check] = useState<string[]>([]);
  const list = portableChoices(g.w);
  let pack: Playset | undefined,
    error = "";
  if (chosen.length)
    try {
      pack = exportPlayset(g.w, chosen);
    } catch (err) {
      error = message(err);
    }
  return (
    <>
      {list.length ? (
        <>
          <p>从「{g.w.name}」选择已启用的照明、冷藏法则或种植配方。</p>
          {list.length > 1 && list.length <= 8 && (
            <Button
              variant="pale"
              onClick={() => check(chosen.length === list.length ? [] : list.map((l) => l.key))}
            >
              {chosen.length === list.length ? "取消全选" : "全选 " + list.length + " 项"}
            </Button>
          )}
          <div className="pack-choices">
            {list.map((l) => (
              <label key={l.key}>
                <input
                  type="checkbox"
                  checked={chosen.includes(l.key)}
                  onChange={(ev) =>
                    check(ev.target.checked ? [...chosen, l.key] : chosen.filter((k) => k !== l.key))
                  }
                />
                {l.label}
              </label>
            ))}
          </div>
          {pack && (
            <>
              <Manifest pack={pack} />
              <ol>
                {pack.rules.map((_, i) => (
                  <li key={i}>{clauseLabel(pack!, i)}</li>
                ))}
              </ol>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <p>文件只带规则和位置编号，去掉岛名、对象名、原话与历史。请只分享你有权分享的玩法。</p>
          <div className="pack-actions">
            <Button disabled={!pack} variant="pale" onClick={() => pack && save(pack)}>
              <Download size={16} />
              保存文件
            </Button>
            <Button disabled={!pack} onClick={() => pack && receive(pack)}>
              <Ship size={16} />
              带到另一座岛
            </Button>
          </div>
        </>
      ) : (
        <>
          <p>这座岛暂时没有能带走的规则。可以先在「法则」设置照明或冷藏，也可以给植物加入跨日种植。</p>
        </>
      )}
      <div className="pack-demo">
        <b>试一趟两岛接力</b>
        <p>
          星灯港有两条法则。天黑且小橙在外时优先点灯，白天优先保鲜。把它们带去萤花湾，看看换了设备还会不会工作。
        </p>
        <Button wide variant="pale" disabled={g.switching} onClick={() => void g.createRelay(false)}>
          新建示范岛 · 星灯港
        </Button>
      </div>
    </>
  );
}
type Preview = ReturnType<typeof previewPlayset>;
function Bind({ g, pack: original, done }: { g: Game; pack: Playset; done: (ids: string[]) => void }) {
  const [pack, set] = useState(() => structuredClone(original));
  const [bindings, bind] = useState<string[]>(() => pack.slots.map(() => ""));
  const [plan, preview] = useState<Preview>();
  const [error, say] = useState("");
  const need = pack.slots.map((role) => choicesFor(g.w, role));
  const missing = need.some((options, i) => !options.some((x) => x.value === bindings[i]));
  const go = (next?: Preview) => {
    preview(next);
    say("");
    ref.current?.closest("dialog")?.scrollTo(0, 0);
  };
  const ref = useRef<HTMLDivElement>(null);
  function submit(p: Preview) {
    try {
      const { ops, label } = p.confirm(g.w, g.library);
      const before = g.w;
      g.apply(label, ops);
      if (g.w === before) throw Error(g.error || "请检查绑定后重试。");
      done([...new Set(ops.map((op) => op.control?.to.split(".")[0] ?? op.id!))]);
    } catch (e) {
      go();
      say(message(e));
    }
  }
  return (
    <div ref={ref}>
      <Manifest pack={pack} />
      {plan ? (
        <>
          <h3>将添加到「{g.w.name}」</h3>
          <ol>
            {plan.lines.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          {plan.sample && (
            <div className="pack-note">
              <b>下一分钟用电预演</b>
              <p>
                所选设备每分钟最多申请 {plan.maxDemand} 份电。{plan.sample}
              </p>
              <p>{plan.forecast.join("，")}</p>
              <small>预演只在副本中计算。没有法则触发时，设备按岛上的默认优先级用电。</small>
            </div>
          )}
          {plan.warnings.map((s) => (
            <p className="pack-warn" key={s}>
              {s}
            </p>
          ))}
          <p>保留原有造物和规则。确认后可整组撤销，播放时开始结算。</p>
          <div className="pack-actions">
            <Button variant="pale" onClick={() => go()}>
              返回调整
            </Button>
            <Button onClick={() => submit(plan)}>确认导入 {plan.lines.length} 项</Button>
          </div>
        </>
      ) : (
        <>
          <h3>在「{g.w.name}」手动指定</h3>
          <p>只列出可用的对象，同名也需确认。缺件时可先关闭面板，补齐后再打开。</p>
          {pack.slots.map((role, i) => (
            <label className="pack-select" key={i}>
              {slotLabel(pack, i)}
              <select
                value={bindings[i]}
                aria-label={slotLabel(pack, i)}
                disabled={!need[i].length}
                onChange={(ev) => {
                  bind(bindings.map((v, k) => (i === k ? ev.target.value : v)));
                  say("");
                }}
              >
                <option value="">{need[i].length ? "请选择" : "暂时缺少"}</option>
                {need[i].map((o) => (
                  <option value={o.value} key={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {!need[i].length && <small>{help[role]}</small>}
            </label>
          ))}
          <details>
            <summary>
              {pack.permissions.includes("power") ? "查看与改写" : "查看"} {pack.rules.length} 项规则
            </summary>
            {pack.rules.map((r, i) => (
              <div key={i} className="pack-clause">
                <b>{slotLabel(pack, r.target)}</b>
                <p>{clauseLabel(pack, i)}</p>
                {r.kind === "power" && (
                  <label className="pack-select">
                    触发条件
                    <select
                      aria-label={"规则 " + (i + 1) + " 的条件"}
                      value={r.when}
                      onChange={(ev) => {
                        const when = ev.target.value as Signal;
                        set({
                          ...pack,
                          rules: pack.rules.map((q, j) => (i === j ? { ...r, when } : q)),
                        });
                        say("");
                      }}
                    >
                      {Object.entries(signals)
                        .filter(
                          ([key]) =>
                            key !== r.unless &&
                            (r.subject === undefined ||
                              ["nightOutside", "outside", "home"].includes(key) ||
                              ["nightOutside", "outside", "home"].includes(r.unless ?? "")),
                        )
                        .map(([k, v]) => (
                          <option value={k} key={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </div>
            ))}
          </details>
          {error && <p role="alert">{error}</p>}
          <Button
            wide
            disabled={missing}
            onClick={() => {
              try {
                go(previewPlayset(g.w, g.library, pack, bindings));
              } catch (e) {
                say(message(e));
              }
            }}
          >
            预览变化与消耗
          </Button>
        </>
      )}
    </div>
  );
}
type Installed = { world: World; ids: string[] };
function Desk({
  g,
  close,
  observe,
}: {
  g: Game;
  close: () => void;
  observe: (value: Installed) => void;
}) {
  const [take, mode] = useState(!g.playset);
  const [arrived, receive] = useState(false);
  const [installed, finish] = useState<Installed>();
  const [error, say] = useState("");
  const [loading, busy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [version, refresh] = useState(0);
  const desk = useRef<HTMLDivElement>(null);
  const change = (out: boolean) => {
    say("");
    receive(false);
    mode(out);
    desk.current?.closest("dialog")?.scrollTo(0, 0);
  };
  const accept = (p: Playset, move: boolean) => {
    g.playset = p;
    g.notify();
    change(false);
    receive(move);
    refresh(version + 1);
  };
  async function read(file: File) {
    say("");
    busy(true);
    try {
      if (file.size > maxBytes) throw Error("文件过大。请选择小于等于 16 KB 的玩法包。");
      const pack = parsePlayset(await file.text());
      if (desk.current?.isConnected) accept(pack, false);
    } catch (e) {
      say(message(e));
    } finally {
      busy(false);
    }
  }
  return (
    <Sheet title="跨岛玩法包" close={close}>
      <div className="playset" ref={desk}>
        {installed ? (
          <>
            <div role="status" className="pack-note">
              <b>已整组加入当前世界</b>
              <p>此刻没有扣库存。播放后可以观察用电和收成，或在「万物」查看各自的变化。</p>
            </div>
            <div className="pack-actions">
              <Button
                variant="pale"
                disabled={installed.world !== g.w || !!g.speed}
                onClick={() => {
                  if (installed.world === g.w && !g.speed) g.undo();
                }}
              >
                <Undo2 size={16} />
                撤销整包
              </Button>
              <Button
                onClick={() => {
                  observe(installed);
                  close();
                  g.play(1);
                }}
              >
                播放并观察
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="options" role="group" aria-label="玩法包操作">
              <button type="button" aria-pressed={take} disabled={loading} onClick={() => change(true)}>
                带走规则
              </button>
              <button
                type="button"
                aria-pressed={!take}
                disabled={loading}
                onClick={() => change(false)}
              >
                接到这座岛
              </button>
            </div>
            {take ? (
              <Take g={g} receive={(p) => accept(p, true)} />
            ) : (
              <>
                <div className="pack-actions">
                  <input
                    type="file"
                    ref={input}
                    aria-label="选择玩法包"
                    hidden
                    accept=".json,application/json"
                    onChange={(ev) => {
                      const file = ev.target.files?.[0];
                      ev.target.value = "";
                      if (file) void read(file);
                    }}
                  />
                  <Button disabled={loading} variant="pale" onClick={() => input.current?.click()}>
                    <Upload size={16} />
                    {loading ? "正在检查文件" : "打开文件"}
                  </Button>
                  {g.playset && (
                    <Button
                      disabled={loading}
                      variant="pale"
                      onClick={() => {
                        g.playset = undefined;
                        g.notify();
                        change(false);
                      }}
                    >
                      清空暂存
                    </Button>
                  )}
                </div>
                {error && (
                  <p role="alert">
                    {error}
                    {g.playset ? " 暂存包未更改，请重新打开面板后使用。" : ""}
                  </p>
                )}
                {!loading &&
                  !error &&
                  g.playset &&
                  (arrived ? (
                    <div className="pack-demo">
                      <b>已暂存 {g.playset.rules.length} 项</b>
                      <p>
                        仅在本次打开游戏时保留。切换世界后，在「法则 →
                        跨岛玩法包」继续，或新建萤花湾来试。
                      </p>
                      <div className="pack-actions">
                        <Button
                          variant="pale"
                          onClick={() => {
                            close();
                            g.panel("worlds");
                          }}
                        >
                          选择已有世界
                        </Button>
                        <Button disabled={g.switching} onClick={() => void g.createRelay(true)}>
                          新建接收岛 · 萤花湾
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Bind
                      key={version}
                      g={g}
                      pack={g.playset}
                      done={(ids) => {
                        finish({ world: g.w, ids });
                        desk.current?.closest("dialog")?.scrollTo(0, 0);
                      }}
                    />
                  ))}
                {!g.playset && (
                  <p>
                    从本机打开玩法包 JSON
                    文件，或先在另一座岛选择「带走规则」。不会上传文件。完整世界备份请到「我的世界」里导入。
                  </p>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
export function PlaysetButton({ g }: { g: Game }) {
  const [open, show] = useState(false);
  const [observed, watch] = useState<Installed>();
  return (
    <>
      <Button
        wide
        variant="pale"
        className="pack-open"
        disabled={g.switching || !!g.active || !!g.queue.length || g.recording || g.repair.running}
        onClick={() => {
          g.pause();
          show(true);
        }}
      >
        <PackageOpen size={17} />
        跨岛玩法包{g.playset ? " · 暂存 " + g.playset.rules.length + " 项" : ""}
      </Button>
      {observed?.world === g.w && (
        <div className="paper playset-watch">
          <b>本次导入 · {clock(g.w.minute)}</b>
          {observed.ids.map((id) => {
            const e = one(g.w, id);
            if (!e?.port) return null;
            const wire = e.port.profile.wire;
            const active =
              g.w.programs?.some((t) => t.on && t.won && t.spec.to === id + "." + wire) ||
              (wire &&
                g.w.laws.some(
                  (l) => l.on && l.layers?.some((c) => c.id === id && c.values[wire] !== undefined),
                ));
            return (
              <p key={id}>
                {e.name} ·{" "}
                {wire === "lit"
                  ? e.fx.lit
                    ? "照明中"
                    : "未照明"
                  : wire === "chilled"
                    ? (e.fx.chilled ? "冷藏中" : "未冷藏") +
                      (num(e, "servings")
                        ? " · 鲜度 " + Math.round(num(e, "fresh", 100)) + "%"
                        : " · 空箱")
                    : "果实 " + num(e, "fruit") + " · 种子 " + num(e, "seeds")}
                {wire && <small> · {active ? "按法则" : "按默认配电"}</small>}
              </p>
            );
          })}
          <Button variant="pale" wide onClick={() => (g.speed ? g.pause() : g.play())}>
            {g.speed ? "暂停观察" : "继续观察"}
          </Button>
        </div>
      )}
      {open && <Desk key={g.book.id} g={g} close={() => show(false)} observe={watch} />}
    </>
  );
}
