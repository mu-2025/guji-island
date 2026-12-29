import { Mic, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Game } from "../engine/game";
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

export function Dictation({ g }: { g: Game }) {
  const [ask, show] = useState(false);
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
    recognition.interimResults = false;
    const book = g.book.id;
    let ended = false;
    const finish = (message?: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      session.current = undefined;
      g.recording = false;
      if (message) g.toast(message);
      g.notify();
    };
    const cancel = () => {
      finish();
      try {
        recognition.abort();
      } catch {}
    };
    const stop = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        cancel();
        g.toast("识别超时，请再试一次。");
      }, 4500);
      try {
        recognition.stop();
      } catch {
        cancel();
      }
    };
    let timer = window.setTimeout(stop, 30000);
    session.current = { stop, cancel };
    recognition.onresult = ({ results }) => {
      if (ended || document.hidden || g.book.id !== book) return;
      const words = Array.from(results)
        .filter((r) => r.isFinal)
        .map((r) => r[0].transcript.trim())
        .join(" ");
      if (!words) return;
      g.draftText([g.draft.trim(), words].filter(Boolean).join(" "));
      finish("已填入英文，确认后再发送。");
      try {
        recognition.abort();
      } catch {}
    };
    recognition.onerror = ({ error }) => finish(errors[error] || "识别中断，请重试或打字。");
    recognition.onend = () => finish("没有识别到英文，请重新说一次。");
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
      <button
        className="mic"
        aria-label={g.recording ? "结束听写" : "用英语听写"}
        data-tip={g.recording ? "结束听写" : "英语听写，确认后发送"}
        aria-pressed={g.recording}
        onClick={() => (session.current ? session.current.stop() : start())}
      >
        {g.recording ? <Square size={18} fill="currentColor" /> : <Mic size={24} />}
      </button>
      {g.recording && (
        <button className="tool" aria-label="取消听写" onClick={() => session.current?.cancel()}>
          <X size={18} />
        </button>
      )}
      {ask && (
        <Sheet title="使用浏览器听写" close={() => show(false)}>
          <p>
            浏览器可能把麦克风音频发给它的语音服务商处理。咕叽岛不保存录音，也不把录音发给
            AI。请不要说出隐私信息。
          </p>
          <p>一次说一句英语。识别结果会填入输入框，检查后再发送。按方块结束，按 × 取消。</p>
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
