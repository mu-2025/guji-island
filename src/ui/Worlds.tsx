import { WorldAccount } from "./WorldAccount";
import island from "./island.webp";
import "./world-account.css";
import { cloudEnabled, returnToWorlds } from "../bridge/save-session";
import { createPortal } from "react-dom";
import { usePanelFocus } from "./usePanelFocus";
import { SettingsButton, SettingsSwitch } from "./primitives/configuration";
import { Button } from "./primitives/functional";
import { StorageSettings } from "./StorageSettings";
import { DictationSetting } from "./DictationOptions";
import { EngineVersion } from "./EngineVersion";
import { VoicePrivacy } from "./VoiceTracks";
import { AISettings } from "./AISettings";
import { QUALITY_MODES } from "../art/quality";
import { QUALITY_LABELS } from "./qualityLabels";
import { lite } from "../edition";
import {
  BookMarked,
  BatteryCharging,
  NotebookPen,
  Archive,
  Pencil,
  House,
  Upload,
  CloudSun,
  Download,
  GitBranch,
  Globe2,
  HardDrive,
  History,
  Sprout,
  Cherry,
  Trees,
  Feather,
  Cog,
  MapPinned,
  Leaf,
  Scan,
  MessageCircle,
  Mic,
  Monitor,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmDelete } from "./primitives/ConfirmDelete";
import type { Game } from "../engine/game";
import { BACKUP_APP } from "../engine/backup";
import { capture, getTake } from "../engine/storage";
import { type Snapshot, stamp } from "../engine/types";
import { Back, Chevron, section } from "./Atlas";
import { Highlight } from "./primitives/Highlight";
export function Time({ g }: { g: Game }) {
  const [active, set] = useState<Snapshot>();
  const [name, rename] = useState("");
  if (active)
    return (
      <>
        <Back text="全部时刻" fire={() => set(undefined)} />
        <h2>{stamp(active.time)}</h2>
        <p>{active.label}</p>
        <div className="paper">
          <b>
            {active.world.entities.length} 件造物 · {active.world.laws.length} 条自创法则
          </b>
          <p>{active.world.history.at(-1)?.title || "最初的世界"}</p>
        </div>
        <p>从此刻分出一个世界。居民的状态和记忆、法则、天气会一起保留。「咕叽记住的事」只留在原来的世界，随时可以回去查看。</p>
        <Button wide variant="pale" onClick={() => g.openOverview(active)}>
          <Scan size={17} />
          俯视这个时刻
        </Button>
        <input
          className="field"
          aria-label="分支名称"
          placeholder={"分支名称"}
          value={name}
          maxLength={30}
          onChange={(e) => rename(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent.stopPropagation();
              e.currentTarget.blur();
            }
          }}
        />
        <Button
          wide
          onClick={() =>
            void g.create(
              name || active.world.name + " · 分支 " + g.metas.length,
              active.world.mode,
              active,
            )
          }
        >
          <GitBranch size={18} />
          进入新分支
        </Button>
      </>
    );
  return (
    <>
      <div className="split action-row">
        <Button onClick={() => g.pin("书签 · " + stamp(g.w.minute))}>
          <BookMarked size={16} />
          保存此刻
        </Button>
        <Button variant="pale" onClick={() => set(capture(g.book, "现在"))}>
          <GitBranch size={16} />
          从现在分支
        </Button>
      </div>
      <p>
        从已保存的时刻开一座新岛，原岛保留。改动前和每天零点自动保存，最近 35 个自动存档可用。
      </p>
      {section("可以重来的时刻")}
      {g.snapshots.map((s) => (
        <button
          key={s.key}
          className="row"
          onClick={() => {
            set(s);
            rename("");
          }}
        >
          <i className="emblem law">
            {s.label.startsWith("书签") ? <BookMarked size={17} /> : <History size={17} />}
          </i>
          <div>
            <b>{stamp(s.time)}</b>
            <small>{s.label}</small>
          </div>
          <Chevron />
        </button>
      ))}
    </>
  );
}

