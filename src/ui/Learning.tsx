import { Button } from "./primitives/functional";
import { lite } from "../edition";
import { useConnection } from "../bridge/browserAI";
import { silence, useReader } from "../bridge/reader";
import { AISettings } from "./AISettings";
import { basicExamples, Commands } from "./Lite";
import { Programs } from "./Programs";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Mic,
  Languages,
  History,
  Headphones,
  ArrowUpRight,
  List,
  RotateCw,
  LoaderCircle,
  Lightbulb,
  Sparkles,
} from "lucide-react";
import type { Game } from "../engine/game";
import { type Coaching, type Chunk, one } from "../engine/types";
import { type Entry, type Example, knownPhrases, ideas, translate, revise } from "../bridge/english";
import { SoundOptions } from "./Sound";
import { Listen, Voices } from "./Reader";
import { gotoInput, section } from "./Atlas";
function busyMessage(e: unknown) {
  return e instanceof Error && e.name !== "TimeoutError" ? e.message : "英语助手响应较慢，请稍后重试。";
}
function SetupHint({ g, children }: { g: Game; children: ReactNode }) {
  return (
    <div className="study-hint">
      <span>{children}</span>
      <AISettings g={g} learning />
    </div>
  );
}

function Rehearse({ g, line }: { g: Game; line: string }) {
  return (
    <div className="listen-row">
      <Listen g={g} text={line} label="听正常语速" />
      <Listen g={g} text={line} slow label="听慢速" />
      <button
        className="rehearse"
        onClick={() => {
          g.cancelReply();
          g.practice(line);
        }}
        data-tip="跟读练习"
      >
        <Mic size={15} />
        跟着说
      </button>
    </div>
  );
}
function Examples({ g, items }: { g: Game; items: (Example & { art?: ReactNode })[] }) {
  const [open, choose] = useState(0);
  const reader = useReader();
  const toggle = (index: number) => {
    if (reader.text === items[open]?.en) silence();
    choose(open === index ? -1 : index);
  };
  return (
    <div className="examples">
      {items.map((item, i) => {
        const active = open === i;
        const sentence = (
          <>
            {item.art}
            <span>
              <b lang="en">{item.en}</b>
              <small>{item.cn}</small>
            </span>
          </>
        );
        return (
          <article key={i} className="word-card example" data-open={active}>
            <div className="example-title">
              <button
                className="example-fill"
                data-tip="填入输入框"
                onClick={() => gotoInput(g, item.en)}
              >
                {sentence}
              </button>
              <button
                className="practice-toggle"
                aria-expanded={active}
                aria-label={(active ? "收起练习 " : "展开练习 ") + item.en}
                data-tip={active ? "收起练习" : "听读练习"}
                onClick={() => toggle(i)}
              >
                {active ? <ChevronUp size={18} /> : <Headphones size={18} />}
              </button>
            </div>
            {active && <Rehearse g={g} line={item.en} />}
          </article>
        );
      })}
    </div>
  );
}

