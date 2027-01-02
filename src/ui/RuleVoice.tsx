import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";
import { browser, reserveSpeech, transcribe, useDictation } from "../bridge/dictation";
import { capture } from "../bridge/voice";
import { recognitionAPI } from "./voice/recognition";
import { Button } from "./primitives/functional";

type Phase = "idle" | "consent" | "starting" | "listening" | "transcribing";
type Props = { disabled: boolean; onText: (text: string) => void; onActive: (on: boolean) => void };
export function RuleVoice({ disabled, onText, onActive }: Props) {
  const provider = useDictation();
  const [phase, step] = useState<Phase>("idle");
  const [error, warn] = useState("");
  const [lang, language] = useState("zh-CN");
  const active = useRef<AbortController | undefined>(undefined);
  const finish = useRef<(() => void) | undefined>(undefined);
  const external = provider && provider !== browser && provider.id !== "browser" ? provider : undefined;
  function dismiss(message = "") {
    const control = active.current;
    active.current = undefined;
    finish.current = undefined;
    control?.abort();
    step("idle");
    warn(message);
    onActive(false);
  }
  useEffect(() => {
    function hide() {
      if (document.hidden) dismiss();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && active.current) {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
      }
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("keydown", escape, true);
    const leave = () => dismiss();
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("pagehide", leave);
      active.current?.abort();
      active.current = undefined;
    };
  }, []);
  useEffect(() => {
    if (active.current) dismiss();
  }, [provider, disabled]);
  function offer() {
    if (disabled) return;
    if (!external && !recognitionAPI()) {
      warn("这里暂不支持浏览器听写，可以用键盘上的麦克风。");
      return;
    }
    warn("");
    active.current = new AbortController();
    step("consent");
    onActive(true);
  }
  async function start() {
    const current = active.current;
    if (!current || current.signal.aborted || phase !== "consent") return;
    const signal = current.signal;
    const receive = (line: string) => {
      if (signal.aborted || active.current !== current || document.hidden) return;
      if (!line.trim()) return dismiss("没听清，请再试一次。");
      dismiss();
      onText(line.trim());
    };
    const abort = () => {
      if (!signal.aborted) dismiss("没能完成听写，可以重试或打字。");
    };
    step("starting");
    const timer = setTimeout(() => {
      if (!signal.aborted) dismiss("本次听写已超时，请重新开始。");
    }, 45000);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    try {
      if (external) {
        const ticket = await reserveSpeech(external, signal);
        if (!ticket) return abort();
        const stop = await capture(() => {}, 30, signal);
        if (signal.aborted) return;
        finish.current = async () => {
          finish.current = undefined;
          step("transcribing");
          try {
            const { pcm } = stop();
            if (signal.aborted || document.hidden) return;
            if (!pcm.length) return receive("");
            receive(await transcribe(ticket, pcm, signal));
          } catch {
            abort();
          }
        };
        step("listening");
        return;
      }
      const Engine = recognitionAPI();
      if (!Engine) return abort();
      const engine = new Engine();
      engine.lang = lang;
      engine.interimResults = false;
      engine.continuous = false;
      let phrase = "";
      signal.addEventListener(
        "abort",
        () => {
          try {
            engine.abort();
          } catch {}
        },
        { once: true },
      );
      engine.onresult = (event) => {
        if (!signal.aborted)
          phrase = Array.from(event.results)
            .filter((r) => r.isFinal)
            .map((r) => r[0].transcript)
            .join(" ");
      };
      engine.onend = () => receive(phrase);
      engine.onerror = abort;
      finish.current = () => {
        step("transcribing");
        try {
          engine.stop();
        } catch {
          abort();
        }
      };
      step("listening");
      engine.start();
    } catch {
      abort();
    }
  }
  return (
    <>
      {phase === "idle" ? (
        <button
          type="button"
          className="rule-mic"
          aria-label="说出法则"
          title="说出法则"
          disabled={disabled}
          onClick={offer}
        >
          <Mic size={19} />
        </button>
      ) : (
        <div className="voice-consent">
          {phase === "consent" ? (
            <>
              <p>
                {external
                  ? "点结束后，语音会送给" + external.name + "听写。"
                  : "浏览器可能联网处理声音。"}
                识别后只填入文字。
              </p>
              {!external && (
                <select aria-label="听写语言" value={lang} onChange={(e) => language(e.target.value)}>
                  <option value="zh-CN">中文</option>
                  <option value="en-US">English</option>
                </select>
              )}
            </>
          ) : (
            <p role="status">
              {phase === "starting"
                ? "正在准备麦克风…"
                : phase === "listening"
                  ? "正在听，说说你想要的法则。"
                  : "正在转成文字…"}
            </p>
          )}
          <div className="law-row">
            <Button variant="pale" onClick={() => dismiss()}>
              取消
            </Button>
            {phase === "consent" && <Button onClick={() => void start()}>开始听写</Button>}
            {phase === "listening" && (
              <Button onClick={() => finish.current?.()}>
                {external ? "结束并发送听写" : "结束听写"}
              </Button>
            )}
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
