import { onLightning } from "../audio/mix";
import { SoundButton } from "./Sound";
import { lite } from "../edition";
import {
  type LucideIcon,
  MoveVertical,
  LockKeyhole,
  BookOpen,
  ChevronRight,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Focus,
  Footprints,
  HelpCircle,
  History,
  MessageCircle,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  Redo2,
  Maximize,
  Minimize,
  Sparkles,
  Sprout,
  Sun,
  Undo2,
} from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { Stage } from "../art/stage";
import { type Game, type Tab } from "../engine/game";
import { lift, MAX_LIFT } from "../engine/position";
import { clock, dayNo, isNight, one, sky, movable, cap } from "../engine/types";
export const labels: Record<Tab, string> = {
  map: "世界地图",
  objects: "岛上万物",
  laws: "世界法典",
  events: "世界足迹",
  timeline: "时光分支",
  detail: "查看实体",
  species: "造物库",
  log: "和咕叽的对话",
  worlds: "我的世界",
  sky: "时间与天气",
  help: "游玩指南",
  english: lite ? "英语指令" : "英语助手",
  trace: "事件的来龙去脉",
};
export function Btn({
  icon: Icon,
  label,
  fire,
  cls = "",
  off = false,
  children,
  pressed,
  tip,
  size = 20,
}: {
  icon: LucideIcon;
  label: string;
  fire: () => void;
  cls?: string;
  off?: boolean;
  children?: ReactNode;
  pressed?: boolean;
  tip?: string;
  size?: number;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-tip={tip || label}
      className={"tool " + cls}
      disabled={off}
      onClick={fire}
      aria-pressed={pressed}
    >
      <Icon size={size} />
      {children}
    </button>
  );
}
export function Weather({ g, size = 26 }: { g: Game; size?: number }) {
  const air = sky(g.w),
    dark = isNight(g.w.minute);
  const Icon = {
    clear: dark ? Moon : Sun,
    rain: CloudRain,
    fog: CloudFog,
    storm: CloudLightning,
    snow: CloudSnow,
  }[air.weather];
  return (
    <i className={"weather-icon " + (air.weather === "clear" && dark ? "moon" : air.weather)}>
      <Icon size={size} />
    </i>
  );
}
export function Scene({ g }: { g: Game }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    pin = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    let stage: Stage | undefined;
    try {
      stage = new Stage(canvas.current!, {
        world: () => g.w,
        onLightning,
        waitingForSound: () => g.arriving,
        onFirstScene: lite
          ? (complete) => {
              g.initialScene = complete ? "ready" : "missing";
              g.notify();
            }
          : undefined,
        onSlow: () => {
          if (g.note || g.error || g.hidden || g.switching || g.repair.notice) return false;
          g.toast("画面持续卡顿。你可以继续创造，或在「万物」里移除不需要的造物。");
          return true;
        },
        catalog: () => g.library,
        selected: () => g.selected,
        highlight: () => g.highlighted?.id,
        speed: () => (g.tab === "map" || g.repair.running || g.dragging ? 0 : g.speed),
        allowDrag: () => !g.moving && !g.recording && !g.switching && !g.repair.issue,
        onDrag: g.dragState,
        onDrop: g.place,
        hint: g.toast,
        onError: (msg, id, frame) => (id ? g.repair.artFailure(id, msg, frame) : g.warn(msg)),
        onTap: (id, point) => {
          // Keep the current panel and exit control in place while the HUD is hidden.
          if (!g.hidden || g.moving) g.tap(id, point);
          else if (id) g.touch(id);
        },
        onInspect: (id) => {
          if (!g.hidden) g.select(id);
        },
        project(p) {
          const el = pin.current;
          if (!el) return;
          if (!p) {
            el.hidden = true;
            return;
          }
          const active = !!g.dragging;
          const w = canvas.current!.clientWidth,
            h = canvas.current!.clientHeight;
          el.hidden = !active && (p.x < 12 || p.x > w - 12 || p.y < 54);
          const readout = el.querySelector("output");
          if (readout)
            readout.textContent =
              g.dragging?.axis === "height" ? "离地 " + p.lift.toFixed(2) : "松开放置";
          const xp = cap(p.x, 72, w - 72),
            yp = active ? cap(p.y, Math.min(h * 0.42, 105), h - 14) : p.y;
          el.style.transform =
            "translate3d(" + xp.toFixed(1) + "px," + (yp - 8).toFixed(1) + "px,0) translate(-50%,-100%)";
        },
      });
      g.stage = stage;
    } catch (e) {
      g.initialScene = "failed";
      g.warn("无法打开 3D 画面，请在开启硬件加速的浏览器中刷新。" + String(e));
    }
    return () => {
      stage?.dispose();
      g.stage = undefined;
    };
  }, [g]);
  const e = one(g.w, g.selected),
    hot = g.highlighted;
  return (
    <div className="scene">
      <canvas aria-label="三维世界，拖动物体移动，拖空白处旋转，滚轮缩放，点击查看" ref={canvas} />
      {!g.hidden && (
        <div ref={pin} className={"pin " + (g.tab === "detail" ? "picked" : "")} hidden>
          {e ? (
            <div className="object-tag">
              <button
                className="tag-name"
                aria-label={"查看 " + e.name}
                data-tip={movable(e) ? "拖动平移" : "查看 " + e.name}
                onPointerDown={(ev) => {
                  if (!ev.isPrimary || ev.button !== 0) return;
                  ev.currentTarget.setPointerCapture(ev.pointerId);
                  g.stage?.drag.handle(ev.nativeEvent, e.id, "ground");
                }}
                onClick={(ev) => {
                  if (!ev.detail) g.select(e.id);
                }}
              >
                {!movable(e) && <LockKeyhole size={13} />}
                {g.dragging ? <output /> : <b>{e.name}</b>}
              </button>
              {movable(e) && !g.moving && (
                <button
                  type="button"
                  className="lift-grip"
                  aria-label={"拖动调节高度 " + e.name}
                  data-tip="拖动调节高度"
                  onPointerDown={(ev) => {
                    if (!ev.isPrimary || ev.button !== 0) return;
                    ev.currentTarget.setPointerCapture(ev.pointerId);
                    g.stage?.drag.handle(ev.nativeEvent, e.id, "height");
                  }}
                  onClick={(ev) => {
                    if (!ev.detail) g.select(e.id);
                  }}
                  onKeyDown={(ev) => {
                    if (!["ArrowUp", "ArrowDown"].includes(ev.key)) return;
                    ev.preventDefault();
                    ev.stopPropagation();
                    g.place({
                      op: "place",
                      id: e.id,
                      height: cap(lift(g.w, e) + (ev.key === "ArrowUp" ? 0.25 : -0.25), 0, MAX_LIFT),
                    });
                  }}
                >
                  <MoveVertical size={17} />
                </button>
              )}
            </div>
          ) : hot ? (
            <button
              className="moment"
              aria-label={"查看 " + hot.name + " 的足迹"}
              data-tip="查看足迹"
              onClick={() => g.seen(hot.no)}
            >
              {hot.source === "law" ? <Sparkles size={14} /> : <Footprints size={14} />}
              {hot.name}
              <ChevronRight size={13} />
            </button>
          ) : (
            g.w.minute - g.w.intro < 65 && <span className="guji-label">咕叽</span>
          )}
        </div>
      )}
    </div>
  );
}
export function Top({ g }: { g: Game }) {
  const w = g.w;
  return (
    <header>
      <button
        className="brand shell"
        onClick={() => g.panel(g.tab === "worlds" ? undefined : "worlds")}
        aria-expanded={g.tab === "worlds"}
        aria-label="我的世界"
      >
        <span className="crest">
          <img src="/icon.png" alt="" />
        </span>
        <span className="brand-title">
          <b>咕叽岛</b>
          <span>{w.name}</span>
        </span>
      </button>
      <div className="clock shell">
        <button
          type="button"
          aria-label="时间与天气"
          onClick={() => g.panel(g.tab === "sky" ? undefined : "sky")}
          className="conditions"
        >
          <Weather g={g} />
          <span>
            <span>第 {dayNo(w.minute)} 天</span>
            <b>{clock(w.minute)}</b>
          </span>
        </button>
        <span className="divider" />
        <Btn
          icon={g.speed ? Pause : Play}
          label={g.speed ? "暂停" : "播放"}
          fire={() => (g.speed ? g.pause() : g.play())}
          cls="playback"
          size={16}
        />
        {[1, 5, 20].map((n) => (
          <button
            key={n}
            className="rate"
            aria-label={n + " 倍速"}
            aria-pressed={g.speed === n && !g.stepTo}
            onClick={() => g.play(n)}
          >
            {n}
            <small>×</small>
          </button>
        ))}
      </div>
      <div className="actions shell">
        <SoundButton />
        <Btn
          icon={MessageCircle}
          label="对话记录"
          pressed={g.tab === "log"}
          fire={() => g.panel(g.tab === "log" ? undefined : "log")}
        />
        <Btn
          icon={HelpCircle}
          label="游玩指南"
          fire={() => g.panel(g.tab === "help" ? undefined : "help")}
          pressed={g.tab === "help"}
          size={22}
        />
      </div>
    </header>
  );
}
export function Tools({ g }: { g: Game }) {
  const tools: [Tab, string, LucideIcon][] = [
    ["objects", "万物", Sprout],
    ["laws", "法则", BookOpen],
    ["events", "足迹", Footprints],
    ["timeline", "时光", History],
  ];
  return (
    <nav className="rail shell" aria-label="世界工具">
      {tools.map(([key, label, Icon]) => {
        const on =
          g.tab === key ||
          (key === "objects" && (g.tab === "detail" || g.tab === "species")) ||
          (key === "events" && g.tab === "trace");
        return (
          <Btn
            key={key}
            icon={Icon}
            label={label}
            tip={labels[key]}
            size={23}
            pressed={on}
            cls={key}
            fire={() => g.panel(on ? undefined : key)}
          >
            {label}
            {key === "laws" && g.w.laws.length > 0 && <i className="dot" />}
          </Btn>
        );
      })}
    </nav>
  );
}

export function ViewTools({ g }: { g: Game }) {
  return (
    <>
      <Btn
        icon={g.hidden ? Minimize : Maximize}
        label={g.hidden ? "退出沉浸模式" : "沉浸模式"}
        cls="shell immerse"
        off={g.recording}
        fire={() => {
          g.hidden = !g.hidden;
          g.notify();
        }}
      />
      {!g.hidden && (
        <div className="views shell" role="group" aria-label="编辑与视角">
          <Btn icon={Undo2} label="撤销" fire={g.undo} off={!g.history.length} />
          <Btn icon={Redo2} label="重做" fire={g.redo} off={!g.future.length} />
          <span className="divider" />
          <Btn icon={Minus} label="缩小" fire={() => g.stage?.zoom(0.77)} />
          <Btn icon={Plus} label="放大" fire={() => g.stage?.zoom(1.3)} />
          <Btn icon={Focus} label="回到全景" fire={() => g.stage?.home()} />
        </div>
      )}
    </>
  );
}
