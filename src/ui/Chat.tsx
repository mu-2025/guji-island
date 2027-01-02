import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ChevronDown,
  Clapperboard,
  Languages,
  LoaderCircle,
  MessageCirclePlus,
  Mic,
  Pencil,
  Reply,
  Search,
  Sparkles,
  Volume2,
  Wrench,
  X,
} from "lucide-react";
import { lite } from "../edition";
import { useConnection } from "../bridge/browserAI";
import { canStudy, type Entry } from "../bridge/english";
import { available } from "../cinema/memory";
import type { Game, Task } from "../engine/game";
import { fromChat } from "../engine/memories";
import type { Draft } from "../repair/types";
import { stamp } from "../engine/types";
import { Capacity, gotoInput } from "./Atlas";
import { Btn, labels } from "./controls";
import { Button } from "./primitives/functional";
import { Highlight } from "./primitives/Highlight";
import { Suggestion } from "./Learning";
import { Listen } from "./Reader";
import { hasOriginal } from "../engine/storage";
import { SavedVoice } from "./VoiceTracks";
import animation from "./guji-home.webp";
import still from "./guji-still.webp";

type ChatFilter = "all" | "replay" | "repair" | "chat";

// Only the active portrait plays the home animation. History uses its resting pose.
export function ChatPortrait() {
  return (
    <picture>
      <source media="(prefers-reduced-motion: no-preference)" srcSet={animation} />
      <img src={still} alt="" />
    </picture>
  );
}

function Unfinished({
  g,
  drafts,
  needle,
  forceOpen,
}: {
  g: Game;
  drafts: Draft[];
  needle: string;
  forceOpen?: boolean;
}) {
  if (!drafts.length) return null;
  return (
    <details className="chat-drafts" open={forceOpen ? true : undefined}>
      <summary>未完成的创作（{drafts.length}）</summary>
      {drafts.map((d) => (
        <div className="paper unfinished" key={d.id}>
          <p lang="en">
            <Highlight text={d.request} needle={needle} />
          </p>
          <div className="split">
            <button className="link" onClick={() => g.repair.open(d)}>
              <Wrench size={14} />
              修复
            </button>
            <button
              className="link"
              onClick={() => {
                g.dismiss();
                gotoInput(g, d.request);
              }}
            >
              改写
            </button>
            <button className="link danger" onClick={() => g.repair.discard(d)}>
              丢弃草稿
            </button>
          </div>
        </div>
      ))}
    </details>
  );
}

