import { Chat, ChatPortrait } from "./Chat";
import { AISettings } from "./AISettings";
import { Dictation } from "./Dictation";
import { dialogue, followUpLimit, setDialogue } from "../engine/dialogue";
import { useConnection, usingSite } from "../bridge/browserAI";
import { lite } from "../edition";
import {
  ArrowUp,
  Check,
  ChevronRight,
  Crosshair,
  MousePointer2,
  ChevronUp,
  Reply,
  LoaderCircle,
  Mic,
  Sparkles,
  Square,
  BookOpen,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { record } from "../bridge/voice";
import { useSound } from "../audio/mix";
import { useVoiceMode } from "../audio/voice";
import { cueCaption, silence } from "../bridge/reader";
import { Listen } from "./Reader";
import { acceptRemoval, keepObject, type Game, type Task } from "../engine/game";
import { one } from "../engine/types";
import { clean } from "../engine/properties";
import { gotoInput } from "./Atlas";
import { Btn } from "./controls";
function Answers({ g }: { g: Game }) {
  const w = g.words;
  const mode = useVoiceMode();
  const sound = useSound();
  const enabled = !sound.muted && !sound.off.includes("voice") && sound.volume.voice > 0;
  useEffect(() => {
    if (!g.arriving && !g.recording && enabled) return cueCaption(w.en);
  }, [w.en, g.arriving, g.recording, mode, enabled]);
  const recent = g.w.archive.at(-1);
  const review = recent && recent.origin !== "control" && recent.answer === clean(w.en, 500);
  const connection = useConnection();
  const quote = (!lite || connection) && review && recent.replyOnly ? recent : undefined;
  const open = () => {
    if (g.reportKey) g.panel("events");
    else if (w.no) g.seen(w.no);
    else g.panel("log");
  };
  return (
    <div className="answer shell">
      <button
        onClick={() => g.select("guji", true)}
        data-tip="找到咕叽"
        aria-label="找到咕叽"
        className="portrait"
      >
        <ChatPortrait />
      </button>
      <button
        className="lines"
        onClick={open}
        data-tip={g.reportKey ? "查看一夜变化" : w.no ? "查看原因" : "查看对话"}
      >
        {review && recent.origin === "voice" && (
          <span className="chat-echo" role="status" aria-label={"已识别 " + recent.request}>
            <Mic size={13} />
            <span lang="en">{recent.request}</span>
          </span>
        )}
        <strong lang="en">{w.en}</strong>
        {g.cn && <span>{w.cn}</span>}
        {g.reportKey && <span className="report-cta">看看推演结果 ↗</span>}
      </button>
      {quote && (
        <button className="compare" onClick={() => gotoInput(g, g.draft, quote)}>
          <Reply size={14} />
          回复
        </button>
      )}
      <Listen g={g} label="听咕叽说" text={w.en} />
      <ExpandChat g={g} />
    </div>
  );
}
function ExpandChat({ g }: { g: Game }) {
  return (
    <button
      className="tool expand-chat"
      aria-label="展开对话"
      data-tip="展开对话"
      aria-expanded={false}
      onClick={() => g.panel("log")}
    >
      <ChevronUp size={18} />
    </button>
  );
}
function JobLine({ g, j }: { g: Game; j: Task }) {
  const [s, time] = useState(0);
  const target = one(g.w, j.selected);
  useEffect(() => {
    const id = window.setInterval(() => time(Math.floor((performance.now() - j.start) / 1000)), 750);
    return () => clearInterval(id);
  }, [j]);
  return (
    <div className="jobs shell">
      <LoaderCircle size={18} className="spin" />
      <button className="dots-text" data-tip="查看创作队列" onClick={() => g.panel("log")}>
        <b>
          {j.label} · {s} 秒{g.queue.length ? " · 等待 " + g.queue.length : ""}
        </b>
        <span role="status">
          {target && target.name + " · "}
          {j.voice && (j.heard || j.text) && "已识别 · "}
          {j.heard || j.text || "语音已发送"}
        </span>
      </button>
      <button onClick={() => g.cancel(j)} className="cancel-creation">
        取消
      </button>
      <ExpandChat g={g} />
    </div>
  );
}
export function Composer({ g }: { g: Game }) {
  const connection = useConnection();
  const ref = useRef<HTMLTextAreaElement>(null);
  const audio = useRef<Awaited<ReturnType<typeof record>> | undefined>(undefined);
  const [armed, setArmed] = useState(false),
    [seconds, setSeconds] = useState(-1),
    [direct, force] = useState(false);
  const [service, setService] = useState<{
    provider: string;
    allowAudio: boolean;
    localSpeech: boolean;
  }>();
  useEffect(() => {
    if (lite) return;
    const controller = new AbortController();
    fetch("/status", { signal: controller.signal })
      .then((response) => response.json())
      .then(setService)
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const offline = lite || service?.provider === "off";
  const rec = lite ? g.recording : seconds >= 0,
    level = useRef<HTMLDivElement>(null),
    alive = useRef(true),
    rootId = useRef(g.book.id);
  // A previous creation may finish and take focus while the microphone is open.
  const speakingTo = useRef<string | undefined>(undefined);
  const captureTarget = () => {
    speakingTo.current = g.replyTo ? g.replyTo.selected : g.selected;
  };
  const restoreTarget = (id?: string) => {
    if (id && !one(g.w, id)) {
      g.toast("原来的对象已不在岛上，请重新选择。");
      return false;
    }
    if (g.selected !== id) {
      g.selected = id;
      g.notify();
    }
    return true;
  };
  const retry = (editOnly = false) => {
    if (g.failed && restoreTarget(g.failed.selected)) g.retry(editOnly);
  };
  const send = () => {
    if (g.draft.trim()) {
      if (g.recording) return;
      g.enqueue(g.draft, undefined, direct, undefined, g.replyTo, {
        connectionId: lite ? connection?.id : undefined,
      });
      force(false);
    }
  };
  const stop = (submit = true) => {
    const session = audio.current;
    if (!session) return;
    audio.current = undefined;
    setSeconds(-1);
    g.recording = false;
    g.notify();
    const { audio: clip, peak } = session();
    if (!submit) return;
    if (peak < 0.004 || clip.length < 7800) {
      g.toast("没听到完整的话，再试一次吧。");
      return;
    }
    if (!restoreTarget(speakingTo.current)) return;
    g.enqueue("", clip, direct, undefined, g.replyTo);
    force(false);
  };
  useEffect(() => {
    const id = window.setInterval(() => {
      if (audio.current) setSeconds((s) => Math.min(120, s + 1));
    }, 1000);
    const pause = () => {
      if (document.hidden) stop(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && audio.current) {
        event.stopPropagation();
        stop(false);
      }
    };
    document.addEventListener("visibilitychange", pause);
    document.addEventListener("keydown", escape, true);
    return () => {
      alive.current = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", pause);
      document.removeEventListener("keydown", escape, true);
      audio.current?.();
      g.recording = false;
    };
  }, []);
  useEffect(() => {
    if (seconds === 120 && audio.current) {
      // Release the microphone at the limit. Only a tap can submit the clip.
      const clip = audio.current();
      audio.current = () => clip;
    }
  }, [seconds]);
  useEffect(() => {
    if (g.book.id !== rootId.current) {
      stop(false);
      rootId.current = g.book.id;
      force(false);
    }
  }, [g.book.id]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = "0px";
      el.style.height = Math.min(el.scrollHeight, 124) + "px";
    }
  }, [g.draft, rec, g.tab]);
  const mic = async () => {
    if (armed) return;
    if (audio.current) return stop();
    if (service && !service.allowAudio && (!service.localSpeech || direct || g.replyTo)) {
      g.toast("语音创作未开启，请使用英文文字。");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      g.warn("浏览器无法使用麦克风。请在本机浏览器打开或使用键盘。");
      return;
    }
    setArmed(true);
    const book = g.book.id;
    try {
      silence();
      const session = await record((n) => {
        level.current?.style.setProperty("--voice", String(n));
      });
      if (!alive.current || book !== g.book.id || document.hidden || g.repair.issue) {
        session();
        return;
      }
      captureTarget();
      audio.current = session;
      g.recording = true;
      g.notify();
      setSeconds(0);
    } catch {
      g.warn("无法录音，请在浏览器中允许麦克风访问。你也可以直接输入。");
    } finally {
      setArmed(false);
    }
  };
  const reply = g.replyTo;
  const session = dialogue(reply);
  const latest = g.w.archive.at(-1);
  useLayoutEffect(() => {
    if (session && session.connectionId !== connection?.id) {
      g.replyTo = undefined;
      g.toast("AI 已切换，连续对话已结束。");
    }
  }, [g, session, connection?.id]);
  const target = one(g.w, rec ? speakingTo.current : reply ? reply.selected : g.selected);
  const removalQuestion =
    reply &&
    /[?？]/.test(reply.answer) &&
    /\b(remove|delete|replace|make room|clear away|take away|make space)\b/i.test(reply.answer);
  const suggest = (text: string) => {
    g.draftText(text);
    ref.current?.focus();
  };
  return (
    <div className={g.tab === "log" ? "composer chatting" : "composer"}>
      <div className="feedback" role="status" aria-atomic="true">
        {g.note && (
          <div className="toast" key={g.note.timer}>
            {g.note.sent && <Check size={16} aria-hidden="true" />}
            {g.note.message}
            {g.note.sent && <span lang="en">{g.note.sent}</span>}
          </div>
        )}
      </div>
      {g.tab === "log" && <Chat g={g} key={g.book.id} />}
      {g.moving ? (
        <div className="moving shell">
          点击画面放置 {one(g.w, g.selected)?.name}
          <button
            onClick={() => {
              g.moving = false;
              g.notify();
            }}
          >
            取消
          </button>
        </div>
      ) : g.error ? (
        <div className="warning shell" role="alert">
          <span>
            {g.failed?.voice && (g.failed.heard || g.failed.text) && (
              <b className="failed-echo">已识别 · {g.failed.heard || g.failed.text}</b>
            )}
            {g.error}
          </span>
          {!lite && g.failed && (!g.repair.notice || g.repair.notice.kind === "draft") && (
            <>
              <button onClick={() => retry(true)}>改写</button>
              {!g.repair.notice && <button onClick={() => retry()}>重试</button>}
            </>
          )}
          {!lite && g.repair.notice && (
            <button className="repair-open" onClick={() => g.repair.open(g.repair.notice)}>
              修复
            </button>
          )}
          {g.tab !== "log" && !rec && <ExpandChat g={g} />}
          <Btn icon={X} label="收起提示" fire={g.dismiss} size={16} />
        </div>
      ) : reply ? (
        <div className="rehearsal shell reply-context">
          <div>
            <small>
              {session ? `连续对话 · 第 ${session.earlier.length + 1}/${followUpLimit} 次` : "回复咕叽"}
              {rec && " · 正在听你说"}
            </small>
            <strong lang="en">
              {reply.answer}
              {session && g.cn && latest?.answer === reply.answer && latest.request === reply.request && (
                <span lang="zh">{latest.cn}</span>
              )}
            </strong>
            {!rec && (lite ? connection : service && !offline) && (
              <label className="follow-up">
                <input
                  type="checkbox"
                  aria-label="连续对话"
                  aria-describedby="dialogue-scope"
                  checked={!!session}
                  onChange={(e) => {
                    setDialogue(reply, e.currentTarget.checked, connection?.id);
                    g.notify();
                  }}
                />
                <span id="dialogue-scope">
                  {!session && `连续对话 ${followUpLimit} 次 · `}
                  {usingSite() ? "向本站 AI 发送原问题和上轮问答" : "向当前 AI 发送本段问答"}
                </span>
              </label>
            )}
            {removalQuestion && !rec && !g.draft && (
              <div className="reply-suggestions">
                <button onClick={() => suggest(acceptRemoval)}>同意并继续</button>
                <button onClick={() => suggest(keepObject)}>保留，换个办法</button>
              </div>
            )}
          </div>
          {g.tab !== "log" && !rec && <ExpandChat g={g} />}
          {!rec && (
            <Btn icon={X} label={session ? "结束连续对话" : "取消回复"} size={16} fire={g.cancelReply} />
          )}
        </div>
      ) : g.tab === "log" ? null : g.active ? (
        <JobLine g={g} j={g.active} key={g.active.start} />
      ) : g.rehearsal ? (
        <div className="rehearsal shell">
          <div>
            <small>{rec ? "正在听你说" : "跟着说 · 点麦克风开始"}</small>
            <strong lang="en">{g.rehearsal}</strong>
          </div>
          {!rec && (
            <>
              <Listen g={g} text={g.rehearsal} />
              <Listen g={g} text={g.rehearsal} slow />
              <ExpandChat g={g} />
              <Btn
                icon={X}
                label="收起提词"
                size={16}
                fire={() => {
                  g.rehearsal = "";
                  silence();
                  g.notify();
                }}
              />
            </>
          )}
        </div>
      ) : rec ? null : (
        g.showHint && <Answers g={g} />
      )}
      {target && !g.moving && (
        <div className="command-target shell" aria-live="polite">
          <button
            className="target-name"
            aria-label={"查看详情 " + target.name}
            data-tip="查看详情"
            disabled={rec}
            onClick={() => g.select(target.id)}
          >
            <Crosshair size={16} />
            <span>{reply ? "回复对象" : "已选中"}</span>
            <b>{target.name}</b>
            {!rec && <ChevronRight size={15} />}
          </button>
          {!rec && !reply && (
            <>
              <button aria-label={"轻触 " + target.name} onClick={() => g.touch(target.id)}>
                <MousePointer2 size={14} />
                轻触
              </button>
              <Btn icon={X} label="取消选择" size={16} fire={() => g.select()} />
            </>
          )}
        </div>
      )}
      <div className={"compose shell" + (rec ? " recording" : "")}>
        {lite ? (
          <Dictation
            g={g}
            captureTarget={captureTarget}
            restoreTarget={() => restoreTarget(speakingTo.current)}
          />
        ) : (
          <button
            className="mic"
            aria-label={seconds === 120 ? "发送语音" : rec ? "结束并发送语音" : "开始用英语说话"}
            onClick={mic}
            data-tip={
              seconds === 120
                ? "发送语音"
                : rec
                  ? "结束并发送"
                  : service?.allowAudio
                    ? "录音，原声可能发送给 AI"
                    : service?.localSpeech
                      ? "本机短句识别"
                      : "语音创作未开启"
            }
            disabled={armed}
          >
            {seconds === 120 ? (
              <ArrowUp size={21} />
            ) : rec ? (
              <Square fill="currentColor" size={18} />
            ) : armed ? (
              <LoaderCircle className="spin" />
            ) : (
              <Mic size={25} />
            )}
          </button>
        )}
        {rec ? (
          !lite && (
            <>
              <Btn icon={X} label="放弃录音" cls="voice-cancel" size={18} fire={() => stop(false)} />
              <div className="meter" ref={level} aria-hidden="true">
                {Array.from({ length: 19 }, (_, i) => (
                  <i key={i} style={{ "--k": Math.sin(17 * i) * 0.47 + 0.51 } as any} />
                ))}
              </div>
              <b className="seconds">
                <span>{service?.allowAudio ? "可发给 AI" : "本机识别"}</span>
                {seconds === 120 ? "已达上限" : seconds + "s / 120s"}
              </b>
            </>
          )
        ) : (
          <>
            <textarea
              rows={1}
              ref={ref}
              aria-label={lite ? "英语指令" : "创造指令或问题"}
              value={g.draft}
              onChange={(e) => g.draftText(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder={
                reply
                  ? "用英语回复…"
                  : target
                    ? "Make it bigger."
                    : g.active
                      ? "继续说，下一个想法是…"
                      : offline && !connection
                        ? "试试 Make it rain."
                        : "说出想法，或先点选物体…"
              }
            />
            <button
              className={lite ? "open-helper command-list" : "open-helper"}
              aria-label="英语助手"
              data-tip="英语助手"
              onClick={() => g.panel(g.tab === "english" ? undefined : "english")}
              aria-pressed={g.tab === "english"}
            >
              <BookOpen size={17} />
              <span>英语助手</span>
            </button>
            {lite ? (
              <AISettings g={g} />
            ) : (
              <Btn
                icon={Sparkles}
                off={!!reply}
                label={
                  offline
                    ? "本机模式 · 未配置 AI"
                    : reply
                      ? "回复将直接交给 AI"
                      : direct
                        ? "恢复自动选择"
                        : "直接使用 AI"
                }
                cls="force"
                pressed={direct || !!reply}
                fire={() => {
                  if (offline) return g.toast("本机模式。按 README 配置 AI 后即可自由创作。");
                  force(!direct);
                  g.toast(direct ? "已恢复自动选择" : "下一句直接交给 AI，不匹配本地快捷指令。");
                }}
              />
            )}
            <button
              className="send"
              data-tip="发送"
              aria-label="发送"
              disabled={!g.draft.trim() || g.recording}
              onClick={send}
            >
              {g.note?.sent && !g.draft ? <Check size={23} /> : <ArrowUp size={23} />}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