async function saveCopy(g: Game) {
  // A goal points to a local snapshot. Its key and past results stay on this device.
  const book = structuredClone({ ...g.book, unfinished: undefined, goal: undefined });
  const replays = (
    await Promise.all(
      book.world.archive.map(async (item, index) => {
        const take = item.take ? await getTake(item.take) : undefined;
        delete item.take;
        delete item.recording;
        if (take) {
          const { key, roofOn, ...shot } = take;
          return { ...shot, index };
        }
      }),
    )
  ).filter(Boolean);
  const blob = new Blob(
    [
      JSON.stringify(
        {
          app: BACKUP_APP,
          version: [book.world, ...replays.flatMap((r) => (r ? [r.before, r.after] : []))].some(
            (w) =>
              w.programs?.length ||
              w.entities.some(
                (e) =>
                  e.port ||
                  e.mounts ||
                  e.hoist ||
                  e.hunt ||
                  e.mind ||
                  e.data.autonomy ||
                  e.data.body === "dynamic",
              ),
          )
            ? 2
            : 1,
          book,
          replays,
          library: Object.values(g.library).filter((s) => s.source),
        },
        null,
        2,
      ),
    ],
    { type: "application/json" },
  );
  const a = document.createElement("a");
  a.download = book.world.name + "-" + book.world.minute + ".json";
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function Backup({ g }: { g: Game }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="world-backup" id="world-backup">
      <p>
        {g.cloud?.id === g.book.id
          ? "导出可在单机版恢复的副本。"
          : "存档仅保存在此浏览器。换设备或清除数据前，请逐个导出世界。"}
      </p>
      <div className="split">
        <SettingsButton variant="pale" onClick={() => file.current?.click()}>
          <Upload size={16} />
          导入副本
        </SettingsButton>
        <input
          type="file"
          accept=".json"
          ref={file}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void g.importBackup(f);
            e.target.value = "";
          }}
        />
        <SettingsButton
          onClick={() => void saveCopy(g).catch(() => g.toast("无法导出，请检查本机存储。"))}
        >
          <Download size={16} />
          导出
        </SettingsButton>
      </div>
      <p>
        备份包含当前世界、最近对话、回放画面和本机自创物种，不含录音、咕叽记住的事和其他世界的时间线。请只导入自己的备份。
      </p>
    </div>
  );
}

function DeleteWorld({
  g,
  world,
  close,
}: {
  g: Game;
  world: { id: string; title: string; current: boolean };
  close: () => void;
}) {
  return (
    <ConfirmDelete
      title={`删除${world.current ? "当前世界" : "世界"}「${world.title}」？`}
      cancelLabel="取消"
      confirmLabel="删除世界"
      guardOpeningTap
      failure="未能删除，请关闭后检查当前世界再试。"
      onConfirm={async () => {
        if (!(await g.deleteWorld(world.id))) throw Error("World deletion failed");
      }}
      onClose={(deleted) => {
        close();
        if (deleted && !world.current) {
          requestAnimationFrame(() => {
            if (document.activeElement === document.body) {
              document.querySelector<HTMLButtonElement>(".world-tabs [aria-pressed=true]")?.focus();
            }
          });
        }
      }}
    >
      <p><b className="delete-scope">一起删除，无法恢复</b>存档、时间线、快照、时光书签和咕叽记住的事。</p>
      <p>会尝试清理仅这座岛使用的回放和录音。其他世界或快照还在使用的会保留。</p>
      <p><b className="keep-scope">仍会保留</b>其他世界、造物库和法则库。</p>
      <p><b>删除前</b>，如需备份，请先取消{world.current ? "" : "，切换到这座岛"}，从「世界备份」导出。备份不含录音、记忆、快照、时光书签、本岛目标和未完成的创作。</p>
      <p><b>删除后</b>，{world.current ? "打开最近保存的其他世界。没有其他世界就新建一座岛。" : "继续留在当前世界。"}</p>
    </ConfirmDelete>
  );
}

