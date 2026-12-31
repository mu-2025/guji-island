import { Button } from "./primitives/functional";
import { picture } from "../collection";
import { SoundOptions } from "./Sound";
import {
  ArrowRight,
  CloudRain,
  ExternalLink,
  Maximize2,
  Minimize2,
  PaintBucket,
  Shapes,
} from "lucide-react";
import type { Game } from "../engine/game";
import { gotoInput, section } from "./Atlas";
import { Shortcuts } from "./ShortcutHelp";

const commands = [
  ["Add a sky whale.", "召唤星空鲸"],
  ["Add an elephant.", "请小象上岛"],
  ["Make it rain.", "下一场雨"],
  ["Add a school of fish.", "让小鱼结群游动"],
  ["Add a flock of birds.", "让飞鸟结伴飞行"],
  ["Make it sunny.", "让天放晴"],
  ["Make it night.", "看看岛上的夜晚"],
  ["Next day.", "推演到明天早上"],
];

const targeted = [
  ["Make it bigger.", "让它变大"],
  ["Make it smaller.", "让它变小"],
  ["Make it blue.", "把它变成蓝色"],
];

export function basicExamples(selected: boolean) {
  const icons = selected
    ? [<Maximize2 />, <Minimize2 />, <PaintBucket />]
    : [<img src={picture("whale")} alt="" />, <img src={picture("elephant")} alt="" />, <CloudRain />];
  return (selected ? targeted : commands.slice(0, 3)).map(([en, cn], i) => ({
    en,
    cn,
    art: (
      <i className="phrase-art" aria-hidden="true">
        {icons[i]}
      </i>
    ),
  }));
}

export function Commands({ g, basic }: { g: Game; basic: boolean }) {
  const rows = basic
    ? commands.slice(g.selected ? 0 : 3)
    : g.selected
      ? [...targeted, ...commands]
      : commands;
  return (
    <>
      {rows.map(([en, cn]) => (
        <button key={en} className="row" onClick={() => gotoInput(g, en)}>
          <div>
            <b lang="en">{en}</b>
            <small>{cn}</small>
          </div>
          <ArrowRight size={16} />
        </button>
      ))}
      <Button wide variant="pale" onClick={() => g.panel("species")}>
        <Shapes size={17} />
        打开造物库
      </Button>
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
      <Button wide onClick={() => g.panel("english")}>
        打开英语助手 <ArrowRight size={16} />
      </Button>
      <p>鼠标悬停或长按图标可以查看用途。点沉浸模式按钮隐藏界面，再点原处或按 Esc 返回。</p>
      <p>
        点例句填入输入框，点耳机展开听读练习。点输入框上方的箭头展开对话，点「自然表达」查看建议，点书签收藏词组。启用自己的 AI
        模型后，还能翻译中文、换一组灵感和整理表达。
      </p>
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
      <Shortcuts />
      {section("世界保存在这里")}
      <p>
        点左上角切换世界，选择「新建」创建世界，或在「世界备份」里导入和导出。存档只在这个网址的当前浏览器中，隐私模式退出、清除网站数据或浏览器回收空间都可能导致丢失。请定期导出备份。
      </p>
      <Button wide onClick={() => g.panel("worlds")}>
        我的世界 <ArrowRight size={16} />
      </Button>
      {section("更多玩法")}
      <p>
        轻点输入框打字。首次按住空白输入区或麦克风，选择听写方式并允许使用麦克风。就绪后按住说英语，松开发送，拖到垃圾桶松开取消。麦克风聚焦时也可按住空格说话。输入文字后，麦克风会变成发送按钮。点喇叭听英语。固定提示可直接播放，动态英文首次播放时可选择云端或浏览器朗读。听写可能联网。点星光配置自己的
        AI 接口，自由创作可能产生费用。对话记录里可回放创作并导出带字幕的短片，回放不会重新调用模型，也不会改动当前世界。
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
