import type { VoiceInput } from "./voice/useVoiceInput";
import { VoiceControl } from "./voice/VoiceControl";
import { useVoiceLevel } from "./voice/VoiceBubble";
import { useEffect, useRef, useState } from "react";
import type { Game } from "../engine/game";
import { useConnection } from "../bridge/browserAI";
import { silence } from "../bridge/reader";
import { capture } from "../bridge/voice";
import { browser, choose, reserveSpeech, transcribe, useDictation, whisper, type Ticket } from "../bridge/dictation";
import { DictationOptions, useProviders } from "./DictationOptions";
import { Sheet } from "./Sheet";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onsoundstart?: () => void;
  onsoundend?: () => void;
  onaudiostart?: () => void;
  onresult: (event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
};
type SpeechConstructor = new () => Recognition;
export function recognitionAPI() {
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

export function Dictation({
  input,
  g,
  captureTarget,
  restoreTarget,
}: {
  input: VoiceInput;
  g: Game;
  captureTarget: () => void;
  restoreTarget: () => boolean;
}) {
  const choice = useDictation();
  const [ask, show] = useState(false);
  const [phase, setPhase] = useState<"starting" | "listening" | "ready" | "waiting" | "review">(
    "listening",
  );
  const [cloud, setCloud] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState<number>();
  const level = useVoiceLevel();
  const connection = useConnection();
  const session = useRef<
    | {
        stop: () => void;
        cancel: () => void;
        confirm: (text: string) => void;
      }
    | undefined
  >(undefined);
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
    window.addEventListener("blur", cancel);
    window.addEventListener("pagehide", cancel);
    document.addEventListener("visibilitychange", hide);
    document.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pagehide", cancel);
      document.removeEventListener("visibilitychange", hide);
      document.removeEventListener("keydown", escape, true);
      cancel();
    };
  }, [g.book.id, choice]);
  async function start(held: () => boolean) {
    if (session.current) return;
    if (!choice) return show(true);
    if (!(await input.prepare(held)) || !held()) return;
    silence();
    const controller = new AbortController();
    const signal = controller.signal;
    let recognition: Recognition | undefined;
    let clip: Awaited<ReturnType<typeof capture>> | undefined;
    let slot: Ticket | undefined;
    const book = g.book.id;
    const reply = g.replyTo;
    captureTarget();
    let words = "";
    let interimStart = -1;
    let disconnected = false;
    let requested = false;
    let ended = false;
    const finish = (message?: string) => {
      if (ended) return;
      ended = true;
      controller.abort();
      setCloud(false);
      clearTimeout(timer);
      session.current = undefined;
      setTranscript("");
      setInterim(undefined);
      setPhase("listening");
      g.recording = false;
      if (message) g.toast(message);
      g.notify();
    };
    const abort = () => {
      try {
        recognition?.abort();
      } catch {}
    };
    const release = () => {
      finish();
      abort();
    };
    const submit = (text: string) => {
      if (ended || !requested || !text.trim()) return;
      release();
      if (document.hidden || g.atHome || g.book.id !== book || g.replyTo !== reply) return;
      if (!restoreTarget()) return;
      g.enqueue(text, undefined, false, undefined, reply, {
        connectionId: connection?.id,
        dictated: true,
      });
    };
    const sendOrReview = () => {
      clearTimeout(timer);
      if (interimStart < 0) return submit(words);
      // Keep an unfinished transcript separate from the keyboard draft.
      setPhase("review");
    };
    const endRecognition = (failure?: string) => {
      if (ended || disconnected) return;
      disconnected = true;
      if (!words) return finish(failure || "没有识别到英文，请重新说一次。");
      if (failure) interimStart = 0; // An interrupted command always needs review.
      if (requested) sendOrReview();
      else setPhase("ready");
    };
    const sendClip = async (ticket: Ticket, stopCapture: NonNullable<typeof clip>) => {
      clearTimeout(timer);
      setPhase("waiting");
      try {
        const { pcm, peak } = stopCapture();
        if (peak < 0.004 || pcm.length < 6400) return finish("没听到完整的话，请再试一次。");
        if (document.hidden || g.atHome || g.book.id !== book || g.replyTo !== reply) return finish();
        const text = await transcribe(ticket, pcm, signal);
        if (!text) return finish("没听清，请再说一次。");
        submit(text);
      } catch {
        finish(
          choice !== whisper ? "识别中断。请重试或在声音管理中切换听写方式。" : recognitionAPI()
            ? "云端识别中断。再次按住麦克风，用浏览器重新说一次。"
            : "云端识别中断，请稍后重试或打字。",
        );
      }
    };
    const stop = () => {
      if (ended || requested) return;
      requested = true;
      if (slot && clip) return void sendClip(slot, clip);
      if (!recognition) return release();
      if (disconnected) return sendOrReview();
      // A final segment can be followed by more words, even after stop().
      // Wait for end so that a pause in the middle doesn't truncate the command.
      setPhase("waiting");
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        endRecognition("识别超时，请再试一次。");
        abort();
      }, 4500);
      try {
        recognition.stop();
      } catch {
        endRecognition("无法结束听写，请重试。");
        abort();
      }
    };
    const timeout = () => {
      release();
      g.toast("听写超时，未发送。");
    };
    let timer = window.setTimeout(timeout, 30000);
    session.current = { stop, cancel: release, confirm: submit };
    g.recording = true;
    setPhase("starting");
    g.notify();
    if (choice !== browser) {
      try {
        slot = await reserveSpeech(choice, signal);
        if (ended) return;
        if (slot) {
          clip = await capture(level.update, 30, signal);
          if (ended) return;
          clearTimeout(timer);
          timer = window.setTimeout(timeout, 30000);
          setCloud(true);
          setPhase("listening");
          return;
        }
      } catch (error) {
        if (ended) return;
        if (error instanceof DOMException && error.name === "NotAllowedError") {
          input.resetPermission();
          return finish(errors["not-allowed"]);
        }
      }
      if (choice !== whisper) return finish("听写服务暂不可用，请在声音管理中切换或打字。");
      if (recognitionAPI()) g.toast("云端听写暂不可用，已切换到浏览器听写。");
    }
    const API = recognitionAPI();
    if (!API) return finish("当前无法听写，请使用键盘或系统听写。");
    try {
      recognition = new API();
    } catch {
      return finish("此浏览器无法启动语音识别，请用键盘。");
    }
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      if (ended || disconnected || document.hidden || g.book.id !== book) return;
      // Each event contains all final segments and replaces the provisional tail.
      const current = Array.from(results).filter((r) => r[0].transcript.trim());
      // Some browsers retract the entire interim tail before end. Keep it for
      // review instead of silently sending just the previously finalized prefix.
      if (current.length === interimStart) return;
      interimStart = current.findIndex((r) => !r.isFinal);
      const parts = current.map((r) => r[0].transcript.trim());
      words = parts.join(" ");
      setInterim(interimStart < 0 ? undefined : parts.slice(0, interimStart).join(" ").length);
      setTranscript(words);
    };
    recognition.onerror = ({ error }) => {
      if (disconnected) return;
      if (error === "not-allowed") input.resetPermission();
      if (error === "network" || error === "no-speech") return endRecognition(errors[error]);
      finish(errors[error] || "识别中断，请重试或打字。");
    };
    recognition.onend = () => endRecognition();
    recognition.onsoundstart = () => {
      if (!ended && !disconnected) level.update(0.65);
    };
    recognition.onsoundend = () => {
      if (!ended) level.update(0);
    };
    if ("onaudiostart" in recognition) {
      recognition.onaudiostart = () => {
        if (!ended && !disconnected && !requested) setPhase("listening");
      };
    } else setPhase("listening");
    try {
      recognition.start();
    } catch {
      finish("无法启动识别，请检查浏览器权限。");
    }
  }
  const status =
    phase === "starting"
      ? "准备中…"
      : phase === "waiting"
        ? "识别中…"
        : cloud
          ? (choice === whisper ? "云端听写" : choice?.name) + " · 录音中…"
          : "录音中…";
  return (
    <>
      <VoiceControl
        input={input}
        phase={g.recording ? phase : "idle"}
        label="用英语听写"
        tip="按住说英语，松开发送"
        cancelLabel="取消听写"
        status={status}
        transcript={transcript}
        interim={interim}
        level={level.ref}
        start={start}
        stop={() => session.current?.stop()}
        cancel={() => session.current?.cancel()}
      />
      {phase === "review" && (
        <Sheet title="核对听写" close={() => session.current?.cancel()}>
          <p>浏览器没有返回完整结果。请检查这句话再发送。</p>
          <label>
            英语指令
            <input lang="en" value={transcript} onChange={(e) => setTranscript(e.target.value)} />
          </label>
          <button
            className="sheet-action"
            disabled={!transcript.trim()}
            onClick={() => session.current?.confirm(transcript)}
          >
            确认发送
          </button>
          <button className="sheet-skip" onClick={() => session.current?.cancel()}>
            放弃听写
          </button>
        </Sheet>
      )}
      {ask && <Consent close={() => show(false)} prepare={() => void input.prepare()} />}
    </>
  );
}

function Consent({ close, prepare }: { close: () => void; prepare: () => void }) {
  const providers = useProviders();
  const done = () => { close(); prepare(); };
  return (
    <Sheet title="选择英语听写方式" close={close}>
      <p>按住说英语，松开发送，上滑取消。每句最长 30 秒。启用创作 AI 后，非内置指令和回复的文字会发给所选 AI。可在声音管理中重选。</p>
      {!providers ? <p role="status">正在获取听写方式…</p> : providers.length ? (
        <DictationOptions providers={providers} done={done} canUseBrowser={!!recognitionAPI()} />
      ) : (
        <>
          <p>云端听写会在松开发送时把本句录音发给 Cloudflare 的 Whisper 识别。游戏不保存录音。额度不足时自动改用浏览器听写，浏览器可能把录音发给它的语音服务商。</p>
          <button className="sheet-action" onClick={() => { choose(whisper); done(); }}>
            同意并优先使用云端听写
          </button>
          {recognitionAPI() && (
            <button className="sheet-skip" onClick={() => { choose(browser); done(); }}>
              仅用浏览器听写
            </button>
          )}
        </>
      )}
      <button className="sheet-skip" onClick={close}>继续打字</button>
    </Sheet>
  );
}
