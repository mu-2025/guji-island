import { Button } from "./primitives/functional";
import { memo, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Captions,
  CircleDot,
  CirclePlay,
  Download,
  Focus,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  Scan,
} from "lucide-react";
import type { Game } from "../engine/game";
import { Player, initialLine, type RecordState } from "../cinema/player";
import type { Line } from "../cinema/memory";
import { VoiceSource } from "./VoiceTracks";
import { useReader } from "../bridge/reader";
import "./film.css";

const styleList = [
  ["orbit", "子弹时间"],
  ["track", "跟拍"],
  ["wide", "全景"],
] as const;
const stamp = (time: number) =>
  Math.floor(time / 60) + ":" + String(Math.floor(time % 60)).padStart(2, "0");
function name(utterance: string) {
  const name = utterance
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return name ? "Guji-Island-" + name : "Guji-Island";
}
export default memo(function Film({ g, line }: { g: Game; line: Line }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    ref = useRef<HTMLDialogElement>(null);
  const ctrl = useRef<Player | null>(null);
  const [state, set] = useState<RecordState>({
    playing: false,
    loaded: false,
    error: "",
    phase: "准备创作副本",
    time: 0,
    duration: 0,
    notice: "",
  });
  const [text, change] = useState(initialLine(line.request));
  const tone = useReader().tone;
  const [round, again] = useState(0);
  const [recording, setRec] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    let p: Player;
    try {
      p = new Player(canvas.current!, g, line, tone, set);
    } catch {
      // AudioContext can be unavailable before Player.init handles load errors.
      set((s) => ({
        ...s,
        loaded: false,
        playing: false,
        error: "回放启动失败。请重新载入，或返回对话。",
      }));
      return () => el.close();
    }
    ctrl.current = p;
    set(p.state);
    void p.init();
    const hidden = () => {
      if (document.hidden) p.pause();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      p.close();
      ctrl.current = null;
      el.close();
    };
  }, [g, line, tone, round]);
  const p = ctrl.current;
  useLayoutEffect(() => {
    if (state.loaded && p) change(p.text);
  }, [p, state.loaded]);
  const opts = p?.options;
  const withRecording = p?.mode === "original" || p?.mode === "retake";
  const writing = state.record != null;
  const disabled = writing || recording || !state.loaded || !!state.error;
  const dirty = !!p && p.text !== text.trim();
  const take = p?.text || initialLine(line.request);
  const percent = Math.floor((state.record || 0) * 100);
  return (
    <dialog
      ref={ref}
      aria-label="创作回放"
      className={"movie" + (opts?.vertical ? " tall" : "")}
      onCancel={(e) => {
        e.preventDefault();
        if (writing) p?.cancel();
        else g.closeReel();
      }}
      onClick={(e) => {
        if (e.target !== ref.current || writing) return;
        const r = ref.current.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
          g.closeReel();
      }}
    >
      <div className="movie-head">
        <button disabled={writing} onClick={g.closeReel} aria-label="返回对话">
          <ArrowLeft size={19} />
        </button>
        <h2>创作回放</h2>
        <span className="film-badge">{p?.legacy ? "根据旧存档重建" : "独立回放"}</span>
        {state.duration > 0 && <small>{state.phase}</small>}
      </div>
      <div className="movie-body">
        <div className="movie-left">
          <div className="screen">
            <canvas
              width="960"
              height="540"
              ref={canvas}
              aria-label="作品回放画面"
              onClick={() => {
                if (!disabled) state.playing ? p?.pause() : p?.play();
              }}
            />
            {recording && (
              <div className="quote-sheet">
                <span>正在补录</span>
                <b lang="en">{p?.text}</b>
              </div>
            )}
            {(!state.loaded || state.error) && (
              <div className="film-cover" role="status">
                {state.error ? (
                  <>
                    <p>{state.error}</p>
                    <Button onClick={() => again((n) => n + 1)}>
                      重新载入
                    </Button>
                  </>
                ) : (
                  <>
                    <LoaderCircle className="spin" size={25} />
                    {state.phase}
                  </>
                )}
              </div>
            )}
          </div>
          <div className="scrub">
            <button
              aria-label={state.playing ? "暂停回放" : "播放回放"}
              disabled={disabled}
              onClick={() => (state.playing ? p?.pause() : p?.play())}
            >
              {state.playing ? (
                <Pause size={16} fill="currentColor" />
              ) : state.time >= state.duration - 0.04 ? (
                <RotateCcw size={17} />
              ) : (
                <Play size={16} fill="currentColor" />
              )}
            </button>
            <time>{stamp(state.time)}</time>
            <div>
              <input
                type="range"
                min={0}
                max={state.duration || 1}
                value={state.time}
                step="0.01"
                aria-label="回放进度"
                disabled={disabled}
                onChange={(e) => p?.seek(+e.target.value)}
              />
              {opts?.style === "orbit" && <i style={{ left: 100 * (p?.highlight || 0) + "%" }} />}
            </div>
            <time>{stamp(state.duration)}</time>
            <button
              aria-label="跳到高光"
              data-tip="跳到高光"
              disabled={disabled}
              onClick={() => p?.seek(p.clock.freeze)}
            >
              <Focus size={17} />
            </button>
          </div>
        </div>
        <div className="film-config">
          <section className="film-group">
            <div className="film-label">镜头</div>
            <div className="lens-list">
              {styleList.map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={opts?.style === id}
                  disabled={disabled}
                  onClick={() => p?.edit({ style: id })}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>
          <section className="film-group">
            <div className="film-label">取景</div>
            <div className="lens-line">
              <label>
                主角
                <select
                  disabled={disabled}
                  value={opts?.focus || ""}
                  aria-label="回放主角"
                  onChange={(e) => p?.edit({ focus: e.target.value || undefined, peak: undefined })}
                >
                  <option value="">自动取景</option>
                  {p &&
                    Array.from(p.subjects).map(([id, label]) => (
                      <option value={id} key={id}>
                        {label}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                画幅
                <select
                  aria-label="视频画幅"
                  disabled={disabled}
                  value={opts?.vertical ? "tall" : "wide"}
                  onChange={(e) => p?.edit({ vertical: e.target.value === "tall" })}
                >
                  <option value="wide">横屏 16:9</option>
                  <option value="tall">竖屏 9:16</option>
                </select>
              </label>
            </div>
          </section>
          {opts?.style === "orbit" && (
            <section className="film-group">
              <div className="film-label">高光</div>
              <div className="peak">
                <button
                  disabled={disabled || !p || p.focusTime < 0}
                  onClick={() => {
                    if (p && p.focusTime >= 0) void p.edit({ peak: p.focusTime });
                  }}
                >
                  <Scan size={15} />
                  定格这一刻
                </button>
                {opts.peak == null ? (
                  <span>{p?.hasArc ? "自动 · 最高点" : "自动 · 高光"}</span>
                ) : (
                  <button disabled={disabled} onClick={() => p?.edit({ peak: undefined })}>
                    恢复自动
                  </button>
                )}
              </div>
            </section>
          )}
          <section className="film-group">
            <div className="film-label">声音与字幕</div>
            <div className="audio-switches">
              {p && <VoiceSource p={p} rec={recording} setRec={setRec} blocked={disabled} />}
              <button
                className="film-sub-toggle"
                aria-label="英语字幕"
                aria-pressed={opts?.captions}
                disabled={disabled}
                onClick={() => p?.edit({ captions: !opts?.captions })}
              >
                <Captions size={16} />
                字幕
              </button>
            </div>
          </section>
          <details className="film-script">
            <summary>片中台词</summary>
            <textarea
              rows={3}
              maxLength={Math.max(360, line.request.length)}
              aria-label="片中英文台词"
              disabled={disabled}
              value={text}
              onChange={(e) => change(e.target.value)}
            />
            <div>
              <button disabled={disabled} onClick={() => change(initialLine(line.request))}>
                恢复原句
              </button>
              <button
                disabled={disabled || !dirty || !/[a-z]/i.test(text) || /[\u3400-\u9fff]/.test(text)}
                onClick={() => p?.edit({}, text.trim())}
              >
                应用并试听
              </button>
            </div>
            <small>
              只改短片里的英语，不改原对话。{line.request.length > 360 ? "长句已节选。" : ""}
            </small>
          </details>
        </div>
      </div>
      {state.notice && (
        <p className="film-status" role="status">
          {state.notice}
        </p>
      )}
      <div className="movie-foot">
        {writing ? (
          <>
            <div className="film-progress">
              <progress max="100" value={percent} />
              <span>正在录制 · {percent}%</span>
            </div>
            <Button variant="pale" onClick={() => p?.cancel()}>
              取消录制
            </Button>
          </>
        ) : (
          <>
            <button
              className="play-again"
              disabled={disabled}
              onClick={() => {
                p?.seek(0);
                p?.play();
              }}
            >
              <CirclePlay size={18} />
              从头播放
            </button>
            {state.loaded && !state.error && (
              <span id="film-audio-scope" role="status" className="film-audio-scope">
                {withRecording ? "含录音" : "不含录音"}
              </span>
            )}
            {state.file ? (
              <>
                <button
                  data-tip="重新录制"
                  className="redo-film"
                  disabled={disabled}
                  aria-label="重新录制"
                  aria-describedby="film-audio-scope"
                  onClick={() => p?.record()}
                >
                  <RotateCcw size={17} />
                </button>
                <a className="action" href={state.file} download={name(take) + "." + state.ext}>
                  <Download size={18} />
                  保存 {state.ext?.toUpperCase()}
                </a>
              </>
            ) : (
              <Button
                className="capture"
                aria-describedby="film-audio-scope"
                disabled={disabled || dirty}
                data-tip={dirty ? "请先应用片中台词" : "录制 1080p 视频"}
                onClick={() => p?.record()}
              >
                <CircleDot size={17} />
                录制视频
              </Button>
            )}
          </>
        )}
      </div>
    </dialog>
  );
});
