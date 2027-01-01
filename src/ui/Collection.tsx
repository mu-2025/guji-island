import { CirclePlus, Search } from "lucide-react";
import { useState } from "react";
import { collection, designs, design, picture } from "../collection";
import { scenes, assemble } from "../collection/scenes";
import { native, capacity } from "../engine/library";
import type { Game } from "../engine/game";
import { PlaysetButton } from "./Playset";
import { Emblem, roles, section } from "./Atlas";
import "./collection.css";

const tabs = ["内置", "组合", "我的", "基础"] as const;
export function Species({ g }: { g: Game }) {
  const [tab, select] = useState<(typeof tabs)[number]>("内置");
  const [query, setQuery] = useState("");
  const terms = query.trim().toLowerCase();
  const match = (...words: string[]) => words.some((s) => s.toLowerCase().includes(terms));
  const items = collection.filter((s) => match(s.title, s.en, s.group, ...s.tags));
  const mine = Object.values(g.library).filter((s) => !native[s.kind] && !designs.has(s.kind));
  const basic = Object.values(native).filter((s) => s.kind !== "guji");
  const list = (tab === "我的" ? mine : basic).filter((s) => match(s.title, s.en, ...s.tags));
  const sets = scenes.filter((s) =>
    match(
      s.title,
      s.detail,
      s.en,
      ...s.parts.flatMap(([slug]) => [design(slug).title, design(slug).en]),
    ),
  );
  const groups = ["伙伴", "景物", "奇物"].filter((group) => items.some((s) => s.group === group));
  const count = tab === "内置" ? items.length : tab === "组合" ? sets.length : list.length;
  const slots = capacity(g.w);
  const room = Math.min(slots.maxTotal - slots.total, slots.maxCustom - slots.custom);
  return (
    <>
      <div className="options" aria-label="造物来源">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              select(t);
              setQuery("");
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <label className="search collection-search">
        <Search size={16} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="搜索造物库"
          placeholder="搜中文或英文名称"
        />
      </label>
      {tab === "组合" && <PlaysetButton g={g}/>}
      {(tab === "我的" || tab === "组合") && (
        <div className="collection-info">
          <span>{tab === "组合" ? "每组附带一条法则" : "此浏览器保存的造型"}</span>
          <span>可再放 {room} 件</span>
        </div>
      )}
      {tab !== "基础" && room === 0 && (
        <p>岛上名额已满。请先在「万物」移除不需要的造物，隐藏仍占名额。</p>
      )}
      {tab === "内置" &&
        groups.map((group, index) => {
          const visible = items.filter((s) => s.group === group);

          return (
            <section key={group}>
              {section(
                group + " · " + visible.length,
                <small>{index === 0 && "可再放 " + room + " 件"}</small>,
              )}
              <div className="design-grid">
                {visible.map((s) => (
                  <button
                    type="button"
                    key={s.slug}
                    className="design-card"
                    data-tip={"添加" + s.title}
                    disabled={room < 1}
                    aria-label={"添加" + s.title}
                    onClick={() => g.add(s.kind)}
                  >
                    <span className={"design-picture design-" + s.slug}>
                      <img src={picture(s.slug)} alt="" loading="lazy" />
                      <CirclePlus size={20} />
                    </span>
                    <b>{s.title}</b>
                    <small lang="en">{s.en}</small>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      {tab === "组合" && (
        <div className="bundle-list">
          {sets.map((s) => (
            <button
              type="button"
              className="bundle"
              key={s.title}
              onClick={() => {
                g.panel();
                g.enqueue(s.en, undefined, false, assemble(s));
              }}
              disabled={s.parts.length > room || g.w.laws.length >= 32}
            >
              <span className="bundle-art">
                {s.parts.map(([slug], i) => (
                  <img key={i} alt="" src={picture(slug)} />
                ))}
              </span>
              <span>
                <b>{s.title}</b>
                <small>{s.detail}</small>
                <small>
                  {g.w.laws.length >= 32
                    ? "法则已满"
                    : s.parts.length > room
                      ? "需要腾出 " + (s.parts.length - room) + " 个名额"
                      : s.parts.length + " 件造物"}
                </small>
              </span>
              <CirclePlus size={20} />
            </button>
          ))}
        </div>
      )}
      {(tab === "我的" || tab === "基础") && (
        <div className="list">
          {list.map((s) => (
            <button
              className="row"
              disabled={tab === "我的" ? room < 1 : slots.total === slots.maxTotal}
              key={s.kind}
              onClick={() => g.add(s.kind)}
              data-tip={s.desc || s.title}
            >
              <Emblem kind={s.kind} />
              <div>
                <b>{s.title}</b>
                <small>
                  {s.en} · {s.family ? "更新版" : roles[s.role]}
                </small>
              </div>
              <CirclePlus size={20} />
            </button>
          ))}
        </div>
      )}
      {!count && (
        <p className="quiet">
          {tab === "我的" && !terms ? "你创造的新造型会出现在这里。" : "没有找到，试试其他名字。"}
        </p>
      )}
    </>
  );
}
