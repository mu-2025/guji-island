import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ChevronDown,
  Clapperboard,
  Languages,
  LoaderCircle,
  Mic,
  Pencil,
  Reply,
  Sparkles,
  Volume2,
  Wrench,
} from "lucide-react";
import { lite } from "../edition";
import { useConnection } from "../bridge/browserAI";
import { canStudy, type Entry } from "../bridge/english";
import { available } from "../cinema/memory";
import type { Game, Task } from "../engine/game";
import { stamp } from "../engine/types";
import { Capacity, gotoInput } from "./Atlas";
import { Btn, labels } from "./controls";
import { Suggestion } from "./Learning";
import { Listen } from "./Reader";
import { SavedVoice } from "./VoiceTracks";
import animation from "./guji-home.webp";
import still from "./guji-still.webp";

// Only the active portrait plays the home animation. History uses its resting pose.
export function ChatPortrait() {
  return (
    <picture>
      <source media="(prefers-reduced-motion: no-preference)" srcSet={animation} />
      <img src={still} alt="" />
    </picture>
  );
}

function Unfinished({ g }: { g: Game }) {
  if (!g.book.unfinished?.length) return null;
  return (
    <details className="chat-drafts">
      <summary>未完成的创作（{g.book.unfinished.length}）</summary>
      {g.book.unfinished.map((d) => (
        <div className="paper unfinished" key={d.id}>
          <p lang="en">{d.request}</p>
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
}: {
  g: Game;
  item: Entry;
  index: number;
  connected: boolean;
}) {
  const [expanded, expand] = useState(false);
  const [original, showOriginal] = useState(false);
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
  return (
    <article ref={turn} className="chat-turn">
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
        {item.request}
      </div>
      <div className="chat-tools">
        {!lite && available(g.w, g.snapshots, item) && (
          <button
            disabled={g.recording}
            aria-label={"回放创作 " + (index + 1)}
            onClick={() => g.watch(item)}
          >
            <Clapperboard size={14} />
            回放
          </button>
        )}
        {!lite && item.recording && (
          <button aria-expanded={original} onClick={() => showOriginal(!original)}>
            <Volume2 size={14} />
            原声
          </button>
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
      {!lite && original && item.recording && <SavedVoice g={g} id={item.recording} />}
      {expanded && <Suggestion g={g} item={item} />}
      <div className="guji-message">
        <img src={still} alt="咕叽" />
        <div className="bubble theirs">
          <div lang="en">{item.answer}</div>
          {g.cn && item.cn && <p>{item.cn}</p>}
        </div>
        <Listen g={g} text={item.answer} label={"朗读回复 " + (index + 1)} />
      </div>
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
          {!lite && index === 0 && (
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
  const [following, follow] = useState(true);
  const archive = g.w.archive;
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
  return (
    <section id="conversation" className="chat shell" aria-label={labels.log}>
      <div className="chat-head">
        <ChatPortrait />
        <h2>{labels.log}</h2>
        <Btn
          icon={Languages}
          label={g.cn ? "隐藏中文" : "显示中文"}
          fire={g.toggleChinese}
          pressed={g.cn}
          size={18}
        />
        <Btn icon={ChevronDown} label="收起对话" cls="fold-chat" fire={() => g.panel()} />
      </div>
      <div
        className="chat-scroll"
        ref={list}
        role="log"
        aria-label="对话内容"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow(el.scrollHeight - el.scrollTop - el.clientHeight < 28);
        }}
      >
        {!archive.length && !g.active && (
          <div className="guji-message">
            <img src={still} alt="咕叽" />
            <div className="bubble theirs">
              <div lang="en">{g.words.en}</div>
              {g.cn && <p>{g.words.cn}</p>}
            </div>
          </div>
        )}
        {archive.map((item, i) => (
          <Turn
            key={i + "-" + item.time + "-" + item.request.slice(0, 42)}
            g={g}
            item={item}
            index={archive.length - i - 1}
            connected={!lite || !!connection}
          />
        ))}
        {!lite && <Unfinished g={g} />}
        {g.active && <Pending g={g} job={g.active} />}
        {g.queue.map((job, i) => (
          <Pending key={i} g={g} job={job} />
        ))}
      </div>
      {!following && (
        <button className="chat-latest" onClick={() => follow(true)}>
          <ArrowDown size={14} />
          回到最新
        </button>
      )}
    </section>
  );
}