function Turn({
  g,
  item,
  index,
  connected,
  needle,
}: {
  g: Game;
  item: Entry;
  index: number;
  connected: boolean;
  needle: string;
}) {
  const shade = g.notes.enabled && fromChat(item);
  const experience = g.notes.enabled && item.origin==="typed" && item.take && item.turn &&
    item.status==="completed" && /'s roof is now [a-z ]+\.$/i.test(item.answer) &&
    !g.notes.page?.items.some(n=>n.kind==="paint" && n.take===item.take);
  const [expanded, expand] = useState(false);
  const [original, showOriginal] = useState(false);
  const [stored, setStored] = useState<string>();
  useEffect(() => {
    const key = item.recording;
    if (!key) return;
    let closed = false;
    void hasOriginal(key).catch(() => false).then((present) => {
      if (!closed) setStored(present ? key : undefined);
    });
    return () => { closed = true; };
  }, [item.recording, g.voiceRevision]);
  const availableVoice = stored && stored === item.recording;
  const turn = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!expanded && !original) return;
    const el = turn.current!;
    // Keep the question alongside the suggestion whenever both fit.
    const target =
      el.offsetHeight <= el.parentElement!.clientHeight ? el : el.querySelector(".chat-tools")!;
    target.scrollIntoView({ block: target === el ? "nearest" : "start" });
  }, [expanded, original, item.coach?.natural]);
  const study = canStudy(item);
  const voice = item.origin === "voice";
  const reply = study && item.replyOnly && connected;
  const pending = item.turn && g.w.orders?.find(o=>o.turn===item.turn);
  return (
    <article ref={turn} className="chat-turn" data-archive>
      <div
        className="chat-meta"
        title={[item.via, item.seconds != null && item.seconds.toFixed(1) + "s"]
          .filter(Boolean)
          .join(" · ")}
      >
        {stamp(item.time)}
        {voice && (
          <>
            <Mic size={13} />
            语音已识别
          </>
        )}
      </div>
      <div className="bubble mine" lang="en">
        <Highlight text={item.request} needle={needle} />
      </div>
      <div className="chat-tools">
        {available(g.w, g.snapshots, item) && (
          <button
            disabled={g.recording}
            aria-label={"回放创作 " + (index + 1)}
            onClick={() => g.watch(item)}
          >
            <Clapperboard size={14} />
            回放
          </button>
        )}
        {availableVoice && (
          <button aria-expanded={original} onClick={() => showOriginal(!original)}>
            <Volume2 size={14} />
            原声
          </button>
        )}
        {experience && (
          <Button variant="pale" disabled={g.recording} onClick={() => void g.notes.inspect(item)}>
            记住这次经历
          </Button>
        )}
        {shade && (
          <Button variant="pale" disabled={g.recording} onClick={() => g.notes.choose(shade, "chat")}>
            让咕叽记住
          </Button>
        )}
        {study && (
          <button disabled={g.recording} onClick={() => gotoInput(g, item.request)}>
            <Pencil size={13} />
            再编辑
          </button>
        )}
        {study && (
          <button
            className="suggestion-toggle"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            <Sparkles size={14} />
            自然表达
            <ChevronDown size={13} />
          </button>
        )}
      </div>
      {original && availableVoice && <SavedVoice g={g} id={stored} />}
      {expanded && <Suggestion g={g} item={item} />}
      <div className="guji-message">
        <img src={still} alt="咕叽" />
        <div className="bubble theirs">
          <div lang="en">
            <Highlight text={item.answer} needle={needle} />
          </div>
          {g.cn && item.cn && (
            <p>
              <Highlight text={item.cn} needle={needle} />
            </p>
          )}
        </div>
        <Listen g={g} text={item.answer} label={"朗读回复 " + (index + 1)} />
      </div>
      {pending && (
        <div className="chat-reply">
          <Button variant="pale" disabled={g.recording || !!g.active || !!g.queue.length}
            onClick={()=>g.follow.watch(pending.turn)}>跟进这次行动</Button>
        </div>
      )}
      {reply && (
        <div className="chat-reply">
          <button
            className="reply-button"
            disabled={g.recording}
            onClick={() => gotoInput(g, g.draft, item)}
          >
            <Reply size={14} />
            回复咕叽
          </button>
          {!lite && index === 0 && g.repair.canRepair(item.request, item.replyOnly?.selected) && (
            <button className="link" onClick={() => g.repair.absent(item)}>
              <Wrench size={14} />
              没造出来？
            </button>
          )}
          {!lite && index === 0 && <Capacity g={g} />}
        </div>
      )}
    </article>
  );
}

function Pending({ g, job }: { g: Game; job: Task }) {
  return (
    <div className="chat-turn">
      <div className="bubble mine">
        {job.voice && <Mic size={14} />}
        {job.voice && (job.heard || job.text) && "已识别 · "}
        {job.heard || job.text || "语音已发送"}
      </div>
      <div className="chat-tools">
        <LoaderCircle size={14} className="spin" />
        {job.label}
        <button className="cancel-creation" onClick={() => g.cancel(job)}>
          取消
        </button>
      </div>
    </div>
  );
}

