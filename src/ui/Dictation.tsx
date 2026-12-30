import { Mic, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Game } from "../engine/game";
import { useConnection } from "../bridge/browserAI";
import { silence } from "../bridge/reader";
import { Sheet } from "./Sheet";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
};
type SpeechConstructor = new () => Recognition;
function recognitionAPI() {
  const browser = window as Window & {
    SpeechRecognition?: SpeechConstructor;
    webkitSpeechRecognition?: SpeechConstructor;
  };
  return window.isSecureContext && (browser.SpeechRecognition || browser.webkitSpeechRecognition);
}
const errors: Record<string, string> = {
  "not-allowed": "没有麦克风权限。请检查浏览器和系统的麦克风权限，或改用键盘。",
  "service-not-allowed": "浏览器不允许使用识别服务，请改用键盘。",
  "no-speech": "没听到声音，请再试一次。",
  "audio-capture": "麦克风不可用，请检查设备或改用键盘。",
  network: "语音识别服务连接失败，请检查网络或改用键盘。",
  "language-not-supported": "此浏览器未提供英语识别，请改用键盘。",
};
let consent = false;

export function Dictation({
  g,
  captureTarget,
  restoreTarget,
}: {
  g: Game;
  captureTarget: () => void;
  restoreTarget: () => boolean;
}) {
  const [ask, show] = useState(false);
  const [phase, setPhase] = useState<"listening" | "ready" | "waiting">("listening");
  const [transcript, setTranscript] = useState("");
  const connection = useConnection();
  const session = useRef<{ stop: () => void; cancel: () => void } | undefined>(undefined);
  useEffect(() => {
    const cancel = () => session.current?.cancel();
    const hide = () => {
      if (document.hidden) cancel();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && session.current) {
        event.stopImmediatePropagation();
        cancel();
      }
    };
    window.addEventListener("pagehide", cancel);
    document.addEventListener("visibilitychange", hide);
    document.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pagehide", cancel);
      document.removeEventListener("visibilitychange", hide);
      document.removeEventListener("keydown", escape, true);
      cancel();
    };
  }, [g.book.id]);
  function start() {
    const API = recognitionAPI();
    if (!API) return g.toast("当前浏览器不支持语音识别，请使用键盘或系统听写。");
    if (!consent) return show(true);
    if (session.current) return;
    silence();
    let recognition: Recognition;
    try {
      recognition = new API();
    } catch {
      return g.toast("此浏览器无法启动语音识别，请用键盘。");
    }
    recognition.lang = "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;
    const book = g.book.id;
    const reply = g.replyTo;
    captureTarget();
    let words = "";
    let requested = false;
    let ended = false;
    const finish = (message?: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      session.current = undefined;
      setTranscript("");
      g.recording = false;
      if (message) g.toast(message);
      g.notify();
    };
    const release = () => {
      finish();
      try {
        recognition.abort();
      } catch {}
    };
    // The browser may finish a phrase before the player taps stop, or deliver
    // the final result after stop(). Only an explicit stop can submit it.
    const submit = () => {
      if (ended || !requested || !words) return;
      release();
      if (document.hidden || g.atHome || g.book.id !== book || g.replyTo !== reply) return;
      if (!restoreTarget()) return;
      g.enqueue(words, undefined, false, undefined, reply, {
        connectionId: connection?.id,
        dictated: true,
      });
    };
    const stop = () => {
      if (ended || requested) return;
      requested = true;
      if (words) return submit();
      setPhase("waiting");
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        release();
        g.toast("识别超时，请再试一次。");
      }, 4500);
      try {
        recognition.stop();
      } catch {
        release();
        g.toast("无法结束听写，请重试。");
      }
    };
    let timer = window.setTimeout(() => {
      release();
      g.toast("听写超时，未发送。");
    }, 30000);
    session.current = { stop, cancel: release };
    recognition.onresult = ({ results }) => {
      if (ended || document.hidden || g.book.id !== book) return;
      // Each event replaces the provisional tail. Never submit a partial guess.
      const current = Array.from(results);
      const text = current
        .map((r) => r[0].transcript.trim())
        .filter(Boolean)
        .join(" ");
      setTranscript(text);
      words = current.every((r) => r.isFinal) ? text : "";
      if (!words) return;
      if (requested) submit();
      else setPhase("ready");
    };
    recognition.onerror = ({ error }) => finish(errors[error] || "识别中断，请重试或打字。");
    recognition.onend = () => {
      if (!words) finish("没有识别到英文，请重新说一次。");
    };
    setPhase("listening");
    g.recording = true;
    g.notify();
    try {
      recognition.start();
    } catch {
      finish("无法启动识别，请检查浏览器权限。");
    }
  }
  return (
    <>
      {g.recording ? (
        <>
          <button
            className="mic"
            aria-label="结束并发送"
            disabled={phase === "waiting"}
            onClick={() => session.current?.stop()}
          >
            <Square size={16} fill="currentColor" />
          </button>
          <button
            className="tool voice-cancel"
            aria-label="取消听写"
            onClick={() => session.current?.cancel()}
          >
            <X size={18} />
          </button>
          <div className="voice-preview" data-phase={phase}>
            <span className="voice-wave" aria-hidden="true">
              {[9, 17, 24, 13, 28, 20, 10].map((height, i) => (
                <i key={i} style={{ height, animationDelay: -i * 137 + "ms" }} />
              ))}
            </span>
            <span className="voice-transcript" role="status" lang={transcript ? "en" : "zh"}>
              <span>{transcript || (phase === "waiting" ? "识别中…" : "录音中…")}</span>
            </span>
          </div>
        </>
      ) : (
        <button className="mic" aria-label="用英语听写" data-tip="英语听写" onClick={start}>
          <Mic size={24} />
        </button>
      )}
      {ask && (
        <Sheet title="使用浏览器听写" close={() => show(false)}>
          <p>
            浏览器可能把麦克风音频发给它的语音服务商处理。咕叽岛不保存录音，也不把录音发给
            AI。请不要说出隐私信息。
          </p>
          <p>
            一次说一句英语。点方块结束并发送，点 × 取消。已启用 AI 时，非内置指令和回复会发给所选 AI
            服务。
          </p>
          <button
            className="sheet-action"
            onClick={() => {
              consent = true;
              show(false);
              start();
            }}
          >
            同意并开始听写
          </button>
          <button className="sheet-skip" onClick={() => show(false)}>
            继续打字
          </button>
        </Sheet>
      )}
    </>
  );
}
