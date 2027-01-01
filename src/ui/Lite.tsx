import { Button } from "./primitives/functional";
import { picture } from "../collection";
import { SoundOptions } from "./Sound";
import {
  ArrowRight,
  CloudRain,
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
        在底部输入 <em>Add a sky whale.</em>，抬头能看到一只星空鲸游过小岛上空。
      </p>
      <p>点输入框上方的例句可以填入，再点发送。</p>
      {section("让岛上热闹起来")}
      <p>
        打开「万物 → 从造物库添加」，在「组合」中选「小象晚安」。点时钟切到夜晚，看看小象会去哪里。你可以在「法则」暂停或移除这条规则。
      </p>
      <p>
        点一下植物、动物、房子或浮洲，看到「已选中」就能说 <em>Make it bigger.</em>。
        点名字看详情，再点一次物体触发轻触；点空白处或 × 取消选择。
      </p>
      <p>
        拖动旋转视角，滚轮或双指缩放。点「编辑」后才能拖动物体或名字，拖 ↕ 调高度，点「完成」退出。
        「时光」可以从过去的时刻分出新世界。鼠标悬停或长按图标可以查看用途，点沉浸模式按钮隐藏界面，再点原处或按 Esc 返回。
      </p>
      {section("用英语学表达")}
      <p>
        点例句填入输入框，点耳机展开听读练习。点输入框上方的箭头展开对话，点「自然表达」查看建议，点书签收藏词组。
      </p>
      <Button wide onClick={() => g.panel("english")}>
        打开英语助手 <ArrowRight size={16} />
      </Button>
      <p>启用「AI 配置」里的模型后，还能翻译中文、换一组灵感和整理表达，可能产生费用。</p>
      {section("声音与语音")}
      <p>
        点喇叭听英语，首次动态朗读时可选择云端或浏览器朗读。点麦克风选择听写方式并允许使用麦克风，就绪后按住说英语，松开发送，拖到垃圾桶松开取消。输入文字后，麦克风会变成发送按钮。听写可能联网。
      </p>
      <SoundOptions />
      {section("回放与短片")}
      <p>
        展开对话，点原句下方的「回放」重看这次创作并导出带字幕的短片。回放不会重新调用模型，也不会改动当前世界。点右下角相机可以拍照或录制短片，文件只在本机生成。
      </p>
      {section("AI 创作（可选）")}
      <p>
        不配置 AI 也能玩内置例句、造物库和法则。点星光或「AI 配置」接入模型后，可以用自己的句子自由创作，可能产生费用；指令、场景和相关内容会发给所选服务。新造型出错时可能自动修复一次，可能额外计费，可随时取消。
      </p>
      {section("世界与备份")}
      <p>
        点左上角切换世界，选择「新建」创建世界，或在「世界备份」里导入和导出。存档只在这个网址的当前浏览器中，隐私模式退出、清除网站数据或浏览器回收空间都可能导致丢失，请定期导出。
      </p>
      <Button wide onClick={() => g.panel("worlds")}>
        我的世界 <ArrowRight size={16} />
      </Button>
      <Shortcuts />
    </>
  );
}
