import { Button } from "./primitives/functional";
import { picture } from "../collection";
import { GuideEntry, GuideGroup, GuideItem } from "./Guide";
import {
  ArrowRight,
  BookOpen,
  Clapperboard,
  CloudRain,
  CloudSun,
  Globe,
  Languages,
  Maximize2,
  Minimize2,
  PaintBucket,
  Shapes,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import type { Game } from "../engine/game";
import { gotoInput } from "./Atlas";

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
    <div className="help-groups">
      <p className="help-lead">
        在底部输入 <em>Add a sky whale.</em>，抬头就能看到一只星空鲸游过小岛。
      </p>
      <GuideGroup id="lite-help-start" icon={Sparkles} title="开始玩">
        <GuideItem title="一句话改变小岛">点输入框上方的例句可填入，再点发送。</GuideItem>
        <GuideItem title="选中再修改">
          点一下植物、动物、房子或浮洲，再说 <em>Make it bigger.</em>；点空白处或 × 取消选择。
        </GuideItem>
        <GuideItem title="转动视角">拖动旋转，滚轮或双指缩放；悬停图标可看用途。</GuideItem>
      </GuideGroup>
      <GuideGroup id="lite-help-world" icon={Shapes} title="造物与法则">
        <GuideEntry
          icon={Shapes}
          title="造物库"
          note="内置单件与互动组合，离线可用"
          onClick={() => g.panel("species")}
        />
        <GuideItem title="组合与法则">
          添加「小象晚安」后点时钟切到夜晚；可在「法则」暂停或移除规则。
        </GuideItem>
        <GuideItem title="编辑画布">点「编辑」拖动物体或名字，拖 ↕ 调高度，点「完成」退出。</GuideItem>
        <GuideItem title="时光">从过去的时刻分出新世界。</GuideItem>
      </GuideGroup>
      <GuideGroup id="lite-help-english" icon={Languages} title="英语与声音">
        <GuideEntry
          icon={BookOpen}
          title="英语助手"
          note="听读练习、翻译与表达整理"
          onClick={() => g.panel("english")}
        />
        <GuideItem title="朗读与听写">
          点喇叭听英语；按住麦克风说英语，松开发送，拖到垃圾桶取消；听写可能联网。
        </GuideItem>
        <GuideItem title="声音设置">点右上角喇叭图标调节分轨音量与朗读方式。</GuideItem>
      </GuideGroup>
      <GuideGroup id="lite-help-film" icon={Clapperboard} title="回放与短片">
        <GuideItem title="回放与短片">
          对话里点「回放」重看创作并导出带字幕短片；不会重新调用模型，也不改动当前世界。
        </GuideItem>
        <GuideItem title="拍照与录制">点右下角相机拍照或录短片，文件只在本机生成。</GuideItem>
      </GuideGroup>
      <GuideGroup id="lite-help-ai" icon={WandSparkles} title="AI 创作（可选）">
        <GuideItem title="自由创作">
          不配置 AI 也能玩内置短句、造物库和法则。接入模型后可用自己的句子创作，可能产生费用，指令与场景会发给所选服务。
        </GuideItem>
        <GuideItem title="出错与修复">新造型出错时可能自动修复一次，可能额外计费，可随时取消。</GuideItem>
      </GuideGroup>
      <GuideGroup id="lite-help-worlds" icon={Globe} title="世界与备份">
        <GuideEntry
          icon={CloudSun}
          title="我的世界"
          note="切换、新建世界与导入导出备份"
          onClick={() => g.panel("worlds")}
        />
        <GuideItem title="存档位置">
          只保存在这个网址的当前浏览器，清除网站数据或换设备前请先导出备份。
        </GuideItem>
      </GuideGroup>
    </div>
  );
}
