import { cloudEnabled, returnToWorlds } from "./bridge/save-session";
import { Button } from "./ui/primitives/functional";
import { PerformanceMonitor } from "./ui/PerformanceMonitor";
import { IslandAudio } from "./ui/Sound";
import { Home } from "./ui/Home";
import { restoreConnection } from "./bridge/browserAI";
import { silence } from "./bridge/reader";
import "./ui/theme.css";
import { lite } from "./edition";
import { LiteHelp } from "./ui/Lite";
import { WorldMap } from "./ui/WorldMap";
import { Overview } from "./ui/Overview";
import { ArrowLeft, Pause, Sunrise, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { Game, type Tab, type Task } from "./engine/game";
import { lock } from "./engine/storage";
import { clock } from "./engine/types";
import { installLayoutMode } from "./layout-mode";
import { Species } from "./ui/Collection";
import { Atlas, Detail } from "./ui/Atlas";
import { Help, Laws } from "./ui/Book";
import { Events, TracePanel } from "./ui/Chronicle";
import { English } from "./ui/Learning";
import "./ui/learning.css";
import { Composer } from "./ui/Composer";
import { Repair } from "./ui/Repair";
import "./ui/repair.css";
import { Tooltip } from "./ui/Tooltip";
// An open island must still replay after a deployment removes the old asset URLs.
import Film from "./ui/Film";
import { CaptureDialog, type CaptureTab } from "./ui/Capture";
import { shortcutTabs } from "./ui/shortcuts";
import { Btn, labels, Scene, Tools, Top, ViewTools } from "./ui/controls";
import "./ui/panel.css";
import "./ui/small.css";
import "./ui/interaction.css";
import "./ui/chat.css";
import { Climate } from "./ui/Weather";
import { Time, Worlds } from "./ui/Worlds";
import "./ui/home.css";
import "./ui/ai-settings.css";
installLayoutMode();
const g = new Game();
const panels = {
  objects: Atlas,
  english: English,
  laws: Laws,
  events: Events,
  trace: TracePanel,
  detail: Detail,
  timeline: Time,
  worlds: Worlds,
  sky: Climate,
  help: lite ? LiteHelp : Help,
  species: Species,
};
function Panel({ tab }: { tab: Exclude<Tab, "map" | "log" | "overview"> }) {
  const Body = panels[tab];
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pane.current) pane.current.scrollTop = 0;
  }, [tab, g.event, g.selected, g.lessonTab]);
  return (
    <aside inert={g.hidden} className={"shelf shell tab-" + tab} aria-label={labels[tab]}>
      <div className="pane-head">
        {tab === "species" && (
          <Btn label="返回岛上万物" icon={ArrowLeft} fire={() => g.panel("objects")} cls="ghost" />
        )}
        <h2>{labels[tab]}</h2>
        <Btn label="收起侧栏" icon={X} fire={() => g.panel()} cls="fold" />
      </div>
      <div className="shelf-body" ref={pane}>
        <Body key={tab === "detail" ? g.selected : tab} g={g} />
      </div>
    </aside>
  );
}
function ConfirmRemoval({ job }: { job: Task }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const removal = job.removal!;
  const cancel = () => g.cancel(job);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="repair"
      ref={dialog}
      aria-labelledby="removal-title"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
          cancel();
      }}
    >
      <div className="repair-heading">
        <h2 id="removal-title">确认移除这些内容？</h2>
      </div>
      <div className="repair-content">
        <b>{removal.names.join("、")}</b>
        <p>移除和本次创作会一起生效。如果创作失败，原来的内容会保留。</p>
      </div>
      <div className="repair-actions">
        <Button variant="pale" onClick={cancel}>
          保留并取消
        </Button>
        <Button onClick={removal.proceed}>
          移除并继续
        </Button>
      </div>
    </dialog>
  );
}
function App() {
  useSyncExternalStore(g.subscribe, g.value);
  // The narrow layout hides its launcher while an aside is open. Restore focus
  // only after it becomes visible again, without stealing focus from the composer.
  const keyboardPanel = useRef<string | undefined>(undefined);
  const panelTrigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (g.tab) {
      // The map preview opens from My Worlds and closes directly to the island.
      const origin = g.tab === "map" ? "worlds" : g.tab;
      const launcher = document.querySelector<HTMLButtonElement>(`.playfield [data-panel="${origin}"]`);
      if (keyboardPanel.current === g.tab && launcher &&
          !document.activeElement?.matches("input, textarea, select, [contenteditable=true]")) {
        document.querySelector<HTMLButtonElement>(".pane-head .fold")?.focus({ preventScroll: true });
      }
      keyboardPanel.current = undefined;
      if (launcher || ["log", "overview", "map"].includes(g.tab)) panelTrigger.current = launcher;
      return;
    }
    keyboardPanel.current = undefined;
    const launcher = panelTrigger.current;
    panelTrigger.current = null;
    if (launcher?.isConnected && !launcher.disabled && document.activeElement === document.body &&
        !g.hidden && !g.moving && !g.reel && !g.switching) {
      launcher.focus({ preventScroll: true });
    }
  }, [g.tab]);
  const [editing, setEditing] = useState(false);
  const [capture, setCapture] = useState<{
    source: HTMLCanvasElement;
    tab: CaptureTab;
  }>();
  const openCapture = useCallback((tab: CaptureTab = "photo") => {
    if (g.recording || g.switching || g.arriving) return;
    if (document.querySelector(".capture-recording")) return;
    const canvas = g.stage?.gl.domElement;
    if (!canvas) return g.toast("画面还没有准备好，请稍候再试。");
    setCapture({ source: canvas, tab });
  }, []);
  const takePhoto = useCallback(() => openCapture("photo"), [openCapture]);
  const openClip = useCallback(() => openCapture("clip"), [openCapture]);
  const canEdit =
    !g.hidden &&
    !g.switching &&
    !g.reel &&
    !g.moving &&
    !g.tab &&
    !g.repair.issue &&
    !g.replyTo &&
    !g.notes.selected &&
    !g.recording;
  useLayoutEffect(() => {
    if (!canEdit) setEditing(false);
  }, [canEdit]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const open = document.querySelector("dialog[open]");
      const recordingClip = !!open?.classList.contains("capture-recording");
      if (open && !recordingClip) return;
      if (recordingClip && e.key === "Escape") return;
      if (g.status !== "ready") return;
      if (g.tab === "map" || g.repair.issue || g.reel || g.active?.removal) return;
      if (g.dragging) {
        if (e.key === "Escape") {
          e.preventDefault();
          g.stage?.drag.cancel();
        }
        return;
      }
      if (e.key === "Escape") {
        if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
        const active = e.target;
        if (
          active instanceof HTMLElement &&
          active.closest(".shelf") &&
          (active.isContentEditable ||
            (active instanceof HTMLSelectElement && !active.disabled) ||
            ((active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
              !active.readOnly &&
              !active.disabled))
        ) {
          e.preventDefault();
          active.blur();
          return;
        }
        if (g.hidden) {
          g.hidden = false;
          g.notify();
          return;
        }
        if (g.error) g.dismiss();
        else if (g.tab || g.moving) g.panel();
        else if (editing) setEditing(false);
        else if (g.notes.selected) g.notes.exit();
        else if (g.replyTo) g.cancelReply();
        else if (g.follow.houses.length) g.follow.cancelHouse();
        else g.select();
        g.notify();
        return;
      }
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable) ||
        e.isComposing
      )
        return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "z") {
          e.preventDefault();
          if (e.shiftKey) g.redo();
          else g.undo();
          return;
        }
        if (k === "y" && !e.shiftKey) {
          e.preventDefault();
          g.redo();
          return;
        }
      }
      const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
      if (plain) {
        if (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "_") {
          if (g.stage) {
            e.preventDefault();
            if (e.key === "+" || e.key === "=") g.stage.zoom(1.3);
            else g.stage.zoom(0.77);
          }
          return;
        }
        if (!e.repeat) {
          if (e.key === "?") {
            e.preventDefault();
            if (g.hidden) {
              g.hidden = false;
              g.notify();
            }
            keyboardPanel.current = "help";
            g.panel(g.tab === "help" ? undefined : "help");
            return;
          }
          const k = e.key.toLowerCase();
          if (k === "h") {
            if (g.stage) {
              e.preventDefault();
              g.stage.home();
            }
            return;
          }
          if (k === "e") {
            if (g.recording || g.switching || g.moving || g.replyTo) return;
            e.preventDefault();
            if (g.hidden) {
              g.hidden = false;
              g.notify();
            }
            if (!editing) {
              g.panel();
              g.toast("拖动物体或名字平移，拖 ↕ 调高度。");
            }
            setEditing(!editing);
            return;
          }
          if (k === "p") {
            if (g.recording || g.switching || g.arriving) return;
            e.preventDefault();
            takePhoto();
            return;
          }
          if (k === "v") {
            if (g.recording || g.switching || g.arriving) return;
            e.preventDefault();
            openClip();
            return;
          }
          const tab = shortcutTabs[k as keyof typeof shortcutTabs];
          if (tab) {
            e.preventDefault();
            if (g.hidden) {
              g.hidden = false;
              g.notify();
            }
            keyboardPanel.current = tab;
            g.panel(tab);
            return;
          }
        }
      }
      if (
        plain &&
        e.code === "Space" &&
        !(target instanceof Element && target.closest("button, summary, select, a"))
      ) {
        e.preventDefault();
        if (g.speed) g.pause();
        else g.play();
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [editing, takePhoto, openClip]);
  if (g.status !== "ready")
    return (
      <div className="landing">
        <img src="/guji.png" alt="" />
        <h1>咕叽岛·造物计划</h1>
        <p>
          {g.status === "locked"
            ? "这个世界在另一个标签页运行。请回到那里，或关闭它后刷新此页。"
            : g.error || "正在唤醒世界…"}
        </p>
        {g.cloud && g.status !== "loading" && <Button onClick={returnToWorlds}>返回我的世界</Button>}
        {g.status !== "loading" && <Button onClick={() => location.reload()}>重新打开</Button>}
      </div>
    );
  return (
    <main
      className={
        (g.tab && g.tab !== "map" && g.tab !== "log" && g.tab !== "overview" ? "inspecting " : "") +
        (g.moving ? "placing " : "") +
        (g.dragging ? "dragging " : "") +
        (g.hidden ? "clean" : "")
      }
    >
      <Scene g={g} editing={editing && canEdit} />
      <IslandAudio g={g} />
      <Tooltip />
      <div
        className="playfield"
        onClickCapture={(event) => {
          const button = (event.target as Element).closest<HTMLElement>("[data-panel]");
          keyboardPanel.current = event.detail === 0 ? button?.dataset.panel : undefined;
        }}
      >
        {g.performanceMonitor &&
          !g.hidden &&
          !g.arriving &&
          !g.reel &&
          g.tab !== "map" &&
          g.tab !== "overview" && <PerformanceMonitor key={g.book.id} g={g} />}
        <ViewTools g={g} onCapture={takePhoto} />
        {!g.hidden && (
          <>
            <Top g={g} />
            <Tools
              g={g}
              editing={editing}
              toggleEdit={() => {
                if (!editing) {
                  g.panel();
                  g.toast("拖动物体或名字平移，拖 ↕ 调高度。");
                }
                setEditing(!editing);
              }}
            />
            <Composer g={g} />
            {g.stepTo > 0 && (
              <button className="toast jump" onClick={g.pause}>
                <Sunrise size={17} />
                正在推演到明早 · {clock(g.w.minute)}
                <Pause size={16} />
              </button>
            )}
          </>
        )}
      </div>
      {!lite && g.repair.issue && <Repair g={g} />}
      {g.active?.removal && <ConfirmRemoval job={g.active} />}
      {capture && (
        <CaptureDialog
          g={g}
          source={capture.source}
          initialTab={capture.tab}
          close={() => setCapture(undefined)}
        />
      )}
      {g.reel && <Film g={g} line={g.reel} />}
      {g.tab &&
        g.tab !== "log" &&
        (g.tab === "overview" ? (
          <Overview g={g} />
        ) : g.tab === "map" ? (
          lite && <WorldMap g={g} />
        ) : (
          <Panel key={g.tab} tab={g.tab} />
        ))}
    </main>
  );
}
const root = createRoot(document.getElementById("root")!);
let started = false;
function renderRoute() {
  g.atHome = lite && location.hash !== "#play";
  if (g.atHome) {
    if (started) {
      silence();
      if (g.status === "ready") {
        g.leaveReplies();
        g.panel();
        g.hidden = false;
        void g.persist();
      }
    }
    root.render(<Home g={g} />);
    return;
  }
  g.arriving = lite;
  g.initialScene = "loading";
  root.render(<App />);
  if (started) return;
  started = true;
  lock((ok) => {
    if (ok)
      void g.begin().then(() => {
        if (
          cloudEnabled &&
          !g.cloud &&
          g.status === "ready" &&
          new URLSearchParams(location.search).has("worlds")
        ) {
          const url = new URL(location.href);
          url.searchParams.delete("worlds");
          history.replaceState(null, "", url);
          g.panel("worlds");
        }
      });
    else {
      g.status = "locked";
      g.notify();
    }
  });
}
if (lite) {
  const start = async () => {
    await restoreConnection();
    window.addEventListener("hashchange", renderRoute);
    renderRoute();
  };
  void start();
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && !started) void restoreConnection();
  });
} else renderRoute();