function Save({ g, part, line }: { g: Game; part: Chunk; line: string }) {
  const on = g.saved.some((s) => s.text.toLowerCase() === part.text.toLowerCase());
  return (
    <button
      className="savemark"
      data-tip={on ? "取消收藏" : "收藏词组"}
      aria-label={(on ? "取消收藏 " : "收藏 ") + part.text}
      aria-pressed={on}
      onClick={() => g.toggleSaved({ ...part, line })}
    >
      <Bookmark size={16} fill={on ? "currentColor" : "none"} />
    </button>
  );
}
function marked(line: string, parts: Chunk[]) {
  const spans: { a: number; b: number }[] = [];
  for (const c of parts) {
    const a = line.toLowerCase().indexOf(c.text.toLowerCase()),
      b = a + c.text.length;
    if (a >= 0 && !spans.some((k) => a < k.b && b > k.a)) spans.push({ a, b });
  }
  let cursor = 0;
  const nodes: ReactNode[] = [];
  for (const { a, b } of spans.sort((x, y) => x.a - y.a)) {
    nodes.push(line.slice(cursor, a), <mark key={a}>{line.slice(a, b)}</mark>);
    cursor = b;
  }
  return [...nodes, line.slice(cursor)];
}
function Phrase({ g, part, line }: { g: Game; part: Chunk; line: string }) {
  return (
    <div className="phrase">
      <div>
        <b lang="en">{part.text}</b>
        <small>{part.meaning}</small>
      </div>
      <Listen g={g} text={part.text} label={"听词组 " + part.text} />
      <Save g={g} part={part} line={line} />
    </div>
  );
}
export function Contrast({ g, coaching: c }: { g: Game; coaching: Coaching }) {
  return (
    <div className="contrast">
      <div className="kicker">
        <Sparkles size={14} />
        自然说法
      </div>
      <b className="model-line" lang="en">
        {marked(c.natural, c.chunks)}
      </b>
      <Rehearse g={g} line={c.natural} />
      {c.chunks.map((p) => (
        <Phrase g={g} key={p.text} part={p} line={c.natural} />
      ))}
    </div>
  );
}
export function Suggestion({ g, item }: { g: Game; item: Entry }) {
  const [busy, set] = useState(false),
    [err, warn] = useState("");
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => active.current?.abort(), []);
  const connection = useConnection();
  const go = async () => {
    if (busy || (lite && !connection)) return;
    set(true);
    warn("");
    const ac = (active.current = new AbortController()),
      book = g.book.id,
      position = g.w.archive.indexOf(item);
    try {
      const c = await revise(item, ac.signal, connection?.id);
      if (book === g.book.id && !ac.signal.aborted) {
        const matches = (q: Entry) =>
          q.request === item.request && q.time === item.time && q.answer === item.answer;
        const stored =
          g.w.archive[position] && matches(g.w.archive[position])
            ? g.w.archive[position]
            : g.w.archive.findLast(matches);
        if (stored) {
          stored.coach = c;
          g.persist();
          g.notify();
        }
      }
    } catch (e) {
      if (!ac.signal.aborted) warn(busyMessage(e));
    } finally {
      if (!ac.signal.aborted) set(false);
    }
  };
  if (item.coach) return <Contrast g={g} coaching={item.coach} />;
  if (lite && !connection) return <SetupHint g={g}>AI 润色</SetupHint>;
  return (
    <div className="contrast">
      {lite && <small className="study-notice">本轮对话将发给 {connection?.model}，可能计费</small>}
      <button onClick={go} className="link coach-action" disabled={busy}>
        {busy ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={15} />}
        {busy ? "正在整理…" : "整理自然说法"}
      </button>
      {err && (
        <p className="warn-text" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}
export function English({ g }: { g: Game }) {
  const [busy, set] = useState(false),
    [err, warn] = useState(""),
    [extra, more] = useState<Example[]>();
  const connection = useConnection();
  const ready = !lite || !!connection;
  const selected = g.selected;
  const active = useRef<AbortController | undefined>(undefined);
  const current = g.lessonTab;
  const translation = useRef<HTMLElement>(null);
  useEffect(() => {
    if (g.translation) translation.current?.scrollIntoView({ block: "nearest" });
  }, [g.translation]);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    more(undefined);
    warn("");
    if (current === "suggest") {
      active.current?.abort();
      set(false);
    }
  }, [selected, connection?.id]);
  function switchTab(next: Game["lessonTab"]) {
    active.current?.abort();
    set(false);
    warn("");
    g.lessonTab = next;
    g.notify();
  }
  async function ask() {
    if (busy || !ready) return;
    const ac = (active.current = new AbortController()),
      prompt = g.zhDraft;
    set(true);
    warn("");
    try {
      if (current === "translate") {
        const en = await translate(prompt, ac.signal, connection?.id);
        if (!ac.signal.aborted && prompt === g.zhDraft) {
          g.translation = en;
          g.notify();
        }
      } else {
        const next = await ideas(g.w, g.library, selected, ac.signal, connection?.id);
        if (!ac.signal.aborted && selected === g.selected) more(next);
      }
    } catch (e) {
      if (!ac.signal.aborted) warn(busyMessage(e));
    } finally {
      if (!ac.signal.aborted) set(false);
    }
  }
  const name = one(g.w, selected)?.name;
  const tasks = g.w.programs?.filter((p) => p.kind === "task").length ?? 0;
  const examples = extra ?? (!ready ? basicExamples(!!name) : knownPhrases(g.w, g.library, selected));
  return (
    <div className="learning">
      <div className="options lang-tabs" role="group" aria-label="英语学习">
        {(
          [
            ["suggest", "灵感", Lightbulb],
            ["translate", "中译英", Languages],
            ["saved", "收藏", Bookmark],
          ] as const
        ).map(([key, label, Icon]) => (
          <button key={key} aria-pressed={key === current} onClick={() => switchTab(key)}>
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>
      {current === "translate" ? (
        <>
          <div className="translation-input">
            <textarea
              className="field thought"
              rows={3}
              maxLength={460}
              aria-label="中文想法"
              value={g.zhDraft}
              placeholder="输入中文想法…"
              onChange={(e) => {
                warn("");
                g.zhDraft = e.currentTarget.value;
                g.translation = "";
                g.notify();
                if (busy) {
                  active.current?.abort();
                  set(false);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && g.zhDraft.trim()) {
                  e.preventDefault();
                  void ask();
                }
              }}
            />
            <small className="char-count">{g.zhDraft.length} / 460</small>
          </div>
          {!ready && <SetupHint g={g}>中译英需启用 AI</SetupHint>}
          {lite && connection && (
            <small className="study-notice">中文将发给 {connection.model}，可能计费</small>
          )}
          {ready && (
            <Button
              wide
              className="translate-action"
              disabled={!g.zhDraft.trim() || busy}
              onClick={() => void ask()}
            >
              {busy ? <LoaderCircle size={16} className="spin" /> : <Languages size={17} />}
              {busy ? "正在翻译…" : "译成英语"}
            </Button>
          )}
          {g.translation && (
            <article ref={translation} className="word-card translation" aria-live="polite">
              <div className="translation-heading">
                <div className="kicker">英文参考</div>
                {lite && (
                  <button
                    className="fill-translation"
                    aria-label="填入输入框"
                    onClick={() => gotoInput(g, g.translation)}
                  >
                    填入 <ArrowUpRight size={15} />
                  </button>
                )}
              </div>
              <b lang="en">{g.translation}</b>
              <Rehearse g={g} line={g.translation} />
            </article>
          )}
        </>
      ) : current === "suggest" ? (
        <>
          {section(
            name ? "关于 " + name : "试试这样说",
            ready ? (
              <button className="refresh-examples" disabled={busy} onClick={() => void ask()}>
                {busy ? <LoaderCircle size={14} className="spin" /> : <RotateCw size={14} />}
                {busy ? "正在想…" : "换一组"}
              </button>
            ) : null,
          )}
          {lite && connection && (
            <small className="study-notice">物体、时间和天气将发给 {connection.model}，可能计费</small>
          )}
          {err && (
            <p className="warn-text" role="alert">
              {err}
            </p>
          )}
          <Examples key={examples[0]?.en} g={g} items={examples} />
          <details className="more-commands">
            <summary>
              <List size={17} /> 更多指令
              {tasks > 0 && <small>{tasks} 条进行中</small>}
              <ChevronDown size={17} />
            </summary>
            <Programs g={g} />
            {lite && <Commands g={g} basic={!ready} />}
          </details>
        </>
      ) : (
        <>
          {g.saved.length ? (
            section("我的词组", <small>{g.saved.length} 条</small>)
          ) : (
            <div className="study-empty">
              <img src="/guji.png" alt="" />
              <h3>还没有收藏</h3>
              <p>在对话里点书签，收藏喜欢的词组。</p>
            </div>
          )}
          {g.saved.map((s) => (
            <article key={s.text} className="word-card saved-entry">
              <Phrase g={g} part={s} line={s.line} />
              <b lang="en">{marked(s.line, [s])}</b>
              <Rehearse g={g} line={s.line} />
            </article>
          ))}
        </>
      )}
      {current === "translate" && err && (
        <p className="warn-text" role="alert">
          {err}
        </p>
      )}
      {!lite && <Voices g={g} />}
      <div className="study-links">
        <SoundOptions />
        <button data-tip="查看原话和自然说法" onClick={() => g.panel("log")}>
          <History size={17} />
          对话复盘
        </button>
      </div>
      {current === "suggest" && !ready && lite && (
        <div className="split study-more">
          <span>用 AI 换一组灵感</span>
          <AISettings g={g} learning />
        </div>
      )}
    </div>
  );
}
