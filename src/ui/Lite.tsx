import { SoundOptions } from "./Sound";
import { Programs } from "./Programs";
import { Listen } from "./Reader";
import { useConnection } from "../bridge/browserAI";
import { ArrowRight, BookOpen, ExternalLink, Shapes } from "lucide-react";
import type { Game } from "../engine/game";
import { one, stamp } from "../engine/types";
import { gotoInput, section } from "./Atlas";

const commands = [
  ["Add a sky whale.", "让星空鲸游到岛上空"],
  ["Add an elephant.", "请一只小象上岛"],
  ["Make it rain.", "下一场雨"],
  ["Make it sunny.", "让天放晴"],
  ["Make it night.", "看看岛上的夜晚"],
  ["Next day.", "推演到明天早上"],
];

const targeted = [
  ["Make it bigger.", "让它变大"],
  ["Make it smaller.", "让它变小"],
  ["Make it blue.", "把它变成蓝色"],
];

export function Commands({ g }: { g: Game }) {
  const selected = one(g.w, g.selected);
  const rows = (items: string[][]) =>
    items.map(([en, cn]) => (
      <button key={en} className="row" onClick={() => gotoInput(g, en)}>
        <div>
          <b lang="en">{en}</b>
          <small>{cn}</small>
        </div>
        <ArrowRight size={16} />
      </button>
    ));
  return (
    <>
      {selected && (
        <>
          {section("已选中 " + selected.name)}
          <p>点一句填入输入框，按回车或点箭头执行。</p>
          {rows(targeted)}
          {section("整个世界")}
        </>
      )}
      <Programs g={g} />
      <p>点一句填入输入框，也可以把物种换成造物库里的英文名。</p>
      {rows(commands)}
      {!selected && (
        <p>
          先点选岛上的物体，再说 <em>Make it bigger.</em> 就能把它变大。
        </p>
      )}
      <button className="action wide" onClick={() => g.panel("species")}>
        <Shapes size={17} />
        打开造物库
      </button>
      <button className="link" onClick={() => g.panel("help")}>
        轻量版游玩指南
      </button>
    </>
  );
}

export function LocalHistory({ g }: { g: Game }) {
  const connection = useConnection();
  return (
    <>
      <button className="action wide" onClick={() => g.panel("english")}>
        <BookOpen size={17} />
        试试英语指令
      </button>
      {section("最近对话")}
      {!g.w.archive.length && (
        <p>
          试试输入 <em>Make it rain.</em>，看看谁会先跑去躲雨。
        </p>
      )}
      {g.w.archive
        .slice()
        .reverse()
        .map((line, i) => (
          <article className="paper" key={i}>
            <small>{stamp(line.time)}</small>
            <div lang="en">
              <b>{line.request}</b>
            </div>
            <p lang="en">{line.answer}</p>
            {line.cn && <span>{line.cn}</span>}
            <div className="split">
              <Listen g={g} text={line.answer} label="朗读回答" />
              {connection && line.replyOnly && (
                <button className="link" onClick={() => gotoInput(g, g.draft, line)}>
                  回复咕叽
                </button>
              )}
            </div>
          </article>
        ))}
      <button className="link" onClick={() => g.panel("events", true)}>
        查看操作记录 <ArrowRight size={15} />
      </button>
    </>
  );
}

export function LiteHelp({ g }: { g: Game }) {
  return (
    <>
      <h2>咕叽岛 · 轻量版</h2>
      <p>
        输入 <em>Add a sky whale.</em>，让一只星空鲸游到你的小岛上空。
      </p>
      <button className="action wide" onClick={() => g.panel("english")}>
        看看英语指令 <ArrowRight size={16} />
      </button>
      <p>鼠标悬停或长按图标可以查看用途。点沉浸模式按钮隐藏界面，再点原处或按 Esc 返回。</p>
      {section("岛上的声音")}
      <SoundOptions />
      {section("让岛上热闹起来")}
      <p>
        打开「万物 →
        从造物库添加」，在「组合」中选「小象晚安」。点时钟切到夜晚，看看小象会去哪里。你可以在「法则」暂停或移除这条规则。
      </p>
      <p>
        点一下植物、动物、房子或浮洲，看到「已选中」就能说 <em>Make it bigger.</em>。
        点名字看详情，再点一次物体触发轻触。点空白处或 × 取消选择。
      </p>
      <p>
        拖动旋转视角，滚轮或双指缩放。点「编辑」后才能拖动物体或名字，拖 ↕ 调高度，点「完成」退出。
        「时光」可以从过去的时刻分出新世界。
      </p>
      {section("世界保存在这里")}
      <p>
        点左上角切换世界，选择「新建」创建世界，或在「世界备份」里导入和导出。存档只在这个网址的当前浏览器中，隐私模式退出、清除网站数据或浏览器回收空间都可能导致丢失。请定期导出备份。
      </p>
      <button className="action wide" onClick={() => g.panel("worlds")}>
        我的世界 <ArrowRight size={16} />
      </button>
      {section("更多玩法")}
      <p>
        点麦克风说英语，说完点方块结束并发送，点 ×
        取消。点喇叭听英语。固定提示可直接播放，动态英文首次播放时可选择云端或浏览器朗读。听写可能联网。点星光配置自己的
        AI 接口，自由创作可能产生费用。想录制回放可安装开源完整版。
      </p>
      <p>
        AI
        新造型会先在副本里试跑。检查失败或刚上岛的动画出错时，咕叽会请同一模型自动修复一次，可能额外计费。你可以随时取消。
      </p>
      <a
        className="link"
        href="https://github.com/mu-2025/guji-island"
        target="_blank"
        rel="noopener noreferrer"
      >
        查看源码与安装说明 <ExternalLink size={14} />
      </a>
    </>
  );
}