function CloudConflict({ useLatest }: { useLatest: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <p>两台设备的进度不同。可先在「世界备份」导出本机进度，再打开云端版本。</p>
      <SettingsButton
        wide
        variant="pale"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        使用云端版本
      </SettingsButton>
      {createPortal(
        <dialog
          ref={dialog}
          className="repair"
          aria-labelledby="cloud-conflict-title"
          aria-describedby="cloud-conflict-description"
          onCancel={(e) => e.stopPropagation()}
        >
          <div className="repair-heading">
            <h2 id="cloud-conflict-title">使用云端版本？</h2>
          </div>
          <div className="repair-content" id="cloud-conflict-description">
            <p>确认后将返回本机的「我的世界」。从云存档再次进入这座岛时，云端进度将替换本机未同步的更改。</p>
            <p>想保留本机进度，请先取消，再到「世界备份」导出。</p>
          </div>
          <div className="repair-actions">
            <SettingsButton variant="pale" onClick={() => dialog.current?.close()}>
              取消
            </SettingsButton>
            <SettingsButton variant="danger" onClick={useLatest}>
              确认使用
            </SettingsButton>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}

// A held key can otherwise reopen the prompt after cancel restores focus.
function preventRepeat(event: React.KeyboardEvent) {
  if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
}

function WorldList({ g }: { g: Game }) {
  const [editing, edit] = useState(false);
  const [backup, setBackup] = useState(false);
  const backupButton = useRef<HTMLButtonElement>(null);
  const cloud = g.cloud?.id === g.book.id ? g.cloud : undefined;
  const [saving, setSaving] = useState(false);
  async function sync(leave: boolean) {
    if (!cloud || saving) return;
    setSaving(true);
    try {
      if (leave) g.pause();
      await g.persist();
      await cloud.flush();
      if (leave && cloud.saved && !g.unsaved) returnToWorlds();
    } finally {
      setSaving(false);
    }
  }
  const [title, setTitle] = useState(g.w.name);
  const [removing, setRemoving] = useState<{ id: string; title: string; current: boolean }>();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const searchInput = useRef<HTMLInputElement>(null);
  const others = g.metas.filter((m) => m.id !== g.book.id);
  const needle = query.trim().toLowerCase();
  const byName = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title, "zh");
  const shown = others
    .filter((m) => !needle || m.title.toLowerCase().includes(needle))
    .sort((a, b) => (sort === "name" ? byName(a, b) : b.saved - a.saved || byName(a, b)));
  return (
    <>
      <div className="world-dashboard">
        <div className="current-world">
          <div className="split">
            <img className="world-picture" src={island} alt="" />
            <div>
              <b>{g.w.name}</b>
              <small>
                {g.unsaved
                  ? "尚未保存"
                  : g.storing
                    ? "保存中"
                    : (cloud?.status ?? (cloudEnabled ? "本机存档" : "已保存在本机浏览器"))}
              </small>
            </div>
            <button
              className="ghost"
              aria-label="修改世界名称"
              aria-expanded={editing}
              onClick={() => {
                setTitle(g.w.name);
                edit(!editing);
              }}
            >
              <Pencil size={16} />
            </button>
            {!cloud && (
              <button
                className="ghost world-delete"
                onKeyDown={preventRepeat}
                aria-label="删除当前世界"
                data-tip="删除当前世界"
                disabled={g.switching}
                onClick={() => setRemoving({ id: g.book.id, title: g.w.name, current: true })}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
          {editing && (
            <div className="inline">
              <input
                className="field"
                autoFocus
                aria-label="当前世界名称"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.nativeEvent.stopPropagation();
                    edit(false);
                  }
                }}
                maxLength={30}
              />
              <SettingsButton
                disabled={!title.trim() || title === g.w.name}
                onClick={() => {
                  g.rename(title);
                  edit(false);
                  g.toast("已修改世界名称。");
                }}
              >
                改名
              </SettingsButton>
            </div>
          )}
        </div>
        {cloud ? (
          <div className="cloud-save-actions">
            {cloud.conflict ? (
              <CloudConflict key={cloud.id} useLatest={cloud.useLatest} />
            ) : (
              <div className="split">
                <SettingsButton variant="pale" disabled={saving} onClick={() => void sync(false)}>
                  立即同步
                </SettingsButton>
                <SettingsButton disabled={saving} onClick={() => void sync(true)}>
                  保存并返回
                </SettingsButton>
              </div>
            )}
          </div>
        ) : (
          cloudEnabled && !g.cloud && <WorldAccount g={g} />
        )}
        <div className="world-tools">
          <Button variant="pale" onClick={() => g.openOverview()}>
            <Scan size={17} />
            俯视这座岛
          </Button>
          <SettingsButton
            variant="pale"
            aria-expanded={backup}
            aria-controls={backup ? "world-backup" : undefined}
            ref={backupButton}
            onClick={() => {
              setBackup(!backup);
              if (!backup)
                requestAnimationFrame(() => {
                  const el = document.getElementById("world-backup");
                  if (
                    el &&
                    el.getBoundingClientRect().bottom >
                      (el.closest(".shelf-body")?.getBoundingClientRect().bottom ?? innerHeight)
                  ) {
                    backupButton.current?.closest(".world-tools")?.scrollIntoView({ block: "start" });
                  }
                });
            }}
          >
            <Archive size={17} />
            世界备份
            <Chevron />
          </SettingsButton>
        </div>
        {backup && <Backup g={g} />}
      </div>
      {others.length > 0 && (
        <>
          {section("切换世界与分支")}
          <p>切换世界会取消未完成的创作。</p>
          <div className="world-filter">
            <label className="search world-search">
              <Search size={15} aria-hidden />
              <input
                ref={searchInput}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && query) {
                    e.preventDefault();
                    e.stopPropagation();
                    setQuery("");
                  }
                }}
                aria-label="搜索世界与分支"
                placeholder="搜索世界或分支名称"
              />
              {query && (
                <button
                  type="button"
                  className="world-search-clear"
                  aria-label="清除搜索"
                  onClick={() => {
                    setQuery("");
                    searchInput.current?.focus();
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </label>
            <div className="world-sorts" role="group" aria-label="排序世界">
              {(
                [
                  ["recent", "最近保存"],
                  ["name", "名称"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={sort === value}
                  onClick={() => setSort(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {needle && (
            <p
              className={shown.length > 0 ? "world-result" : "world-empty"}
              role="status"
              aria-live="polite"
            >
              {shown.length > 0 ? `找到 ${shown.length} 个世界或分支。` : "没有找到匹配的世界或分支。"}
            </p>
          )}
          {shown.map((m) => (
            <div className="world-row" key={m.id}>
              <button
                className="row"
                data-tip="切换世界"
                disabled={g.switching}
                onClick={() => void g.switchWorld(m.id)}
              >
                <i className="emblem">{m.from ? <GitBranch size={19} /> : <CloudSun size={19} />}</i>
                <div>
                  <b>
                    <Highlight text={m.title} needle={needle} />
                  </b>
                  <small>
                    {stamp(m.time)} · {m.count} 件造物
                  </small>
                  {m.from && <small>来自 {m.from}</small>}
                </div>
                <Chevron />
              </button>
              <button
                type="button"
                className="ghost world-delete"
                onKeyDown={preventRepeat}
                aria-label={"删除世界 " + m.title}
                data-tip="删除世界"
                disabled={g.switching}
                onClick={() => setRemoving({ id: m.id, title: m.title, current: false })}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </>
      )}
      {lite && (!cloud || cloud.conflict) && (
        <button
          className="link world-home"
          onClick={() => {
            if (g.cloud) returnToWorlds();
            else location.hash = "";
          }}
        >
          <House size={16} />
          {g.cloud ? "返回本机小岛" : "返回首页"}
        </button>
      )}
      {removing && <DeleteWorld g={g} world={removing} close={() => setRemoving(undefined)} />}
    </>
  );
}

function NewWorld({ g }: { g: Game }) {
  const [newTitle, name] = useState("");
  return (
    <>
      {section("从头开始")}
      <input
        className="field"
        aria-label="新世界名称"
        placeholder="给新世界起个名字（可选）"
        value={newTitle}
        onChange={(e) => name(e.target.value)}
        maxLength={30}
      />
      <button className="start-world" onClick={() => void g.create(newTitle, "island")}>
        <i className="emblem grove">
          <Leaf />
        </i>
        <div>
          <b>第一座岛</b>
          <small>从有生命的花园开始</small>
        </div>
        <Plus />
      </button>
      <button className="start-world" onClick={() => void g.create(newTitle, "blank")}>
        <i className="emblem law">
          <Sparkles />
        </i>
        <div>
          <b>白色房间</b>
          <small>只有你和咕叽</small>
        </div>
        <Plus />
      </button>
      <button
        className="start-world"
        disabled={g.switching}
        onClick={() => void g.createGarden(newTitle)}
      >
        <i className="emblem grove">
          <Sprout />
        </i>
        <div>
          <b>第一颗果实</b>
          <small>帮饿肚子的团团吃到果实，试试途中给果摊补货</small>
        </div>
        <Plus />
      </button>
      <button
        className="start-world"
        disabled={g.switching}
        onClick={() => void g.createGarden(newTitle, "market")}
      >
        <i className="emblem petals">
          <Cherry />
        </i>
        <div>
          <b>最后一份果实</b>
          <small>走 1 分钟，再给小果摊补 1 份，看看谁会换地方</small>
        </div>
        <Plus />
      </button>
      <button
        className="start-world"
        disabled={g.switching}
        onClick={() => void g.createGarden(newTitle, "orchard")}
      >
        <i className="emblem grove">
          <Trees />
        </i>
        <div>
          <b>明天还有果子吗</b>
          <small>给咕叽和团团留够吃的，也让两株小苗长起来</small>
        </div>
        <Plus />
      </button>
      <button
        className="start-world"
        disabled={g.switching}
        onClick={() => void g.createGarden(newTitle, "wings")}
      >
        <i className="emblem law">
          <Feather />
        </i>
        <div>
          <b>会动的翼片</b>
          <small>同一片翼，装在两只动物和一座小屋上。断电后怎么让它再转起来？</small>
        </div>
        <Plus />
      </button>
      <button
        className="start-world"
        disabled={g.switching}
        onClick={() => void g.createGarden(newTitle, "lift")}
      >
        <i className="emblem grove">
          <Cog />
        </i>
        <div>
          <b>风车吊矿</b>
          <small>3 千克的矿石太重了。怎样把它抬高 2 米，还能省下电池？</small>
        </div>
        <Plus />
      </button>
      <button
        className="start-world"
        disabled={g.switching}
        onClick={() => void g.createGarden(newTitle, "charge")}
      >
        <i className="emblem law">
          <BatteryCharging />
        </i>
        <div>
          <b>最后两份电</b>
          <small>树结果、芋圆充电各要一份。怎样在 27 分钟内让矿石也升到顶？</small>
        </div>
        <Plus />
      </button>
      {section("从已有世界继续")}
      <button className="start-world" onClick={() => g.panel("timeline")}>
        <i className="emblem">
          <GitBranch />
        </i>
        <div>
          <b>时光分支</b>
          <small>选择一个时刻，保留原世界</small>
        </div>
        <Chevron />
      </button>
    </>
  );
}

const pages = [
  { label: "世界", Icon: Globe2 },
  { label: "新建", Icon: Plus },
  { label: "设置", Icon: Settings2 },
] as const;

function MapPreview({ g }: { g: Game }) {
  const map = usePanelFocus();
  return (
    <details className="map-preview">
      <summary>新玩法预告</summary>
      <button ref={map} className="map-link wide" onClick={() => g.panel("map")}>
        <MapPinned size={20} /> 世界地图 <small>尚未开放</small> <Chevron />
      </button>
    </details>
  );
}

export function Worlds({ g }: { g: Game }) {
  const [page, setPage] = useState<(typeof pages)[number]["label"]>("世界");
  return (
    <>
      <div className="options world-tabs" role="group" aria-label="世界管理">
        {pages
          .filter(({ label }) => !g.cloud || label !== "新建")
          .map(({ label, Icon }) => (
            <button
              key={label}
              aria-pressed={page === label}
              onClick={(e) => {
                setPage(label);
                e.currentTarget.closest(".shelf-body")?.scrollTo(0, 0);
              }}
            >
              <Icon size={15} aria-hidden />
              {label}
            </button>
          ))}
      </div>
      {page === "世界" ? (
        <WorldList key={g.book.id} g={g} />
      ) : page === "新建" ? (
        <NewWorld g={g} />
      ) : (
        <div className="worlds-settings">
          <section className="setting-group" aria-labelledby="settings-chat">
            <div className="setting-group-head">
              <i className="setting-group-icon">
                <MessageCircle size={14} aria-hidden />
              </i>
              <h3 id="settings-chat">对话与创作</h3>
            </div>
            <div className="setting-card">
              <SettingsButton className="storage-open" aria-label="咕叽记住的事" onClick={() => g.notes.open()}>
                <NotebookPen size={18} aria-hidden />
                <span className="setting-main">
                  <b>咕叽记住的事</b>
                  <small>只保存在本机这座岛，可更正、暂停或忘掉</small>
                </span>
              </SettingsButton>
              {lite && <AISettings g={g} panel />}
              <div className="setting-row setting-toggle">
                <b>显示中文翻译</b>
                <SettingsSwitch
                  label="显示中文翻译"
                  checked={g.cn}
                  onCheckedChange={g.toggleChinese}
                />
              </div>
            </div>
          </section>
          <section className="setting-group" aria-labelledby="settings-audio">
            <div className="setting-group-head">
              <i className="setting-group-icon">
                <Mic size={14} aria-hidden />
              </i>
              <h3 id="settings-audio">听写与录音</h3>
            </div>
            <div className="setting-card">
              <DictationSetting disabled={g.recording} keep={g.keepDictation} />
              <VoicePrivacy g={g} />
            </div>
          </section>
          <section className="setting-group" aria-labelledby="settings-display">
            <div className="setting-group-head">
              <i className="setting-group-icon">
                <Monitor size={14} aria-hidden />
              </i>
              <h3 id="settings-display">画面</h3>
            </div>
            <div className="setting-card">
              <div className="setting-row setting-row-stack">
                <div className="setting-head">
                  <b>画质</b>
                  <div
                    className="options setting-segment"
                    role="group"
                    aria-label="画质"
                    aria-describedby="quality-hint"
                  >
                    {QUALITY_MODES.map((value) => (
                      <button
                        key={value}
                        aria-pressed={g.quality === value}
                        onClick={() => g.setQuality(value)}
                      >
                        {QUALITY_LABELS[value]}
                      </button>
                    ))}
                  </div>
                </div>
                <p id="quality-hint">
                  自动模式会根据流畅度调整分辨率和阴影。
                </p>
              </div>
              <div className="setting-row">
                <div className="setting-main">
                  <b>性能监测</b>
                  <p id="performance-hint">
                    在左上角显示帧率和造物负载。
                  </p>
                </div>
                <SettingsSwitch
                  label="性能监测"
                  aria-describedby="performance-hint"
                  checked={g.performanceMonitor}
                  onCheckedChange={g.togglePerformance}
                />
              </div>
            </div>
          </section>
          <section className="setting-group" aria-labelledby="settings-data">
            <div className="setting-group-head">
              <i className="setting-group-icon">
                <HardDrive size={14} aria-hidden />
              </i>
              <h3 id="settings-data">本机数据</h3>
            </div>
            <div className="setting-card setting-card-action">
              <StorageSettings g={g} />
            </div>
          </section>
          <EngineVersion />
          {lite && <MapPreview g={g} />}
        </div>
      )}
    </>
  );
}
