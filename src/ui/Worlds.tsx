import { StorageSettings } from "./StorageSettings";
import { AISettings } from "./AISettings";
import { lite } from "../edition";
import {
  BookMarked,
  Check,
  CloudSun,
  Download,
  GitBranch,
  HelpCircle,
  History,
  Leaf,
  MapPinned,
  Plus,
  Sparkles,
} from "lucide-react";
import { useRef, useState } from "react";
import type { Game } from "../engine/game";
import { BACKUP_APP } from "../engine/backup";
import { capture } from "../engine/storage";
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
import { VoicePrivacy } from "./VoiceTracks";
import { getTake } from "../engine/storage";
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
          version: 1,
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
export function Worlds({ g }: { g: Game }) {
  const file = useRef<HTMLInputElement>(null);
  const [newTitle, name] = useState("");
  const [title, setTitle] = useState(g.w.name);
  return (
    <>
      <div className="split">
        <small>{g.unsaved ? "尚未保存" : g.storing ? "保存中" : "已保存在本机浏览器"}</small>
        <button className="link" onClick={() => file.current?.click()}>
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
          className="link"
          onClick={() => void saveCopy(g).catch(() => g.toast("无法导出，请检查本机存储。"))}
        >
          <Download size={14} />
          导出
        </button>
      </div>
      {section("当前世界")}
      <div className="inline">
        <input
          className="field"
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
            g.toast("已修改世界名称。");
          }}
        >
          改名
        </button>
      </div>
      {lite ? (
        <>
          <div className="world-links">
            <button
              className="link"
              onClick={() => {
                location.hash = "";
              }}
            >
              返回首页
            </button>
            <AISettings g={g} home />
          </div>
          <button className="map-link wide" onClick={() => g.panel("map")}>
            <MapPinned size={20} /> 世界地图 <small>即将开放</small> <Chevron />
          </button>
          <p>世界只保存在当前浏览器。换设备、换网址或清除网站数据前，请逐个导出想保留的世界。</p>
        </>
      ) : (
        <VoicePrivacy g={g} />
      )}
      <StorageSettings g={g} />
      {section("新世界")}
      <input
        className="field"
        placeholder="给它起个名字（可选）"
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
      {section("世界与分支")}
      {g.metas.map((m) => (
        <button
          className="row"
          key={m.id}
          disabled={g.book.id === m.id}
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
          {m.id === g.book.id ? <Check size={18} /> : <Chevron />}
        </button>
      ))}
      <p>
        切换世界会取消未完成的创作。导出包含本世界、最近的对话、回放画面数据和本机自创物种，不含其他世界的时间线。请只导入自己的备份。
      </p>
      <button className="link" onClick={() => g.panel("help")}>
        <HelpCircle size={15} />
        游玩指南
      </button>
    </>
  );
}
