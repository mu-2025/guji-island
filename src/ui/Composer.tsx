import { studioStatus } from "../bridge/protocol";
import { Chat, ChatPortrait } from "./Chat";
import { Memories, NoteUse } from "./Memories";
import { AISettings } from "./AISettings";
import { useDictation } from "../bridge/dictation";
import { Dictation } from "./Dictation";
import { useConnection, usingSite } from "../bridge/browserAI";
import { conversationLimit } from "../engine/dialogue";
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
  MessageCirclePlus,
  Mic,
  Sparkles,
  BookOpen,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useVoiceInput } from "./voice/useVoiceInput";
import { VoiceControl } from "./voice/VoiceControl";
import { useVoiceLevel } from "./voice/VoiceBubble";
import { record } from "../bridge/voice";
import { useSound } from "../audio/mix";
import { useVoiceMode } from "../audio/voice";
import { cueCaption, silence } from "../bridge/reader";
import { Listen } from "./Reader";
import { acceptRemoval, keepObject, type Game, type Task } from "../engine/game";
import { colorName } from "../engine/colors";
import { one } from "../engine/types";
import { clean } from "../engine/properties";
import { gotoInput } from "./Atlas";
import { Btn } from "./controls";
import { Button } from "./primitives/functional";
function Answers({ g }: { g: Game }) {
  const w = g.words;
  const mode = useVoiceMode();
  const sound = useSound();
  const enabled = !sound.muted && !sound.off.includes("voice") && sound.volume.voice > 0;
  useEffect(() => {
    if (!w.localOnly && !g.arriving && !g.recording && enabled) return cueCaption(w.en);
  }, [w.en, w.localOnly, g.arriving, g.recording, mode, enabled]);
  const recent = g.w.archive.at(-1);
  const review =
    !w.localOnly && recent && recent.origin !== "control" && recent.answer === clean(w.en, 500);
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
      {!w.localOnly && <Listen g={g} label="听咕叽说" text={w.en} />}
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
  const dictation = useDictation();
  const voice = useVoiceInput(g, ref);
  const audio = useRef<
    | {
        controller: AbortController;
        stop?: Awaited<ReturnType<typeof record>>;
        timer?: number;
      }
    | undefined
  >(undefined);
  const [phase, setPhase] = useState<"idle" | "starting" | "listening" | "limit">("idle");
  const [direct, force] = useState(false);
  const [service, setService] = useState<{
    provider: string;
    allowAudio: boolean;
    localSpeech: boolean;
  }>();
  useEffect(() => {
    if (lite) return;
    const controller = new AbortController();
    studioStatus(controller.signal)
      .then(setService)
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const offline = lite || service?.provider === "off";
  const rec = g.recording;
  const level = useVoiceLevel();
  const rootId = useRef(g.book.id);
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
    clearTimeout(session.timer);
    setPhase("idle");
    g.recording = false;
    g.notify();
    if (!submit || !session.stop) {
      session.controller.abort();
      return;
    }
    const { audio: clip, peak } = session.stop();
    if (peak < 0.004 || clip.length < 7800) {
      g.toast("没听到完整的话，再试一次吧。");
      return;
    }
    if (!restoreTarget(speakingTo.current)) return;
    g.enqueue("", clip, direct, undefined, g.replyTo);
    force(false);
  };
  useEffect(() => {
    if (lite || dictation) return;
    const cancel = () => stop(false);
    const pause = () => {
      if (document.hidden) cancel();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && audio.current) {
        event.stopPropagation();
        cancel();
      }
    };
    window.addEventListener("pagehide", cancel);
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", pause);
    document.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pagehide", cancel);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", pause);
      document.removeEventListener("keydown", escape, true);
      cancel();
    };
  }, [dictation]);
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
  const mic = async (held: () => boolean) => {
    if (audio.current) return;
    if (service && !service.allowAudio && (!service.localSpeech || direct || g.replyTo)) {
      g.toast("语音创作未开启，请使用英文文字。");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      g.warn("浏览器无法使用麦克风。请在本机浏览器打开或使用键盘。");
      return;
    }
    if (!(await voice.prepare(held)) || !held()) return;
    const controller = new AbortController();
    const book = g.book.id;
    silence();
    captureTarget();
    audio.current = { controller };
    g.recording = true;
    setPhase("starting");
    g.notify();
    try {
      const finish = await record(level.update, 120, controller.signal);
      if (controller.signal.aborted) return;
      if (book !== g.book.id || document.hidden || g.repair.issue) return stop(false);
      audio.current.stop = finish;
      audio.current.timer = window.setTimeout(() => {
        if (audio.current?.controller !== controller) return;
        const clip = finish();
        audio.current.stop = () => clip;
        setPhase("limit");
      }, 120000);
      setPhase("listening");
    } catch {
      if (controller.signal.aborted) return;
      voice.resetPermission();
      stop(false);
      g.warn("无法录音，请在浏览器中允许麦克风访问。你也可以直接输入。");
    }
  };
  const reply = g.replyTo;
  const memory = g.notes.selected;
  const pendingColor = g.notes.pendingColor;
  const savedColor = g.notes.preference?.word;
  const houses = g.follow.houses;
  const canContinue = lite ? !!connection : !!service && !offline;
  const siteMode = lite && usingSite();
  const recipient = siteMode ? "本站 AI" : lite ? "当前 AI" : "本机 AI";
  const continuing = g.continuing;
  const turns = g.dialogueTurns;
  const showDialogueBar =
    continuing &&
    !reply &&
    !memory &&
    !g.active &&
    !g.moving &&
    !g.error &&
    !rec &&
    g.tab !== "log" &&
    !houses.length;
  const showMemoryUpdate =
    !!pendingColor &&
    !!savedColor &&
    pendingColor !== savedColor &&
    g.notes.enabled &&
    !memory &&
    !reply &&
    !g.active &&
    !g.moving &&
    !g.error &&
    !rec &&
    g.tab !== "log" &&
    !houses.length;
  const houseChoice = !!houses.length && (
    <div className="topic-choice" role="group" aria-label="选择小屋">
      <strong role="alert">请选中一座小屋。<span lang="en">Which house?</span></strong>
      <div>
        {houses.map(({ id, name, e }, i) => (
          <Button variant="pale" key={id} onClick={() => {
            g.follow.pick(id);
            ref.current?.focus();
          }}>
            {name}{houses.some((h, j) => j !== i && h.name === name) &&
              ` · ${i+1} (${Math.round(e.x)}, ${Math.round(e.z)})`}
          </Button>
        ))}
        <Button variant="pale" onClick={() => {
          g.follow.cancelHouse();
          g.notify();
          ref.current?.focus();
        }}>取消补选</Button>
      </div>
    </div>
  );
  useLayoutEffect(() => {
    if (memory && memory.connectionId !== connection?.id) g.notes.revoke();
    g.syncConnection(connection?.id);
  }, [g, memory, connection?.id]);
  const target = one(g.w, rec ? speakingTo.current : reply ? reply.selected : g.selected);
  const removalQuestion = reply && g.canReplace(reply, connection?.id);
  const suggest = (text: string) => {
    g.draftText(text);
    ref.current?.focus();
  };
  return (
    <div className={"composer" + (g.tab === "log" ? " chatting" : "") + (rec ? " voicing" : "")}>
      <div className="feedback" role="status" aria-atomic="true">
        {g.note && (
          <div className="toast" key={g.note.timer}>
            {g.note.sent && <Check size={16} aria-hidden="true" />}
            {g.note.message}
            {g.note.sent && <span lang="en">{g.note.sent}</span>}
          </div>
        )}
      </div>
      <Memories g={g} />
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
            <small>{rec ? "回复咕叽 · 正在听你说" : "回复咕叽"}</small>
            {houseChoice || <strong lang="en">{reply.answer}</strong>}
            {!rec && !removalQuestion && !houses.length && canContinue && (
              <div className="reply-continue">
                <Button
                  variant="pale"
                  className={"continue-toggle" + (continuing ? " active" : "")}
                  aria-pressed={continuing}
                  aria-describedby="dialogue-scope"
                  onClick={() => {
                    g.toggleContinue(lite ? connection?.id : undefined);
                    ref.current?.focus();
                  }}
                >
                  <MessageCirclePlus size={14} aria-hidden />
                  接着聊
                </Button>
                <span id="dialogue-scope" className="reply-scope">
                  {continuing
                    ? siteMode
                      ? "已开启 · 向本站 AI 发送原问题和上轮问答"
                      : `已开启 · 向${recipient} 携带最近 ${conversationLimit} 轮问答`
                    : siteMode
                      ? "默认单次；开启后向本站 AI 发送原问题和上轮问答"
                      : `默认单次；开启后向${recipient} 携带最近 ${conversationLimit} 轮问答`}
                </span>
              </div>
            )}
            {removalQuestion && !rec && !g.draft && (
              <div className="reply-suggestions">
                <button onClick={() => suggest(acceptRemoval)}>同意并继续</button>
                <button onClick={() => suggest(keepObject)}>保留，换个办法</button>
              </div>
            )}
          </div>
          {g.tab !== "log" && !rec && <ExpandChat g={g} />}
          {!rec && <Btn icon={X} label="取消回复" size={16} fire={g.cancelReply} />}
        </div>
      ) : g.tab === "log" ? null : g.active ? (
        <JobLine g={g} j={g.active} key={g.active.start} />
      ) : houseChoice && !rec && !g.tab ? (
        <div className="rehearsal shell reply-context">
          <div>
            <small>选好后请再按发送</small>
            {houseChoice}
          </div>
        </div>
      ) : g.rehearsal ? (
        <div className="rehearsal shell">
          <div>
            <small>{rec ? "正在听你说" : "跟着说 · 按住麦克风"}</small>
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
        !memory && g.showHint && <Answers g={g} />
      )}
      {memory && !rec && !g.tab && <NoteUse g={g} />}
      {showDialogueBar && (
        <div className="dialogue-bar shell" role="status">
          <span>
            {turns > 0
              ? siteMode
                ? `接着聊 · 第 ${turns} 轮 · 向本站 AI 附带原问题与上轮`
                : `接着聊 · ${turns}/${conversationLimit} 轮 · ${recipient}`
              : `接着聊 · 新话题 · ${recipient}`}
          </span>
          <div className="dialogue-bar-actions">
            {turns > 0 && (
              <Button
                variant="pale"
                onClick={() => {
                  g.newTopic();
                  ref.current?.focus();
                }}
              >
                新话题
              </Button>
            )}
            <Button
              variant="pale"
              onClick={() => {
                g.endChat();
                ref.current?.focus();
              }}
            >
              结束
            </Button>
          </div>
        </div>
      )}
      {showMemoryUpdate && (
        <div className="memory-update shell" role="status">
          <span>
            已记住{colorName(savedColor)}，要更新为{colorName(pendingColor)}吗？
          </span>
          <Button variant="pale" onClick={() => g.notes.choose(pendingColor, "chat")}>
            更新记忆
          </Button>
          <Btn icon={X} label="暂不更新" size={16} fire={g.notes.dismissSuggestion} />
        </div>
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
        {!rec && (
          <>
            <div className="voice-field" onPointerDown={memory ? undefined : voice.onPointerDown}>
              <textarea
                onFocus={memory ? undefined : voice.onFocus}
                onBlur={memory ? undefined : voice.onBlur}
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
                  memory
                    ? g.notes.prompt(memory.note)
                    : voice.placeholder ||
                      (reply
                        ? "用英语回复…"
                        : target
                          ? "Make it bigger."
                          : g.active
                            ? "继续说，下一个想法是…"
                            : voice.intro && (lite || dictation || service?.allowAudio || service?.localSpeech)
                              ? "轻点打字，按住说话"
                              : offline && !connection
                                ? "试试 Make it rain."
                                : "说出想法，或先点选物体…")
                }
              />
            </div>
            {!memory && <div className="compose-tools" role="group" aria-label="输入辅助">
              <button
                className="tool open-helper"
                aria-label="英语助手"
                data-tip="英语助手"
                onClick={() => g.panel(g.tab === "english" ? undefined : "english")}
                aria-pressed={g.tab === "english"}
              >
                <BookOpen size={20} />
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
            </div>}
          </>
        )}
        {!rec && g.draft.trim() ? (
          <button className="send" data-tip="发送" aria-label="发送" disabled={!!houses.length} onClick={send}>
            <ArrowUp size={23} />
          </button>
        ) : memory ? null : lite || dictation ? (
          <Dictation
            input={voice}
            g={g}
            captureTarget={captureTarget}
            restoreTarget={() => restoreTarget(speakingTo.current)}
          />
        ) : (
          <VoiceControl
            input={voice}
            phase={phase}
            label="开始用英语说话"
            tip={
              service?.allowAudio
                ? "按住录音，原声可能发送给 AI"
                : service?.localSpeech
                  ? "按住录音，本机短句识别"
                  : "语音创作未开启"
            }
            cancelLabel="放弃录音"
            maySendAudio={service?.allowAudio}
            level={level.ref}
            start={mic}
            stop={() => stop()}
            cancel={() => stop(false)}
          />
        )}
      </div>
    </div>
  );
}
