import { Button, Switch } from "./primitives/functional";
import { RelationEditor } from "./RelationEditor";
import { IslandGoalPanel } from "./IslandGoals";
import { projectRelation } from "./project-edit";
import { Programs } from "./Programs";
import { PlaysetButton } from "./Playset";
import { lite } from "../edition";
import {
  ArrowRight,
  BookOpen,
  Clapperboard,
  CloudSun,
  Feather,
  Globe,
  Languages,
  Lightbulb,
  Pencil,
  Shapes,
  Sparkles,
  Sun,
  Trash2,
  Wrench,
} from "lucide-react";
import { explain } from "../repair/explain";
import { useState } from "react";
import { blank } from "../bridge/protocol";
import type { Game } from "../engine/game";
import { hints, seasons } from "../engine/library";
import type { Recipe } from "../engine/types";
import { clock, one } from "../engine/types";
import { gotoInput, section } from "./Atlas";
import { GuideEntry, GuideGroup, GuideItem } from "./Guide";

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
      <Button
        wide
        disabled={!ok || (g.w.laws.some((l) => l.code === r.code) && !r.slots.length)}
        onClick={load}
      >
        应用到当前世界
      </Button>
    </details>
  );
}
export function Laws({ g }: { g: Game }) {
  const [rm, remove] = useState("");
  return (
    <>
      {lite ? (
        <Button wide onClick={() => g.panel("species")}>
          打开造物库 <ArrowRight size={17} />
        </Button>
      ) : (
        <Button wide onClick={() => gotoInput(g, "")}>
          <Feather size={17} />
          用英语写下法则
          <ArrowRight size={17} />
        </Button>
      )}
      <IslandGoalPanel g={g} />
      <RelationEditor
        world={g.w}
        project={(plan) => projectRelation(g.w, g.library, plan, () => g.book.goal)}
        pause={() => g.pause()}
        submit={(label, op) => {
          const prior = g.w;
          g.apply(label, [op]);
          return g.w !== prior;
        }}
      />
      <PlaysetButton g={g}/>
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
              <Switch
                label={l.title}
                checked={l.on}
                onCheckedChange={(on) =>
                  g.apply((on ? "启用" : "暂停") + " · " + l.title, [
                    { op: "enable", id: l.id, on },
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
            <Switch
              label={title}
              checked={g.w.traits[id]}
              onCheckedChange={(on) =>
                g.apply((on ? "启用" : "暂停") + title, [
                  { op: "enable", id, on },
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
export function Help({ g }: { g: Game }) {
  return (
    <div className="help-groups">
      <p className="help-lead">
        输入 <em>Add a sky whale.</em>，抬头看看夜空中多了什么；再输入{" "}
        <em>Make it night.</em> 让小岛入夜。
      </p>
      <GuideGroup id="help-start" icon={Sparkles} title="开始玩">
        <GuideItem title="输入与语音">
          回车或点箭头发送，Shift + 回车换行；首次按住空白输入区或麦克风时允许使用麦克风，就绪后按住说英语，松开发送。
        </GuideItem>
        <GuideItem title="回复与确认">
          咕叽提出问题时点「回复」接着说；方案涉及移除时，先核对名称再确认。
        </GuideItem>
        <GuideItem title="选中再修改">
          点一下植物、动物、房子或浮洲，确认输入框上方的名字，再说 <em>Make it bigger.</em> 或{" "}
          <em>Make it blue.</em>；点名字看详情，再点一次触发轻触互动。
        </GuideItem>
        <GuideItem title="转动视角">拖动空白处旋转，滚轮或双指缩放。</GuideItem>
      </GuideGroup>
      <GuideGroup id="help-world" icon={Shapes} title="造物与法则">
        <GuideEntry
          icon={Shapes}
          title="造物库"
          note="内置单件与互动组合，离线可用"
          onClick={() => g.panel("species")}
        />
        <GuideItem title="法则与口令">
          点「法则」调整行为；也可用英语为动作约定一句口令，登记后直接说或点文字触发。
        </GuideItem>
        <GuideItem title="编辑与锁定">
          点「编辑」拖动物体或名字平移，按住 Shift 或拖 ↕ 调高度，Esc 取消，点「完成」结束；详情里可锁定位置。
        </GuideItem>
      </GuideGroup>
      <GuideGroup id="help-time" icon={Sun} title="世界与时间">
        <GuideItem title="时间与天气">点时钟推演到明早；暂停时时间类效果会等播放后再执行。</GuideItem>
        <GuideItem title="足迹与时光">点「足迹」追问原因，点「时光」从过去分出新世界。</GuideItem>
      </GuideGroup>
      <GuideGroup id="help-film" icon={Clapperboard} title="回放与短片">
        <GuideItem title="回放与短片">
          对话里点原句下方的「回放」，拖进度条找高光、定格镜头，再录制短片并保存；回放在副本里进行，不会重新请求
          AI 或暂停主世界。
        </GuideItem>
        <GuideItem title="原声与导出">
          开启「保留对话原声」或「保留听写原声」后，可在回放中试听、补录或选择声音；导出世界不含录音。
        </GuideItem>
        <GuideItem title="拍照与录制">
          点右下角相机，或按 P 拍照、V 录短片；隐藏界面后更干净，文件只在本机生成。
        </GuideItem>
      </GuideGroup>
      <GuideGroup id="help-advanced" icon={Lightbulb} title="进阶玩法">
        <GuideItem title="自造生物">
          描述没见过的生物，给它取名和条件行为；点选它后说 <em>it</em> 继续修改。
        </GuideItem>
        <GuideItem title="反复与持续">
          <em>Whenever…</em> 让一件事反复发生，<em>only while…</em> 限定持续时间；不完美的英语也能听懂。
        </GuideItem>
        <GuideItem title="出错与修复">
          新造型先在副本里试跑，出错时会请同一模型修复一次（可能额外计费，可取消）；仍未完成可点提示旁的「修复」。
        </GuideItem>
      </GuideGroup>
      <GuideGroup id="help-english" icon={Languages} title="英语助手与 AI">
        <GuideEntry
          icon={BookOpen}
          title="英语助手"
          note="听读练习、翻译与表达整理"
          onClick={() => g.panel("english")}
        />
        <GuideItem title="对话与表达">
          点输入框上方的箭头展开对话核对原话；点「自然表达」看建议，点书签收藏词组。
        </GuideItem>
        <GuideItem title="本机与 AI">
          日常短句在本机执行；自由创作需配置 AI 服务，可能产生费用。点星光让下一句跳过本机匹配。
        </GuideItem>
        <GuideItem title="隐私与授权">
          自由创作会把指令、场景、近期对话和相关代码发给所选服务；仅开启语音接入后才发送原声，单次录音最多
          120 秒。请不要输入隐私信息。
        </GuideItem>
      </GuideGroup>
      <GuideGroup id="help-worlds" icon={Globe} title="世界与备份">
        <GuideEntry
          icon={CloudSun}
          title="我的世界"
          note="切换、新建世界与导入导出备份"
          onClick={() => g.panel("worlds")}
        />
        <GuideItem title="备份">
          存档只在这个网址的当前浏览器里，清除网站数据或换设备前请先导出备份。
        </GuideItem>
      </GuideGroup>
    </div>
  );
}