export function Chat({ g }: { g: Game }) {
  const connection = useConnection();
  const list = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [following, follow] = useState(true);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ChatFilter>("all");
  const archive = g.w.archive;
  const needle = query.trim().toLowerCase();
  const searching = !!needle || filter !== "all";
  const drafts = lite ? [] : (g.book.unfinished ?? []);
  const matchedDrafts =
    filter === "all" || filter === "repair"
      ? drafts.filter((d) => !needle || d.request.toLowerCase().includes(needle))
      : [];
  const rows = archive.map((item, i) => ({ item, i, index: archive.length - i - 1 }));
  const filteredTurns =
    filter === "repair"
      ? []
      : rows.filter(({ item }) => {
          if (filter === "replay" && !available(g.w, g.snapshots, item)) return false;
          if (filter === "chat" && (!item.replyOnly || item.status === "failed")) return false;
          if (!needle) return true;
          return (
            item.request.toLowerCase().includes(needle) ||
            item.answer.toLowerCase().includes(needle) ||
            (g.cn && (item.cn || "").toLowerCase().includes(needle))
          );
        });
  const shown = filteredTurns.length + matchedDrafts.length;
  const countText =
    filter === "repair"
      ? `找到 ${matchedDrafts.length} 条待修复创作`
      : filteredTurns.length
        ? `找到 ${filteredTurns.length} 条对话` +
          (matchedDrafts.length ? `，另有 ${matchedDrafts.length} 条待修复创作` : "")
        : `找到 ${matchedDrafts.length} 条待修复创作`;
  const emptyText =
    filter === "repair"
      ? needle
        ? "没有匹配的待修复创作。"
        : "没有待修复的创作。"
      : filter === "replay"
        ? "没有匹配的可回放对话。"
        : filter === "chat"
          ? "没有匹配的纯问答。"
          : "没有找到匹配的对话。";
  const filters: [ChatFilter, string][] = lite
    ? [
        ["all", "全部"],
        ["replay", "有回放"],
        ["chat", "纯问答"],
      ]
    : [
        ["all", "全部"],
        ["replay", "有回放"],
        ["repair", "待修复"],
        ["chat", "纯问答"],
      ];
  // A rotation or a growing input can resize the viewport without a new turn.
  useLayoutEffect(() => {
    if (!following) return;
    const el = list.current!;
    const resize = new ResizeObserver(() => {
      el.scrollTop = el.scrollHeight;
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, [following]);
  const latest = archive.at(-1);
  const pending = g.queue.at(-1) || g.active;
  useLayoutEffect(() => {
    const el = list.current!;
    if (following) el.scrollTop = el.scrollHeight;
  }, [following, latest, pending, pending?.heard, g.cn, g.active, g.active?.heard, g.recording]);
  useLayoutEffect(() => {
    follow(!searching);
  }, [searching]);
  useLayoutEffect(() => {
    if (!searching) return;
    const el = list.current;
    if (!el) return;
    const turns = el.querySelectorAll<HTMLElement>(".chat-turn[data-archive]");
    const last = turns[turns.length - 1];
    if (last) last.scrollIntoView({ block: "nearest" });
    else el.scrollTop = 0;
  }, [searching, needle, filter]);
  return (
    <section id="conversation" className="chat shell" aria-label={labels.log}>
      <div className="chat-head">
        <ChatPortrait />
        <h2>{labels.log}</h2>
        {g.hasSession && !g.recording && !g.active && !g.queue.length && (
          <Btn
            icon={MessageCirclePlus}
            label="新话题"
            tip="开启新话题，不再携带之前的对话"
            fire={g.newTopic}
            size={17}
          />
        )}
        <Btn
          icon={Languages}
          label={g.cn ? "隐藏中文" : "显示中文"}
          fire={g.toggleChinese}
          pressed={g.cn}
          size={18}
        />
        <Btn icon={ChevronDown} label="收起对话" cls="fold-chat" fire={() => g.panel()} />
      </div>
      <div className="chat-filter">
        <label className="search chat-search">
          <Search size={15} />
          <input
            ref={searchInput}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.preventDefault();
                e.stopPropagation();
                setQuery("");
              }
            }}
            aria-label="搜索对话"
            placeholder="搜索指令或回复"
          />
          {query && (
            <button
              type="button"
              className="chat-search-clear"
              aria-label="清除搜索"
              onClick={() => {
                setQuery("");
                searchInput.current?.focus();
              }}
            >
              <X size={14} />
            </button>
          )}
        </label>
        <div className="options chat-filters" role="group" aria-label="筛选对话">
          {filters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {searching && shown > 0 && (
        <div className="chat-result" role="status" aria-live="polite">
          {countText}
        </div>
      )}
      <div
        className="chat-scroll"
        ref={list}
        role="log"
        aria-label="对话内容"
        onScroll={(e) => {
          if (searching) return;
          const el = e.currentTarget;
          follow(el.scrollHeight - el.scrollTop - el.clientHeight < 28);
        }}
      >
        {!archive.length && !g.active && !searching && (
          <div className="guji-message">
            <img src={still} alt="咕叽" />
            <div className="bubble theirs">
              <div lang="en">{g.words.en}</div>
              {g.cn && <p>{g.words.cn}</p>}
            </div>
          </div>
        )}
        {searching && shown === 0 && <p className="chat-empty">{emptyText}</p>}
        {filteredTurns.map(({ item, i, index }) => (
          <Turn
            key={i + "-" + item.time + "-" + item.request.slice(0, 42)}
            g={g}
            item={item}
            index={index}
            connected={!lite || !!connection}
            needle={needle}
          />
        ))}
        {!lite && (
          <Unfinished
            g={g}
            drafts={matchedDrafts}
            needle={needle}
            forceOpen={filter === "repair" || !!needle}
          />
        )}
        {!searching && g.active && <Pending g={g} job={g.active} />}
        {!searching && g.queue.map((job, i) => <Pending key={i} g={g} job={job} />)}
      </div>
      {!following && !searching && (
        <button className="chat-latest" onClick={() => follow(true)}>
          <ArrowDown size={14} />
          回到最新
        </button>
      )}
    </section>
  );
}
