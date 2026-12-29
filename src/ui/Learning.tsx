import { Programs } from "./Programs";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Clapperboard,
  Bookmark,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  ArrowRight,
  Mic,
  Languages,
  BookOpen,
  RotateCw,
  LoaderCircle,
  Lightbulb,
  Pencil,
  Wrench,
  Reply,
  Sparkles,
} from "lucide-react";
import { SavedVoice } from "./VoiceTracks";
import { available } from "../cinema/memory";
import type { Game } from "../engine/game";
import { type Coaching, type Chunk, one, stamp } from "../engine/types";
import {
  type Entry,
  type Example,
  canStudy,
  knownPhrases,
  ideas,
  translate,
  revise,
} from "../bridge/english";
import { SoundOptions } from "./Sound";
import { Listen, Voices } from "./Reader";
import { Capacity, gotoInput, section } from "./Atlas";
function busyMessage(e: unknown) {
  return e instanceof Error && e.name !== "TimeoutError" ? e.message : "本机助手响应较慢，请稍后重试。";
}
function Rehearse({ g, line, short = false }: { g: Game; line: string; short?: boolean }) {
  return (
    <div className="listen-row">
      <Listen g={g} text={line} label="听正常语速">
        {short ? undefined : "听一遍"}
      </Listen>
      <Listen g={g} text={line} slow label="听慢速">
        {short ? undefined : "慢速"}
      </Listen>
      <button className="rehearse" onClick={() => g.practice(line)} data-tip="跟读练习">
        <Mic size={15} />
        跟着说
      </button>
    </div>
  );
}
function ExampleCard({ g, item }: { g: Game; item: Example }) {
  return (
    <article className="word-card">
      <b lang="en">{item.en}</b>
      <p>{item.cn}</p>
      <Rehearse g={g} line={item.en} short />
    </article>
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
export function StudyEntry({ g, item, index }: { g: Game; item: Entry; index: number }) {
  const [busy, set] = useState(false),
    [err, warn] = useState("");
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => active.current?.abort(), []);
  const study = canStudy(item);
  const actions = study && item.replyOnly && (
    <div className="turn-actions">
      <button className="reply-button" onClick={() => gotoInput(g, g.draft, item)}>
        <Reply size={15} />
        回复咕叽
      </button>
      {index === 0 && (
        <button className="link" onClick={() => g.repair.absent(item)}>
          <Wrench size={14} />
          没造出来？
        </button>
      )}
    </div>
  );
  const replay = available(g.w, g.snapshots, item) && (
    <button
      className="watch-reel"
      disabled={g.recording}
      aria-label={"回放创作 " + (index + 1)}
      onClick={() => g.watch(item)}
    >
      <Clapperboard size={14} />
      回放
    </button>
  );
  const [expanded, expand] = useState(g.compare && index === 0);
  const go = async () => {
    if (busy) return;
    set(true);
    warn("");
    const ac = (active.current = new AbortController()),
      book = g.book.id;
    try {
      const c = await revise(item, ac.signal);
      if (book === g.book.id && !ac.signal.aborted) {
        const stored = g.w.archive.findLast(
          (q) => q.request === item.request && q.time === item.time && q.answer === item.answer,
        );
        if (stored) {
          stored.coach = c;
          g.persist();
          g.notify();
        }
      }
    } catch (e) {
      if (!ac.signal.aborted) warn(busyMessage(e));
    } finally {
      set(false);
    }
  };
  if (!expanded) {
    const Method = item.origin === "voice" ? Mic : MessageCircle;
    return (
      <div className="brief-turn">
        {replay}
        <button
          className="turn-preview"
          onClick={() => expand(true)}
          aria-expanded={false}
          aria-label={"查看对话 " + (index + 1) + " · " + item.request.slice(0, 48)}
        >
          <span>
            <Method size={14} />
            {stamp(item.time)}
            <ChevronDown size={16} />
          </span>
          <b lang="en">{item.request}</b>
          <span className="brief-answer" lang="en">
            {item.answer}
          </span>
        </button>
        {actions}
      </div>
    );
  }
  return (
    <div className="paper study">
      <div className="split">
        <button
          className="link collapse-turn"
          aria-expanded="true"
          aria-label={"收起对话 " + (index + 1)}
          onClick={() => expand(false)}
        >
          <ChevronUp size={15} />
          <small>
            {stamp(item.time)}
            {item.seconds != null ? " · " + item.seconds.toFixed(1) + "s" : ""}
          </small>
        </button>
        {replay}
        {study && (
          <button className="link" onClick={() => gotoInput(g, item.request)}>
            <Pencil size={13} />
            再编辑
          </button>
        )}
      </div>
      <div className="small-label">
        {!study ? "世界操作" : item.origin === "voice" ? "你的原话 · 语音转写" : "你的原话"}
      </div>
      <p className="original">{item.request}</p>
      {item.recording && <SavedVoice g={g} id={item.recording} />}
      {study &&
        (item.coach ? (
          <Contrast g={g} coaching={item.coach} />
        ) : (
          <button onClick={go} className="link" disabled={busy}>
            {busy ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={15} />}
            {busy ? "本机正在整理…" : "整理自然说法"}
          </button>
        ))}
      {err && <p className="warn-text">{err}</p>}
      <div className="response">
        <div className="split">
          <small>咕叽{item.via ? " · " + item.via : ""}</small>
          <Listen g={g} text={item.answer} label={"朗读回复 " + (index + 1)} />
        </div>
        <b>{item.answer}</b>
        <p>{item.cn}</p>
      </div>
      {actions && <Capacity g={g} />}
      {actions}
    </div>
  );
}
export function English({ g }: { g: Game }) {
  const [busy, set] = useState(false),
    [err, warn] = useState(""),
    [extra, more] = useState<Example[]>();
  const selected = g.selected;
  const active = useRef<AbortController | undefined>(undefined);
  const current = g.lessonTab;
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    more(undefined);
  }, [selected]);
  function switchTab(next: Game["lessonTab"]) {
    active.current?.abort();
    set(false);
    warn("");
    g.lessonTab = next;
    g.notify();
  }
  async function ask() {
    if (busy) return;
    const ac = (active.current = new AbortController()),
      prompt = g.zhDraft;
    set(true);
    warn("");
    try {
      if (current === "translate") {
        const en = await translate(prompt, ac.signal);
        if (!ac.signal.aborted && prompt === g.zhDraft) {
          g.translation = en;
          g.notify();
        }
      } else {
        const next = await ideas(g.w, g.library, g.selected, ac.signal);
        if (!ac.signal.aborted && selected === g.selected) more(next);
      }
    } catch (e) {
      if (!ac.signal.aborted) warn(busyMessage(e));
    } finally {
      if (!ac.signal.aborted) set(false);
    }
  }
  const name = one(g.w, selected)?.name;
  return (
    <div className="learning">
      <Programs g={g} />
      <div className="options lang-tabs">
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
          <h3>你想怎么说？</h3>
          <p>这里可以写中文。翻译只供你参考，不会改变世界。</p>
          <textarea
            className="field thought"
            rows={3}
            maxLength={460}
            aria-label="中文想法"
            value={g.zhDraft}
            placeholder="先用中文写下你的想法…"
            onChange={(e) => {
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
          <button
            className="action wide"
            disabled={!g.zhDraft.trim() || busy}
            onClick={() => void ask()}
          >
            {busy ? <LoaderCircle size={16} className="spin" /> : <Languages size={17} />}
            {busy ? "正在本机翻译…" : "译成英语"}
          </button>
          {g.translation && (
            <article className="word-card translation">
              <div className="kicker">英文参考</div>
              <b lang="en">{g.translation}</b>
              <Rehearse g={g} line={g.translation} />
            </article>
          )}
        </>
      ) : current === "suggest" ? (
        <>
          {section(
            name ? "关于 " + name : "从一个想法开始",
            <button className="link" disabled={busy} onClick={() => void ask()}>
              {busy ? <LoaderCircle size={14} className="spin" /> : <RotateCw size={14} />}
              {busy ? "正在想…" : "换一组"}
            </button>,
          )}
          {(extra || knownPhrases(g.w, g.library, g.selected)).map((q, i) => (
            <ExampleCard g={g} key={i} item={q} />
          ))}
          <p>先选中岛上的角色，再打开这里，可以看到更贴合它的表达。</p>
        </>
      ) : (
        <>
          {section("我的词组", <small>{g.saved.length} 条</small>)}
          {!g.saved.length && <p>在对话记录中点词组旁的小书签，下次就能在这里找到它。</p>}
          {g.saved.map((s) => (
            <article key={s.text} className="word-card saved-entry">
              <Phrase g={g} part={s} line={s.line} />
              <b lang="en">{marked(s.line, [s])}</b>
              <Rehearse g={g} line={s.line} short />
            </article>
          ))}
        </>
      )}
      {err && (
        <p className="warn-text" role="alert">
          {err}
        </p>
      )}
      <Voices g={g} />
      <SoundOptions />
      <button className="action wide pale" onClick={() => g.panel("log")}>
        <BookOpen size={16} />
        查看原话和自然说法
        <ArrowRight size={16} />
      </button>
    </div>
  );
}
