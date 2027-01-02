import { visibleTrace } from "./law-text";
import { Button, Switch } from "./primitives/functional";
import { ModelHealth } from "./ModelHealth";
import { AbilityEditor } from "./AbilityEditor";
import { Orchard } from "./Orchard";
import { ResidentGoal } from "./ResidentGoal";
import { Observation } from "./Overview";
import { WingEditor } from "./WingEditor";
import { LiftEditor } from "./LiftEditor";
import { canCarry, motors } from "../engine/living/hoist";
import { semanticView } from "../engine/living/semantics";
import { refit, refitOffer } from "../engine/living/refit";
import { travelMode } from "../engine/living/groups";
import { lite } from "../edition";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Cat,
  ChevronRight,
  Cloud,
  Component,
  Diamond,
  Eye,
  EyeOff,
  Feather,
  Flower2,
  Focus,
  Scan,
  House,
  LandPlot,
  Leaf,
  Minus,
  MousePointer2,
  Move,
  LockKeyhole,
  LockKeyholeOpen,
  MoveVertical,
  Plus,
  Rabbit,
  Search,
  Shapes,
  Trash2,
  TreeDeciduous,
  Waves,
  Wrench,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { type Game } from "../engine/game";
import { collection, designs } from "../collection";
import { capacity, mood, native } from "../engine/library";
import { lift, MAX_LIFT } from "../engine/position";
import {
  attr,
  one,
  size,
  stamp,
  visible,
  movable,
  cap,
  type Entity,
  type Scalar,
  type World,
} from "../engine/types";
import { Btn } from "./controls";
export const Chevron = () => <ChevronRight size={17} className="chevron" />;
export const section = (s: string, rest?: ReactNode) => (
  <div className="subhead">
    <h3>{s}</h3>
    {rest}
  </div>
);
export const gotoInput = (g: Game, draft: string, item?: World["archive"][number]) => {
  if (g.notes.selected && draft === g.draft) draft = "";
  g.notes.reset();
  g.follow.clear();
  if (item && g.replyTo) {
    g.cancelReply();
    draft = g.draft;
  }
  g.replyTo = item ? g.quote(item) : undefined;
  if (item) {
    g.selected = one(g.w, g.replyTo?.selected)?.id;
    g.rehearsal = "";
    g.dismiss();
  }
  g.panel();
  g.draftText(draft);
  requestAnimationFrame(() => {
    const node = document.querySelector<HTMLTextAreaElement>(".compose textarea");
    // Do not collapse an active selection when the player is already replacing the example.
    if (node && node !== document.activeElement && g.draft === draft) {
      node.focus();
      node.setSelectionRange(node.value.length, node.value.length);
    }
  });
};
export function Emblem({ kind }: { kind: string }) {
  const Logo =
    (
      {
        guji: Cat,
        grove: TreeDeciduous,
        petals: Flower2,
        mushroom: Leaf,
        sprite: Feather,
        puff: Rabbit,
        cottage: House,
        gem: Diamond,
        rock: Shapes,
        cloud: Cloud,
        isle: LandPlot,
        pool: Waves,
      } as any
    )[kind] || Component;
  return (
    <i className={"emblem " + kind}>
      {kind === "guji" ? <img src="/guji.png" alt="" /> : <Logo size={21} />}
    </i>
  );
}
export function Back({ text, fire }: { text: string; fire: () => void }) {
  return (
    <button className="back" onClick={fire}>
      <ArrowLeft size={15} />
      {text}
    </button>
  );
}
export const roles = {
  companion: "伙伴",
  walker: "居民",
  wing: "传粉者",
  plant: "植物",
  shelter: "住所",
  object: "造物",
};
export function Card({ g, e }: { g: Game; e: Entity }) {
  const s = g.library[e.visual ?? e.kind];
  return (
    <div className="entity-line">
      <button className="row" onClick={() => g.select(e.id, true)}>
        <Emblem kind={e.kind} />
        <div>
          <b>
            {!movable(e) && <LockKeyhole size={13} aria-label="位置已锁定" />}
            {e.name}
          </b>
          <small>
            {s.title}
            {designs.has(e.visual ?? e.kind) ? " · 内置" : !native[e.visual ?? e.kind] && " · 自定义"}
            {e.role === "object" || e.role === "shelter" ? "" : " · " + mood(e)}
          </small>
        </div>
      </button>
      <Btn
        icon={visible(e) ? Eye : EyeOff}
        label={(visible(e) ? "隐藏" : "显示") + e.name}
        cls="ghost"
        size={17}
        fire={() =>
          g.apply(e.name + (visible(e) ? " 暂时隐身" : " 重新出现"), [
            { op: "change", id: e.id, data: { visible: !visible(e) } },
          ])
        }
      />
    </div>
  );
}
export function Capacity({ g }: { g: Game }) {
  const { total, maxTotal, custom, maxCustom } = capacity(g.w);
  return (
    <div className="island-capacity">
      <details>
        <summary>岛上 {total} 件 · 查看容量</summary>
        总数 {total}/{maxTotal} · 内置和自创 {custom}/{maxCustom}
      </details>
      {custom >= maxCustom ? (
        <div>造物名额已满。移除一件内置或自创造物才能再添一件，隐藏仍占名额。</div>
      ) : total >= maxTotal ? (
        <div>物体总数已满。移除一个才能再添一个，隐藏仍占名额。</div>
      ) : null}
    </div>
  );
}
export function Atlas({ g }: { g: Game }) {
  const [find, query] = useState("");
  const [all, filter] = useState("all");
  const list = g.w.entities.filter((e) =>
    [g.library[e.visual ?? e.kind].title, e.name, e.kind, ...g.library[e.visual ?? e.kind].tags]
      .join(" ")
      .toLowerCase()
      .includes(find.toLowerCase()),
  );
  const items = list.filter(
    (e) =>
      all === "all" ||
      (all === "living" && ["companion", "walker", "wing"].includes(e.role)) ||
      (all === "plants" && e.role === "plant") ||
      (all === "other" && ["object", "shelter"].includes(e.role)),
  );
  const ordered = items
    .slice()
    .sort((a, b) => +(b.id === "guji") - +(a.id === "guji") || b.born - a.born);
  return (
    <>
      <Button wide onClick={() => g.panel("species")}>
        <Shapes size={19} />
        从造物库添加{" "}
        <small>
          {collection.length +
            Object.keys(g.library).filter((k) => k !== "guji" && !designs.has(k)).length}{" "}
          种
        </small>
        <Chevron />
      </Button>
      <Capacity g={g} />
      <ModelHealth g={g} />
      <label className="search">
        <Search size={15} />
        <input placeholder="按名称或物种查找" value={find} onChange={(e) => query(e.target.value)} />
      </label>
      <div className="options">
        {[
          ["all", "全部"],
          ["living", "居民"],
          ["plants", "植物"],
          ["other", "其他"],
        ].map(([k, t]) => (
          <button key={k} aria-pressed={k === all} onClick={() => filter(k)}>
            {t}
          </button>
        ))}
      </div>
      <div className="list">
        {ordered.map((e) => (
          <Card key={e.id} g={g} e={e} />
        ))}
      </div>
      {!ordered.length && (
        <p className="quiet">{lite ? "还没找到，去造物库看看吧。" : "还没找到。你可以用英语创造它。"}</p>
      )}
    </>
  );
}
const prop: Record<string, string> = {
  parent: "花粉来源",
  generation: "世代",
  vigor: "生机",
  lastMeal: "上次进食",
  growth: "生长",
  energy: "精力",
  hunger: "饥饿",
  joy: "心情",
  fruit: "果实",
  seeds: "授粉次数",
  nectar: "花蜜",
  pollen: "花粉",
  y: "离地",
  speed: "速度",
  size: "大小",
  glow: "光亮",
  friend: "最近探访",
  lastFlower: "上一株植物",
  ripe: "成熟进度",
  action: "动作",
  visible: "可见",
  still: "停驻",
  tint: "染色",
  spin: "转速",
  bounce: "起伏",
  color: "颜色",
  locomotion: "移动方式",
  habitat: "活动范围",
  finColor: "鱼鳍颜色",
  wingColor: "翅膀颜色",
  beakColor: "喙的颜色",
};
function display(key: string, v: Scalar) {
  if (key === "habitat" && v === "water") return "水域";
  if (key === "habitat" && v === "air") return "空中";
  if (key === "locomotion" && v === "swim") return "游泳";
  if (key === "locomotion" && v === "fly") return "飞行";
  if (typeof v === "boolean") return v ? "是" : "否";
  if (typeof v === "string") return v;
  if (key === "hunger") return String(Math.ceil(v));
  return ["growth", "nectar"].includes(key)
    ? Math.round(v * 100) + "%"
    : (["energy", "joy", "vigor"].includes(key)
        ? Math.round(v)
        : Math.round(v * 1000) / 1000
      ).toString();
}
const offerLabels = new Map(
  Object.entries({
    water: "水源",
    shelter: "庇护",
    rest: "休息",
    heat: "热源",
    social: "陪伴",
    danger: "危险",
    power: "电力",
    supply: "供能",
    lend: "水桶",
    pump: "打水",
    irrigate: "浇水",
    ripen: "结果",
    feed: "采果",
    serve: "现成果实",
    transfer: "提供资源",
    cooling: "冷藏",
    light: "照明",
    food: "食物",
    food_fruit: "果实",
    food_plant: "植物",
  }),
);
export function Detail({ g }: { g: Game }) {
  const e = one(g.w, g.selected);
  const [remove, setRemove] = useState(false);
  if (!e) return <Back text="返回万物" fire={() => g.panel("objects")} />;
  const { offered } = semanticView(e);
  const s = g.library[e.visual ?? e.kind],
    phases = g.w.laws.filter((l) => l.affected.includes(e.id));
  const offer = refitOffer(g.w, g.library, e);
  const mode = travelMode(e.data);
  const peers =
    mode && e.data.groupId
      ? g.w.entities.filter(
          (q) => q.data.groupId === e.data.groupId && visible(q) && travelMode(q.data) === mode,
        ).length
      : 0;
  const events = g.w.history
    .filter((i) => i.actors.includes(e.id))
    .slice(-5)
    .reverse();
  const d = { ...e.data, ...e.fx };
  const free = movable(e),
    height = lift(g.w, e);
  const raise = (h: number) =>
    g.place({ op: "place", id: e.id, height: cap(Math.round(h * 100) / 100, 0, MAX_LIFT) });
  const apply = (k: string, v: Scalar) =>
    g.apply(
      e.name +
        " · " +
        (prop[k] || k) +
        " " +
        (k === "size" ? Math.round(Number(v) * 100) + "%" : display(k, v)),
      [{ op: "change", id: e.id, data: { [k]: v } }],
    );

  return (
    <>
      <Back text="岛上万物" fire={() => g.panel("objects")} />
      <div className="profile">
        <Emblem kind={e.kind} />
        <div>
          <h3>{e.name}</h3>
          <small>
            {s.title} · {mode === "swim" ? "水中伙伴" : mode === "fly" ? "空中伙伴" : roles[e.role]}
          </small>
        </div>
        <Btn icon={Focus} label={"定位 " + e.name} cls="ghost" fire={() => g.stage?.focus(e.id)} />
        {visible(e) && (
          <Btn icon={Scan} label={"俯视 " + e.name} cls="ghost" fire={() => g.openOverview()} />
        )}
      </div>
      <div className="pills">
        <span>{mood(e)}</span>
        {e.focus && (
          <span>
            {e.action === "exchange" ? "刚才" : "目标"} · {one(g.w, e.focus)?.name}
          </span>
        )}
        {!visible(e) && <span>已隐身</span>}
        {e.origin && <span>来自 {one(g.w, e.origin)?.name || e.origin}</span>}
      </div>
      <Button wide onClick={() => gotoInput(g, g.draft)}>
        <AudioLines size={17} />
        对它下指令
        <ArrowRight size={16} />
      </Button>
      {s.source && <ModelHealth g={g} id={e.id} />}
      {g.fromOverview && visible(e) && <Observation g={g} e={e} />}
      {e.hoist && <LiftEditor g={g} e={e} />}
      {e.mounts?.parts.length ? <WingEditor g={g} e={e} /> : null}
      {e.port?.profile.mission && <ResidentGoal g={g} e={e} />}
      {e.port?.plot && <Orchard key={e.port.binding} g={g} e={e} />}
      {offer && (
        <div className="paper">
          <b>{offer.plan === "fins" ? "这批小鱼用了陆地动物的身体" : "这批飞鸟用了陆地动物的身体"}</b>
          <p>
            可以在本机换上{offer.plan === "fins" ? "鱼鳍和尾鳍" : "翅膀"}
            ，把同批伙伴聚在一起。保留名字和颜色，可撤销。
          </p>
          <Button
            wide
            disabled={!!g.active || !!g.queue.length || g.switching || g.repair.running}
            onClick={() => {
              try {
                const work = refit(g.w, g.library, e);
                g.panel();
                g.enqueue(work.cn, undefined, false, work);
              } catch (error) {
                g.toast(error instanceof Error ? error.message : "暂时无法调整这批造物。");
              }
            }}
          >
            <Wrench size={17} />
            {offer.plan === "fins" ? "改成游鱼" : "改成飞鸟"} · {offer.members.length}{" "}
            {offer.plan === "fins" ? "条" : "只"}
          </Button>
        </div>
      )}
      {peers > 1 && (
        <Button
          wide
          variant="pale"
          onClick={() => {
            g.panel();
            g.stage?.focus(e.id);
          }}
        >
          <Focus size={16} />
          {s.tags.includes("fins")
            ? "跟随鱼群"
            : s.tags.includes("wings")
              ? "跟随鸟群"
              : "跟随同伴"} · {peers} {s.tags.includes("fins") ? "条" : "只"}
        </Button>
      )}
      {offered.size > 0 && (
        <p>
          可提供 · {[...offered].map((t) => offerLabels.get(t) ?? t.replace(/^food_/, "")).join(" / ")}
        </p>
      )}
      {e.role === "walker" && (
        <div className="paper">
          <div className="split">
            <b>自主决策</b>
            <Switch
              label="自主决策"
              checked={!!e.data.autonomy}
              onCheckedChange={(on) =>
                g.apply("自主决策", [{ op: "change", id: e.id, data: { autonomy: on } }])
              }
            />
          </div>
          {e.data.autonomy && (
            <p>
              {e.mind?.why || "播放时间后开始观察"} · 记住 {e.mind?.known.length || 0} 条线索
            </p>
          )}
        </div>
      )}
      <AbilityEditor key={e.id} e={e} g={g} />
      {!e.mounts?.parts.length && visible(e) && <WingEditor g={g} e={e} />}
      {!e.hoist && canCarry(e) && visible(e) && motors(g.w).some((m) => m.id !== e.id) && (
        <LiftEditor g={g} e={e} />
      )}
      {!g.fromOverview && visible(e) && <Observation g={g} e={e} />}
      <div className="options">
        <button
          disabled={!free}
          data-tip={free ? "点选放置" : "请先解锁"}
          onClick={() => {
            g.panel();
            g.selected = e.id;
            g.moving = true;
            g.notify();
          }}
        >
          <Move size={15} />
          点选放置
        </button>
        <button data-tip="轻触" onClick={() => g.touch(e.id)}>
          <MousePointer2 size={15} />
          轻触
        </button>
        <button data-tip={visible(e) ? "隐藏" : "显示"} onClick={() => apply("visible", !visible(e))}>
          {visible(e) ? <EyeOff size={15} /> : <Eye size={15} />}
          {visible(e) ? "隐藏" : "显示"}
        </button>
      </div>
      <div className="position-settings">
        <div className="split">
          <b>{free ? "位置未锁定" : "位置已锁定"}</b>
          <button
            className={"lock-toggle " + (free ? "" : "on")}
            aria-label={free ? "锁定位置" : "解锁位置"}
            aria-pressed={!free}
            onClick={() =>
              g.apply(e.name + (free ? " · 锁定位置" : " · 解锁位置"), [
                { op: "mobility", id: e.id, movable: !free },
              ])
            }
          >
            {free ? <LockKeyholeOpen size={15} /> : <LockKeyhole size={15} />}
            {free ? "锁定" : "解锁"}
          </button>
        </div>
        {free ? (
          <>
            <div className="property lift-controls">
              <b>
                <MoveVertical size={15} />
                离地高度
              </b>
              <div className="line-controls">
                <Btn
                  icon={Minus}
                  label="降低高度"
                  size={15}
                  off={height <= 0}
                  fire={() => raise(height - 0.25)}
                />
                <button
                  className="reset-lift"
                  data-tip="回到地面"
                  aria-label="回到地面"
                  onClick={() => raise(0)}
                  disabled={height === 0}
                >
                  {height.toFixed(2)}
                </button>
                <Btn
                  icon={Plus}
                  label="升高高度"
                  size={15}
                  off={height >= MAX_LIFT}
                  fire={() => raise(height + 0.25)}
                />
              </div>
            </div>
            <p>点「编辑」可拖动位置和高度。</p>
          </>
        ) : (
          <p>已固定在原地，法则也不能移动它。</p>
        )}
      </div>
      <div className="property">
        <b>大小</b>
        <div className="line-controls">
          <Btn
            icon={Minus}
            label="变小"
            size={15}
            fire={() => apply("size", Math.max(0.12, size(e) / 1.18))}
          />
          <span>{Math.round(100 * size(e))}%</span>
          <Btn icon={Plus} label="变大" size={15} fire={() => apply("size", size(e) * 1.18)} />
        </div>
      </div>
      <div className="property">
        <b>色彩</b>
        <div className="colors">
          {["#ff7757", "#f7c640", "#8ed760", "#72cdc9", "#60a0ff", "#cb98ed", "#fff4da"].map((h) => (
            <button
              key={h}
              style={{ background: h }}
              data-tip={h}
              aria-label={"改色 " + h}
              aria-pressed={attr(e, "color") === h || attr(e, "tint") === h}
              onClick={() =>
                apply(
                  e.data.color != null || ["guji", "gem", "rock"].includes(e.kind) ? "color" : "tint",
                  h,
                )
              }
            />
          ))}
        </div>
      </div>
      {!lite && s.source && (
        <button className="link repair-detail" onClick={() => g.repair.target("art", e.id)}>
          <Wrench size={14} />
          造型或动画效果不对？
        </button>
      )}
      {section("此刻的状态", <small>{clockLabel(e)}</small>)}
      <dl className="values">
        {Object.entries(d)
          .filter(
            ([k]) =>
              ![
                "color",
                "size",
                "yaw",
                "visible",
                "y",
                "altitude",
                "movable",
                "groupId",
                "beatPhase",
              ].includes(k) &&
              !(
                mode &&
                ["energy", "hunger", "growth", "nectar", "fruit", "autonomy", "longBody"].includes(k)
              ),
          )
          .map(([k, v]) => (
            <div key={k}>
              <dt>{k === "seeds" && e.port?.plot ? "待发芽的种子" : prop[k] || k}</dt>
              <dd className={e.fx[k] !== undefined ? "active-text" : ""}>
                {k === "lastFlower" ? one(g.w, String(v))?.name || v : display(k, v)}
              </dd>
            </div>
          ))}
      </dl>
      <details className="model-health">
        <summary>位置坐标</summary>
        X {e.x.toFixed(1)}　Z {e.z.toFixed(1)}
      </details>
      {phases.length > 0 && (
        <>
          {section("影响过它的法则")}
          {phases.map((l) => (
            <button className="row" key={l.id} onClick={() => g.panel("laws")}>
              <b>{l.title}</b>
              <Chevron />
            </button>
          ))}
        </>
      )}
      {events.length > 0 && section("发生过的事")}
      {events.map((item) => (
        <button className="row" key={item.no} onClick={() => g.seen(item.no)}>
          <div>
            <b>{visibleTrace(g.w,item).title}</b>
            <small>{stamp(item.time)}</small>
          </div>
          <Chevron />
        </button>
      ))}
      {e.id !== "guji" && (
        <button
          className="danger"
          onClick={() => {
            if (remove) {
              g.apply("移除 " + e.name, [{ op: "remove", id: e.id }]);
              g.panel("objects");
            } else setRemove(true);
          }}
        >
          <Trash2 size={14} />
          {remove ? "再按一次确认移除" : "移出这个世界"}
        </button>
      )}
    </>
  );
}
const clockLabel = (e: Entity) => stamp(e.born) + " 出现";
