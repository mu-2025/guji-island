import { Button, Switch } from "./primitives/functional";
import { RelationEditor } from "./RelationEditor";
import { IslandGoalPanel } from "./IslandGoals";
import { projectRelation } from "./project-edit";
import { LawComposer } from "./LawComposer";
import { Programs } from "./Programs";
import { PlaysetButton } from "./Playset";
import { lite } from "../edition";
import { ArrowRight, Feather, Pencil, Trash2, Wrench } from "lucide-react";
import { explain } from "../repair/explain";
import { useState } from "react";
import { blank } from "../bridge/protocol";
import type { Game } from "../engine/game";
import { hints, seasons } from "../engine/library";
import type { Recipe } from "../engine/types";
import { clock, one } from "../engine/types";
import { gotoInput, section } from "./Atlas";
import { GuideBook } from "./Guide";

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
  const [selected, focusRule] = useState<{ book: string; id: string }>();
  return (
    <>
      <LawComposer
        key={g.book.id}
        g={g}
        editing={selected?.book === g.book.id ? selected.id : undefined}
        clearEdit={() => focusRule(undefined)}
      />
      <Programs
        g={g}
        laws
        edit={(id) => {
          g.pause();
          focusRule({ book: g.book.id, id });
        }}
      />
      {g.w.laws.map((l) => (
        <div className="paper law-summary" key={l.id}>
          <div className="split">
            <b>{l.title}</b>
            <Switch
              label={l.title}
              checked={l.on}
              onCheckedChange={(on) =>
                g.apply((on ? "启用" : "暂停") + " · " + l.title, [{ op: "enable", id: l.id, on }])
              }
            />
          </div>
          <p lang="en">{l.en}</p>
          {l.warning && <p className="warn-text">{explain(l.warning)}</p>}
        </div>
      ))}
      <RelationEditor
        world={g.w}
        project={(plan) => projectRelation(g.w, g.library, plan, () => g.book.goal)}
        pause={() => g.pause()}
        submit={(label, op) => {
          const prior = g.w;
          g.apply(label, [op]);
          return g.w !== prior;
        }}
        beforeEditor={(edit) => (g.book.goal ? <IslandGoalPanel g={g} edit={edit} /> : null)}
        renderTools={(tools) => (
          <details className="law-advanced">
            <summary>高级设置</summary>
            {tools}
            {section("目标与玩法")}
            <div className="law-goals">
              {!g.book.goal && <IslandGoalPanel g={g} />}
              <PlaysetButton g={g} />
            </div>
            {lite ? (
              <Button wide variant="pale" onClick={() => g.panel("species")}>
                打开造物库 <ArrowRight size={17} />
              </Button>
            ) : (
              <Button wide onClick={() => gotoInput(g, "")}>
                <Feather size={17} />
                用英语写下法则
                <ArrowRight size={17} />
              </Button>
            )}
            {g.w.laws.length > 0 && section("脚本法则")}
            {g.w.laws
              .slice()
              .reverse()
              .map((l) => (
                <div className="paper" key={l.id}>
                  <b>{l.title}</b>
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
                      g.apply((on ? "启用" : "暂停") + title, [{ op: "enable", id, on }])
                    }
                  />
                </div>
                <p>{hints[id as keyof typeof hints]}</p>
              </div>
            ))}
          </details>
        )}
      />
    </>
  );
}
export function Help(_: { g: Game }) {
  return <GuideBook full />;
}
