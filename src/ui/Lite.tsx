import { Button } from "./primitives/functional";
import { picture } from "../collection";
import { GuideBook } from "./Guide";
import { ArrowRight, CloudRain, Maximize2, Minimize2, PaintBucket, Shapes } from "lucide-react";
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

export function LiteHelp(_: { g: Game }) {
  return <GuideBook full={false} />;
}
