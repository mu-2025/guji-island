import { RelationEditor } from "./RelationEditor";
import { Programs } from "./Programs";
import { lite } from "../edition";
import { ArrowRight, BookOpen, Footprints, Feather, Pencil, Trash2, Wrench } from "lucide-react";
import { explain } from "../repair/explain";
import { StudyEntry } from "./Learning";
import { useState } from "react";
import { blank } from "../bridge/protocol";
import type { Game } from "../engine/game";
import { hints, MAX_CUSTOM, seasons } from "../engine/library";
import type { Recipe } from "../engine/types";
import { clock, MAX_OBJECTS, one } from "../engine/types";
import { gotoInput, section } from "./Atlas";
import { Shortcuts } from "./ShortcutHelp";
function Toggle({ on, label, toggle }: { on: boolean; label: string; toggle: () => void }) {
  return (
    <button role="switch" aria-label={label} aria-checked={on} onClick={toggle} className="switch">
      <i />
    </button>
  );
}
function Rebind({ g, entry: r }: { g: Game; entry: Recipe }) {
  const [map, choose] = useState<Record<string, string>>({});
  const names = r.slots.map((s) => map[s.id] || "");
  const ok = names.every(Boolean) && new Set(names).size === names.length;
  function load() {
    const work = blank("I brought this rule into our world.", "已复用「" + r.title + "」");
    work.uses = [{ key: r.key, id: r.key + "_" + Date.now().toString(36), bind: map }];
    g.enqueue("Use saved law: " + r.en, undefined, false, work);
  }
  return (
    <details className="paper">
      <summary>{r.title}</summary>
      <p>{r.en}</p>
      {r.slots.map((slot) => (
        <label className="binding" key={slot.id}>
          {slot.name}
          <select
            value={map[slot.id] || ""}
            onChange={(event) => choose({ ...map, [slot.id]: event.target.value })}
          >
            <option value="">选择{g.library[slot.kind]?.title}</option>
            {g.w.entities
              .filter((e) => e.kind === slot.kind)
              .map((e) => (
                <option value={e.id} key={e.id}>
                  {e.name}
                </option>
              ))}
          </select>
        </label>
      ))}
      {r.needs.length > 0 && <p>涉及 {r.needs.map((k) => g.library[k]?.title || k).join("、")}</p>}
      <button
        className="action wide"
        disabled={!ok || (g.w.laws.some((l) => l.code === r.code) && !r.slots.length)}
        onClick={load}
      >
        应用到当前世界
      </button>
    </details>
  );
}
export function Laws({ g }: { g: Game }) {
  const [rm, remove] = useState("");
  return (
    <>
      {lite ? (
        <button className="action wide" onClick={() => g.panel("species")}>
          打开造物库 <ArrowRight size={17} />
        </button>
      ) : (
        <button className="action wide" onClick={() => gotoInput(g, "")}>
          <Feather size={17} />
          用英语写下法则
          <ArrowRight size={17} />
        </button>
      )}
      <RelationEditor world={g.w} submit={(label, op) => g.apply(label, [op])} />
      <Programs g={g} laws />
      {section("你制定的法则", <small>{g.w.laws.length} 条</small>)}
      {!g.w.laws.length &&
        !g.w.programs?.some((p) => p.kind === "relate") &&
        (lite ? (
          <p>在造物库切换到「组合」，添加后就能在这里管理它的法则。</p>
        ) : (
          <div className="paper">
            <b>你希望什么事情反复发生？</b>
            <p>
              说出条件和变化。可以用 <em>Whenever…</em> 开始，也可以完全按自己的方式说。
            </p>
          </div>
        ))}
      {g.w.laws
        .slice()
        .reverse()
        .map((l) => (
          <div className="paper" key={l.id}>
            <div className="split">
              <b>{l.title}</b>
              <Toggle
                label={l.title}
                on={l.on}
                toggle={() =>
                  g.apply((l.on ? "暂停" : "启用") + " · " + l.title, [
                    { op: "enable", id: l.id, on: !l.on },
                  ])
                }
              />
            </div>
            <p lang="en">{l.en}</p>
            {l.warning && <p className="warn-text">{explain(l.warning)}</p>}
            <button
              className="link"
              onClick={() => {
                const fired = g.w.history.findLast((x) => x.rule === l.id && x.source === "law");
                if (fired) g.seen(fired.no);
                else g.toast("最近还没有触发记录。");
              }}
            >
              {!l.on ? "已暂停" : l.active.length ? "生效中" : "等待条件"} · 触发 {l.count} 次{" "}
              {l.last != null ? " · " + clock(l.last) : ""}
            </button>
            <div className="pills">
              {l.affected.map((id) => {
                const e = one(g.w, id);
                return e ? (
                  <button key={id} onClick={() => g.select(id, true)}>
                    {e.name}
                  </button>
                ) : null;
              })}
            </div>
            <div className="split">
              {!lite && (
                <>
                  {" "}
                  <button
                    className="link"
                    onClick={() => gotoInput(g, "Change the rule “" + l.en + "” so that ")}
                  >
                    <Pencil size={13} />
                    改写
                  </button>
                  <button className="link" onClick={() => g.repair.target("law", l.id)}>
                    <Wrench size={13} />
                    {l.warning ? "修复" : "效果不对？"}
                  </button>
                </>
              )}
              <button
                className="link danger"
                onClick={() => {
                  if (rm !== l.id) remove(l.id);
                  else {
                    g.apply("移除法则 · " + l.title, [{ op: "forget", id: l.id }]);
                    remove("");
                  }
                }}
              >
                <Trash2 size={13} />
                {rm === l.id ? "确认移除" : "移除"}
              </button>
            </div>
            <details>
              <summary>原话与运行逻辑</summary>
              <p>{l.request}</p>
              <pre>{l.code}</pre>
            </details>
          </div>
        ))}
      {g.recipes.length > 0 && (
        <>
          {section("已学会的法则", <small>{g.recipes.length} 条</small>)}
          <p>在这个世界重新指定对象。只要物种匹配，就可以在本地复用。</p>
          {g.recipes
            .slice()
            .reverse()
            .map((r) => (
              <Rebind g={g} entry={r} key={r.key} />
            ))}
        </>
      )}
      {section("基础生态")}
      {Object.entries(seasons).map(([id, title]) => (
        <div className="built-in" key={id}>
          <div className="split">
            <b>{title}</b>
            <Toggle
              label={title}
              on={g.w.traits[id]}
              toggle={() =>
                g.apply((g.w.traits[id] ? "暂停" : "启用") + title, [
                  { op: "enable", id, on: !g.w.traits[id] },
                ])
              }
            />
          </div>
          <p>{hints[id as keyof typeof hints]}</p>
        </div>
      ))}
    </>
  );
}
export function Chat({ g }: { g: Game }) {
  return (
    <>
      {[...(g.active ? [g.active] : []), ...g.queue].map((j, i) => (
        <div key={i} className="paper">
          <div className="split">
            <b>{j.label}</b>
            <button className="link" onClick={() => g.cancel(j)}>
              取消
            </button>
          </div>
          <p>{j.text || j.heard || "语音创作"}</p>
        </div>
      ))}
      {!lite && g.book.unfinished?.length ? (
        <>
          {section("未完成的创作")}
          {g.book.unfinished.map((d) => (
            <div className="paper unfinished" key={d.id}>
              <p lang="en">{d.request}</p>
              <div className="split">
                <button className="link" onClick={() => g.repair.open(d)}>
                  <Wrench size={14} />
                  修复
                </button>
                <button
                  className="link"
                  onClick={() => {
                    g.dismiss();
                    gotoInput(g, d.request);
                  }}
                >
                  改写
                </button>
                <button className="link danger" onClick={() => g.repair.discard(d)}>
                  丢弃草稿
                </button>
              </div>
            </div>
          ))}
        </>
      ) : null}
      <div className="study-links chat-section">
        <button aria-label="打开英语助手" onClick={() => g.panel("english")}>
          <BookOpen size={17} /> 英语助手
        </button>
        <button onClick={() => g.panel("events", true)}>
          <Footprints size={17} /> 操作记录
        </button>
      </div>
      {!g.w.archive.length && (
        <div className="study-empty">
          <img src="/guji.png" alt="" />
          <h3>还没有对话</h3>
          <p>
            试试说一句 <em>Make it rain.</em>
          </p>
        </div>
      )}
      {g.w.archive
        .slice()
        .reverse()
        .map((item, i) => (
          <StudyEntry
            key={
              g.book.id +
              "-" +
              item.time +
              "-" +
              (g.w.archive.length - i) +
              "-" +
              item.request.slice(0, 42)
            }
            g={g}
            item={item}
            index={i}
          />
        ))}
    </>
  );
}
export function Help({ g }: { g: Game }) {
  return (
    <>
      <h2>咕叽岛·造物计划</h2>
      <p>用英语，创造你的世界。</p>
      <p>点麦克风，用英语说出想法，再点一次发送。也可以打字，按回车发送，Shift + 回车换行。</p>
      <p>咕叽提出问题时，点「回复」接着说。方案涉及移除时，先核对名称，再确认是否继续。</p>
      {section("造物库")}
      <p>
        打开「万物 →
        从造物库添加」，在「内置」里挑选单件，或在「组合」里让几个造物一起行动。两种方式都能离线使用。组合附带的法则可以在「法则」中暂停或移除。
      </p>
      {section("点选造物")}
      <p>
        点一下植物、动物、房子或浮洲，确认输入框上方的名字，再说 <em>Make it bigger.</em> 或
        <em> Make it blue.</em>。点另一个物体切换目标，点空白处或 × 取消选择。
        点名字查看详情，再点一次物体可以触发轻触互动。
      </p>
      {section("移动与锁定")}
      <p>
        默认拖动只旋转视角。点「编辑」后，拖动物体或名字平移，拖 ↕ 或按住 Shift 拖动物体调高度。 按 Esc
        取消本次拖动，点「完成」结束编辑。也可以在详情里选「点选放置」移动一次。
      </p>
      <p>
        点开物体详情可锁定位置，暂停它的行走、跟随和法则位移。点击「足迹」里的「操作」查看手动改动。对话只保留你的英语交流。
      </p>
      {section("作品出了问题")}
      <p>
        AI
        新造型会先在副本里试跑。检查失败或刚上岛的动画出错时，咕叽会请同一模型自动修复一次，可能额外计费。你可以随时取消。
      </p>
      <p>
        如果仍未完成，点提示旁的「修复」，或在「对话」找最近三条未完成的创作。效果不对时，可从法则或造物详情手动修复。每次手动修复最多再请求一次
        AI。
      </p>
      {section("你可以从一句话开始")}
      <p>
        描述一个没见过的生物，给它取名，再说说它在什么条件下会做什么。点选它后可以说 <em>it</em>{" "}
        继续修改。
      </p>
      <div className="paper">
        <b>不限制你的故事</b>
        <p>
          想让一件事反复发生，可以用 <em>Whenever…</em>
          。想规定持续时间，可以试试 <em>only while…</em>
          。咕叽也听得懂不完美的英语。
        </p>
      </div>
      {section("把一句话录成短片")}
      <p>
        打开「对话记录」，点原句旁的「回放」。拖进度条找高光，点「定格这一刻」让镜头环绕。选好横竖屏、声音和字幕，点「录制视频」，完成后点「保存」。
      </p>
      <p>
        回放在副本里进行，不会暂停主世界或再次请求
        AI。开启原声留存后，可以试听、下载、删除或单独补录。旧记录能还原时会标注来源。
      </p>
      {section("看看世界会变成什么样")}
      <p>
        拖空白处旋转，滚轮或双指缩放。点「万物」找居民和造物，点「法则」调整行为，点「足迹」追问原因，点「时光」从过去分出新世界。点时钟可以推演到明早。
      </p>
      <p>
        也可以用英语为某个动作约定一句口令。成功登记在法则里的口令，可以直接说或点文字触发。暂停状态下，时间类效果会等到播放后再执行。
      </p>
      <p>
        鼠标悬停或长按图标可以查看用途。点沉浸模式按钮隐藏界面，再点原处或按 Esc 返回。点右下角相机可保存当前画面，隐藏界面后拍会更干净；图片只在本机生成，不会上传。
      </p>
      <Shortcuts />
      {section("英语助手")}
      <p>打开英语助手，点耳机练习听读，或把中文翻译成英语。点「跟着说」会显示提词，等你自己开口。</p>
      <p>
        对话记录保留你的原话或语音转写、自然说法和关键搭配。点词组旁的书签收藏。朗读在本机合成，开始录音时会自动停下。
      </p>
      {section("本机与 AI")}
      <p>
        日常短句优先在本机执行。自由创作需要先配置 AI 服务，可能产生费用。点星光让下一句跳过本机匹配。
      </p>
      <p>
        自由创作会把指令、场景、近期对话和相关代码交给配置的 AI
        服务。仅开启语音接入后才会把原声交给它。单次录音最多 120 秒。可在「我的世界 →
        设置」开启原声留存。导出世界不含录音，录制回放则使用所选声音。请不要输入隐私信息。
      </p>
      <p>
        每个世界最多容纳 {MAX_OBJECTS} 个实体，其中内置和自创造物合计最多 {MAX_CUSTOM} 件。
        隐藏的造物仍占名额。法则以游戏分钟为单位运行，部分效果需要播放时间才能看到。离开页面后世界暂停。
      </p>
      <button className="action wide" onClick={() => g.panel("worlds")}>
        切换或新建世界
        <ArrowRight size={16} />
      </button>
    </>
  );
}
