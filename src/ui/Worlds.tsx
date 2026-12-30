import { StorageSettings } from "./StorageSettings";
import { EngineVersion } from "./EngineVersion";
import { VoicePrivacy } from "./VoiceTracks";
import { AISettings } from "./AISettings";
import { lite } from "../edition";
import {
  BookMarked,
  Archive,
  Pencil,
  House,
  Upload,
  CloudSun,
  Download,
  GitBranch,
  History,
  Leaf,
  MapPinned,
  Plus,
  Sparkles,
} from "lucide-react";
import { useRef, useState } from "react";
import type { Game } from "../engine/game";
import { BACKUP_APP } from "../engine/backup";
import { capture, getTake } from "../engine/storage";
import { type Snapshot, stamp } from "../engine/types";
import { Back, Chevron, section } from "./Atlas";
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
            {active.world.entities.length} 个实体 · {active.world.laws.length} 条自创法则
          </b>
          <p>{active.world.history.at(-1)?.title || "最初的世界"}</p>
        </div>
        <p>从此刻分出一个世界。居民的状态、法则、记忆和天气都会一起保留。原来的世界可以随时再回去。</p>
        <input
          className="field"
          placeholder={"分支名称"}
          value={name}
          maxLength={30}
          onChange={(e) => rename(e.target.value)}
        />
        <button
          className="action wide"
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
        </button>
      </>
    );
  return (
    <>
      <div className="split action-row">
        <button className="action" onClick={() => g.pin("书签 · " + stamp(g.w.minute))}>
          <BookMarked size={16} />
          保存此刻
        </button>
        <button className="action pale" onClick={() => set(capture(g.book, "现在"))}>
          <GitBranch size={16} />
          从现在分支
        </button>
      </div>
      <p>
        可以从任意已保存的时刻开始一条新的时间线。改动之前和每天零点会自动留存，最近 35 个自动存档可用。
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
  const book = structuredClone({ ...g.book, unfinished: undefined });
  const replays = (
    await Promise.all(
      book.world.archive.map(async (item, index) => {
        const take = item.take ? await getTake(item.take) : undefined;
        delete item.take;
        delete item.recording;
        if (take) {
          const { key, ...shot } = take;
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
              w.entities.some((e) => e.mind || e.data.autonomy || e.data.body === "dynamic"),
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
    <details className="world-backup">
      <summary data-tip="导入或导出">
        <Archive size={17} />
        世界备份
        <Chevron />
      </summary>
      <p>存档仅保存在此浏览器。换设备或清除数据前，请逐个导出世界。</p>
      <div className="split">
        <button className="action pale" onClick={() => file.current?.click()}>
          <Upload size={16} />
          导入副本
        </button>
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
        <button
          className="action"
          onClick={() => void saveCopy(g).catch(() => g.toast("无法导出，请检查本机存储。"))}
        >
          <Download size={16} />
          导出
        </button>
      </div>
      <p>
        备份包含当前世界、最近对话、回放画面和本机自创物种，不含录音和其他世界的时间线。请只导入自己的备份。
      </p>
    </details>
  );
}

function WorldList({ g }: { g: Game }) {
  const [editing, edit] = useState(false);
  const [title, setTitle] = useState(g.w.name);
  const others = g.metas.filter((m) => m.id !== g.book.id);
  return (
    <>
      <div className="current-world">
        <div className="split">
          <i className="emblem grove">
            <Leaf size={20} />
          </i>
          <div>
            <b>{g.w.name}</b>
            <small>{g.unsaved ? "尚未保存" : g.storing ? "保存中" : "已保存在本机浏览器"}</small>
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
        </div>
        {editing && (
          <div className="inline">
            <input
              className="field"
              autoFocus
              aria-label="当前世界名称"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={30}
            />
            <button
              className="action"
              disabled={!title.trim() || title === g.w.name}
              onClick={() => {
                g.rename(title);
                edit(false);
                g.toast("已修改世界名称。");
              }}
            >
              改名
            </button>
          </div>
        )}
      </div>
      <Backup g={g} />
      {others.length > 0 && (
        <>
          {section("切换世界与分支")}
          <p>切换世界会取消未完成的创作。</p>
          {others.map((m) => (
            <button
              className="row"
              key={m.id}
              data-tip="切换世界"
              disabled={g.switching}
              onClick={() => void g.switchWorld(m.id)}
            >
              <i className="emblem">{m.from ? <GitBranch size={19} /> : <CloudSun size={19} />}</i>
              <div>
                <b>{m.title}</b>
                <small>
                  {stamp(m.time)} · {m.count} 个实体
                </small>
                {m.from && <small>来自 {m.from}</small>}
              </div>
              <Chevron />
            </button>
          ))}
        </>
      )}
      {lite && (
        <>
          <button className="map-link wide" onClick={() => g.panel("map")}>
            <MapPinned size={20} /> 世界地图 <small>即将开放</small> <Chevron />
          </button>
          <button
            className="link world-home"
            onClick={() => {
              location.hash = "";
            }}
          >
            <House size={16} />
            返回首页
          </button>
        </>
      )}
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

export function Worlds({ g }: { g: Game }) {
  const [page, setPage] = useState("世界");
  return (
    <>
      <div className="options world-tabs" role="group" aria-label="世界管理">
        {["世界", "新建", "设置"].map((label) => (
          <button
            key={label}
            aria-pressed={page === label}
            onClick={(e) => {
              setPage(label);
              e.currentTarget.closest(".shelf-body")?.scrollTo(0, 0);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {page === "世界" ? (
        <WorldList g={g} />
      ) : page === "新建" ? (
        <NewWorld g={g} />
      ) : (
        <>
          <EngineVersion />
          {section("画面")}
          <div className="split world-translation">
            <b>画质</b>
          </div>
          <div className="options" role="group" aria-label="画质" aria-describedby="quality-hint">
            {(
              [
                ["auto", "自动"],
                ["high", "高"],
                ["low", "低"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                aria-pressed={g.quality === value}
                onClick={() => g.setQuality(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <p id="quality-hint">
            自动模式在持续卡顿时降低分辨率与阴影精度，帧率恢复后再尝试恢复；高画质保留完整分辨率与实时阴影，低画质适合较旧设备。
          </p>
          <div className="split world-translation">
            <b>性能监测</b>
            <button
              className="switch"
              role="switch"
              aria-label="性能监测"
              aria-describedby="performance-hint"
              aria-checked={g.performanceMonitor}
              onClick={g.togglePerformance}
            >
              <i />
            </button>
          </div>
          <p id="performance-hint">
            在左上角显示帧率和造物负载。内存仅为浏览器估算的 JS 堆用量，部分浏览器不提供。
          </p>
          {section("对话与创作")}
          <div className="split world-translation">
            <b>显示中文翻译</b>
            <button
              className="switch"
              role="switch"
              aria-label="显示中文翻译"
              aria-checked={g.cn}
              onClick={g.toggleChinese}
            >
              <i />
            </button>
          </div>
          {lite ? <AISettings g={g} panel /> : <VoicePrivacy g={g} />}
          {section("本机数据")}
          <StorageSettings g={g} />
        </>
      )}
    </>
  );
}
