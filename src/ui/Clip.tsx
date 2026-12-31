import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Game } from "../engine/game";
import { sky, skies, stamp } from "../engine/types";
import { captureAudio, useSound } from "../audio/mix";
import { videoExt, videoMime } from "../cinema/format";
import { baseName, drawWatermark, type PhotoInfo } from "./watermark";
import { canShareFile, shareFile } from "./share";
import { capturePrefs, loadCapturePrefs, saveCapturePrefs } from "./capturePrefs";
import "./clip.css";

type ClipRatio = "source" | "wide" | "tall";
type ClipResult = { blob: Blob; ext: "mp4" | "webm"; hasAudio: boolean; seconds: number };
type ClipOptions = {
  seconds: number | null;
  ratio: ClipRatio;
  includeAudio: boolean;
  watermark: boolean;
  caption: string;
  info: PhotoInfo;
  onProgress?: (elapsed: number) => void;
};
type ClipSession = {
  done: Promise<ClipResult | null>;
  stop: () => void;
  cancel: () => void;
  pause: () => boolean;
  resume: () => boolean;
};
const MAX_CLIP_SECONDS = 120;

function targetSize(source: HTMLCanvasElement, ratio: ClipRatio) {
  if (ratio === "wide") return { width: 1280, height: 720 };
  if (ratio === "tall") return { width: 720, height: 1280 };
  const scale = Math.min(1, 1280 / source.width);
  return {
    width: Math.max(2, Math.round((source.width * scale) / 2) * 2),
    height: Math.max(2, Math.round((source.height * scale) / 2) * 2),
  };
}
function drawSource(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  width: number,
  height: number,
) {
  const scale = Math.max(width / source.width, height / source.height);
  const sw = width / scale,
    sh = height / scale;
  ctx.drawImage(
    source,
    (source.width - sw) / 2,
    (source.height - sh) / 2,
    sw,
    sh,
    0,
    0,
    width,
    height,
  );
}

function startClip(source: HTMLCanvasElement, opt: ClipOptions): ClipSession {
  let resolveDone!: (value: ClipResult | null) => void;
  let rejectDone!: (reason: Error) => void;
  const done = new Promise<ClipResult | null>((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });
  const idle: ClipSession = {
    done,
    stop: () => {},
    cancel: () => {},
    pause: () => false,
    resume: () => false,
  };
  if (!window.MediaRecorder || !source.captureStream) {
    rejectDone(Error("这个浏览器不支持录制视频，建议用 Chrome 打开游戏。"));
    return idle;
  }
  if (!source.width || !source.height) {
    rejectDone(Error("画面还没有准备好，请稍候再试。"));
    return idle;
  }
  const canvas = document.createElement("canvas");
  const size = targetSize(source, opt.ratio);
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    rejectDone(Error("无法创建视频画面。"));
    return idle;
  }
  const stream = canvas.captureStream(30);
  let audio: ReturnType<typeof captureAudio>;
  try {
    audio = opt.includeAudio ? captureAudio() : undefined;
  } catch {
    audio = undefined;
  }
  if (audio) for (const track of audio.stream.getAudioTracks()) stream.addTrack(track);
  const mimeType = videoMime(!!audio);
  if (!mimeType) {
    audio?.stop();
    stream.getTracks().forEach((track) => track.stop());
    rejectDone(Error("这个浏览器暂不支持保存视频。"));
    return idle;
  }
  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 6_000_000,
      ...(audio ? { audioBitsPerSecond: 128_000 } : {}),
    });
  } catch {
    audio?.stop();
    stream.getTracks().forEach((track) => track.stop());
    rejectDone(Error("这个浏览器不支持录制视频，建议用 Chrome 打开游戏。"));
    return idle;
  }
  let raf = 0;
  let timer = 0;
  let startedAt = performance.now();
  let paused = false;
  let pausedAt = 0;
  let pausedTotal = 0;
  let settled = false;
  let keep = false;
  let cancelled = false;

  const elapsedMs = () => (paused ? pausedAt : performance.now()) - startedAt - pausedTotal;

  const cleanup = () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", hidden);
    audio?.stop();
    stream.getTracks().forEach((track) => track.stop());
  };
  const settle = (value: ClipResult | null, error?: Error) => {
    if (settled) return;
    settled = true;
    cleanup();
    if (error) rejectDone(error);
    else resolveDone(value);
  };
  const fail = (error: Error) => {
    if (settled) return;
    cancelled = true;
    keep = false;
    if (recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        /* The recorder is already shutting down. */
      }
    }
    settle(null, error);
  };
  const hidden = () => {
    if (document.hidden) fail(Error("录制中断，请保持页面在前台。"));
  };
  const finalize = () => {
    if (settled) return;
    if (!keep || cancelled) {
      settle(null);
      return;
    }
    const blob = new Blob(chunks, { type: mimeType.split(";")[0] });
    if (!blob.size) {
      settle(null, Error("没有录到画面，请重试。"));
      return;
    }
    settle({
      blob,
      ext: videoExt(mimeType),
      hasAudio: !!audio && audio.stream.getAudioTracks().length > 0,
      seconds: Math.max(0.1, elapsedMs() / 1000),
    });
  };
  const stop = () => {
    if (settled) return;
    keep = true;
    cancelAnimationFrame(raf);
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", hidden);
    if (recorder.state === "inactive") finalize();
    else {
      try {
        recorder.stop();
      } catch {
        fail(Error("录制失败，请重试。"));
      }
    }
  };
  const cancel = () => {
    if (settled) return;
    cancelled = true;
    keep = false;
    if (recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        /* The recorder is already shutting down. */
      }
    }
    settle(null);
  };
  const draw = () => {
    if (settled || paused) return;
    drawSource(ctx, source, canvas.width, canvas.height);
    if (opt.watermark) drawWatermark(ctx, canvas.width, canvas.height, opt.info, opt.caption);
    raf = requestAnimationFrame(draw);
  };
  const tick = () => {
    if (settled || cancelled || paused) return;
    const elapsed = elapsedMs() / 1000;
    opt.onProgress?.(elapsed);
    if ((opt.seconds != null && elapsed >= opt.seconds) || elapsed >= MAX_CLIP_SECONDS) {
      stop();
      return;
    }
    timer = window.setTimeout(tick, 100);
  };
  const pause = () => {
    if (settled || cancelled || paused || recorder.state !== "recording") return false;
    try {
      recorder.pause();
    } catch {
      return false;
    }
    paused = true;
    pausedAt = performance.now();
    cancelAnimationFrame(raf);
    window.clearTimeout(timer);
    return true;
  };
  const resume = () => {
    if (settled || cancelled || !paused || recorder.state !== "paused") return false;
    try {
      recorder.resume();
    } catch {
      return false;
    }
    paused = false;
    pausedTotal += performance.now() - pausedAt;
    draw();
    timer = window.setTimeout(tick, 100);
    return true;
  };
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.onstop = finalize;
  recorder.onerror = () => fail(Error("录制失败，请重试。"));
  document.addEventListener("visibilitychange", hidden);
  draw();
  try {
    recorder.start(250);
  } catch {
    fail(Error("录制启动失败，请重试。"));
    return { done, stop, cancel, pause, resume };
  }
  startedAt = performance.now();
  timer = window.setTimeout(tick, 100);
  return { done, stop, cancel, pause, resume };
}

export function ClipPanel({
  g,
  source,
  close,
  active = true,
  onBusyChange,
  onCollapsedChange,
}: {
  g: Game;
  source: HTMLCanvasElement;
  close: () => void;
  active?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onCollapsedChange?: (collapsed: boolean) => void;
}) {
  const preview = useRef<HTMLCanvasElement>(null);
  const touched = useRef({ limit: false, ratio: false, watermark: false, audio: false });
  const session = useRef<ClipSession | undefined>(undefined);
  const countdownRef = useRef<{ timer: number; end: number } | undefined>(undefined);
  const url = useRef<string | undefined>(undefined);
  const saved = useRef(false);
  const sound = useSound();
  const [info] = useState<PhotoInfo>(() => {
    const w = g.w;
    return {
      name: w.name,
      minute: w.minute,
      line: stamp(w.minute) + " · " + skies[sky(w).weather],
    };
  });
  const [limit, setLimit] = useState<number | null>(() => capturePrefs().clipLimit);
  const [ratio, setRatio] = useState<ClipRatio>(() => capturePrefs().clipRatio);
  const [watermark, setWatermark] = useState(() => capturePrefs().clipWatermark);
  const [caption, setCaption] = useState(info.name);
  const [withAudio, setWithAudio] = useState(() => capturePrefs().clipAudio);
  const [phase, setPhase] = useState<
    "idle" | "countdown" | "recording" | "paused" | "finishing" | "done"
  >("idle");
  const [countdown, setCountdown] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<ClipResult & { url: string }>();
  const [sharing, setSharing] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  useEffect(() => {
    let alive = true;
    loadCapturePrefs().then((prefs) => {
      if (!alive) return;
      const edited = touched.current;
      if (!edited.limit) setLimit(prefs.clipLimit);
      if (!edited.ratio) setRatio(prefs.clipRatio);
      if (!edited.watermark) setWatermark(prefs.clipWatermark);
      if (!edited.audio) setWithAudio(prefs.clipAudio);
    });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    const activeRecording =
      phase === "countdown" ||
      phase === "recording" ||
      phase === "paused" ||
      phase === "finishing";
    onBusyChange?.(activeRecording);
    onCollapsedChange?.(activeRecording);
  }, [phase, onBusyChange, onCollapsedChange]);
  const release = (delay: number) => {
    const current = url.current;
    url.current = undefined;
    if (!current) return;
    if (delay) setTimeout(() => URL.revokeObjectURL(current), delay);
    else URL.revokeObjectURL(current);
  };
  useEffect(
    () => () => {
      if (countdownRef.current) {
        window.clearInterval(countdownRef.current.timer);
        countdownRef.current = undefined;
      }
      const current = session.current;
      session.current = undefined;
      current?.cancel();
      release(saved.current ? 4000 : 0);
    },
    [],
  );
  useLayoutEffect(() => {
    if (result || !active) return;
    const target = preview.current;
    const ctx = target?.getContext("2d");
    if (!target || !ctx) return;
    const size = targetSize(source, ratio);
    target.width = size.width;
    target.height = size.height;
    let raf = 0;
    const draw = () => {
      drawSource(ctx, source, target.width, target.height);
      if (watermark) drawWatermark(ctx, target.width, target.height, info, caption);
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [source, info, watermark, caption, ratio, result, active]);
  const clearCountdown = () => {
    if (!countdownRef.current) return;
    window.clearInterval(countdownRef.current.timer);
    countdownRef.current = undefined;
  };
  const closeDialog = () => {
    clearCountdown();
    const current = session.current;
    session.current = undefined;
    current?.cancel();
    close();
  };
  const beginRecording = () => {
    setStatus(undefined);
    setElapsed(0);
    setPhase("recording");
    const current = startClip(source, {
      seconds: limit,
      ratio,
      includeAudio: withAudio,
      watermark,
      caption,
      info,
      onProgress: setElapsed,
    });
    session.current = current;
    current.done
      .then((clip) => {
        if (session.current !== current) return;
        session.current = undefined;
        if (!clip) {
          setPhase("idle");
          return;
        }
        const next = URL.createObjectURL(clip.blob);
        url.current = next;
        saved.current = false;
        setResult({ ...clip, url: next });
        setPhase("done");
        setStatus({
          text:
            `已录制 ${clip.seconds.toFixed(1)} 秒` +
            (clip.hasAudio ? "，含环境声音。" : withAudio ? "，未捕获到环境声音。" : "，未包含声音。"),
        });
      })
      .catch((error) => {
        if (session.current !== current) return;
        session.current = undefined;
        setPhase("idle");
        setElapsed(0);
        setStatus({
          text: error instanceof Error ? error.message : "录制失败，请重试。",
          error: true,
        });
      });
  };
  const start = () => {
    if (phase !== "idle") return;
    clearCountdown();
    setStatus(undefined);
    setElapsed(0);
    setCountdown(3);
    setPhase("countdown");
    const end = performance.now() + 3000;
    const timer = window.setInterval(() => {
      const left = end - performance.now();
      if (left <= 0) {
        window.clearInterval(timer);
        countdownRef.current = undefined;
        setCountdown(0);
        beginRecording();
      } else {
        setCountdown(Math.ceil(left / 1000));
      }
    }, 100);
    countdownRef.current = { timer, end };
  };
  const cancel = () => {
    clearCountdown();
    const current = session.current;
    session.current = undefined;
    current?.cancel();
    setCountdown(3);
    setPhase("idle");
    setElapsed(0);
    setStatus({ text: "已取消录制。" });
  };
  const pause = () => {
    if (phase !== "recording") return;
    if (session.current?.pause()) setPhase("paused");
  };
  const resume = () => {
    if (phase !== "paused") return;
    if (session.current?.resume()) setPhase("recording");
  };
  const stop = () => {
    if (phase !== "recording" && phase !== "paused") return;
    setPhase("finishing");
    session.current?.stop();
  };
  const again = () => {
    clearCountdown();
    release(0);
    saved.current = false;
    setResult(undefined);
    setSharing(false);
    setCountdown(3);
    setElapsed(0);
    setPhase("idle");
    setStatus(undefined);
  };
  const save = () => {
    if (!result) return;
    const a = document.createElement("a");
    a.href = result.url;
    a.download = baseName(info.name, info.minute) + "." + result.ext;
    a.click();
    saved.current = true;
    release(4000);
    g.toast("短片已保存。");
    closeDialog();
  };
  const share = async () => {
    if (!result || sharing) return;
    setSharing(true);
    const name = baseName(info.name, info.minute);
    const type = result.blob.type || (result.ext === "mp4" ? "video/mp4" : "video/webm");
    const outcome = await shareFile(new File([result.blob], name + "." + result.ext, { type }), name);
    setSharing(false);
    if (outcome === "shared") g.toast("短片已分享。");
    else if (outcome === "cancelled") g.toast("已取消分享。");
    else if (outcome === "unsupported")
      setStatus({ text: "当前浏览器不支持分享短片，请使用保存按钮。", error: true });
    else setStatus({ text: "分享失败，请重试或保存短片。", error: true });
  };
  const shareable =
    !!result &&
    canShareFile({
      name: "clip." + result.ext,
      type: result.blob.type || (result.ext === "mp4" ? "video/mp4" : "video/webm"),
    });
  const remaining = limit != null ? Math.max(0, Math.ceil(limit - elapsed)) : 0;
  const line =
    phase === "countdown"
      ? `准备录制 · ${countdown} 秒后开始`
      : phase === "recording"
        ? limit != null
          ? `正在录制 · 还剩 ${remaining} 秒`
          : `正在录制 · 已录 ${Math.floor(elapsed)} 秒`
        : phase === "paused"
          ? `已暂停 · 已录 ${Math.floor(elapsed)} 秒`
          : phase === "finishing"
            ? "正在完成短片…"
            : status?.text;
  const error = phase === "idle" || phase === "done" ? status?.error : false;
  return (
    <>
      <div className="repair-content photo-content">
        {result ? (
          <video
            className="clip-preview"
            src={result.url}
            controls
            playsInline
            preload="metadata"
            aria-label="短片预览"
            onLoadedMetadata={(e) => {
              e.currentTarget.currentTime = 0.05;
            }}
          />
        ) : (
          <canvas ref={preview} className="photo-preview clip-preview" aria-label="短片画面预览" />
        )}
        {phase !== "done" && (
          <>
            <div className="clip-row">
              <div className="clip-options">
                <span>时长</span>
                <div className="clip-chips" role="group" aria-label="录制时长">
                  {([5, 10, 30, null] as (number | null)[]).map((value) => (
                    <button
                      key={value ?? "free"}
                      type="button"
                      aria-pressed={limit === value}
                      disabled={phase !== "idle"}
                      onClick={() => {
                        touched.current.limit = true;
                        setLimit(value);
                        void saveCapturePrefs({ clipLimit: value });
                        setStatus(undefined);
                      }}
                    >
                      {value == null ? "自由录制" : value + " 秒"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="clip-options">
                <span>画幅</span>
                <div className="clip-chips" role="group" aria-label="视频画幅">
                  {(
                    [
                      ["source", "跟随画面"],
                      ["wide", "横屏 16:9"],
                      ["tall", "竖屏 9:16"],
                    ] as [ClipRatio, string][]
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={ratio === value}
                      disabled={phase !== "idle"}
                      onClick={() => {
                        touched.current.ratio = true;
                        setRatio(value);
                        void saveCapturePrefs({ clipRatio: value });
                        setStatus(undefined);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <label className="photo-toggle">
              <input
                type="checkbox"
                checked={withAudio}
                disabled={phase !== "idle"}
                onChange={(e) => {
                  const checked = e.currentTarget.checked;
                  touched.current.audio = true;
                  setWithAudio(checked);
                  void saveCapturePrefs({ clipAudio: checked });
                  setStatus(undefined);
                }}
              />
              <span>带上环境声音（音乐与天气）</span>
            </label>
            {withAudio && sound.muted && (
              <p className="clip-note">当前已静音，录制不会包含环境声音；可先在右上角打开声音。</p>
            )}
            <label className="photo-toggle">
              <input
                type="checkbox"
                checked={watermark}
                disabled={phase !== "idle"}
                onChange={(e) => {
                  const checked = e.currentTarget.checked;
                  touched.current.watermark = true;
                  setWatermark(checked);
                  void saveCapturePrefs({ clipWatermark: checked });
                  setStatus(undefined);
                }}
              />
              <span>添加世界名称、时间与天气水印</span>
            </label>
            {watermark && (
              <label className="photo-caption">
                <span>水印文字</span>
                <input
                  type="text"
                  value={caption}
                  maxLength={30}
                  placeholder={info.name}
                  aria-label="水印文字"
                  disabled={phase !== "idle"}
                  onChange={(e) => {
                    setCaption(e.currentTarget.value);
                    setStatus(undefined);
                  }}
                />
              </label>
            )}
            <p>
              短片只在本机生成，不会上传；分享时会打开系统分享面板，由你选择目标应用。开始前会倒计时
              3 秒，录制中可暂停或继续；自由录制最长 2 分钟，保持页面前台直到录制结束。
            </p>
          </>
        )}
      </div>
      {line && (
        <p
          className={
            "photo-status" +
            (phase === "recording" ? " recording" : "") +
            (phase === "paused" ? " paused" : "") +
            (phase === "countdown" ? " countdown" : "") +
            (error ? " error" : "")
          }
          role="status"
          aria-live="polite"
        >
          {line}
        </p>
      )}
      <div className="repair-actions">
        {phase === "idle" && (
          <>
            <button className="action pale" onClick={closeDialog}>
              关闭
            </button>
            <button className="action" onClick={start}>
              开始录制
            </button>
          </>
        )}
        {phase === "countdown" && (
          <>
            <button className="action pale" onClick={cancel}>
              取消录制
            </button>
            <button className="action" disabled>
              准备中…
            </button>
          </>
        )}
        {phase === "recording" && (
          <>
            <button className="action pale" onClick={cancel}>
              取消录制
            </button>
            <button className="action pale" onClick={pause} aria-label="暂停录制">
              暂停
            </button>
            <button className="action" onClick={stop}>
              停止录制
            </button>
          </>
        )}
        {phase === "paused" && (
          <>
            <button className="action pale" onClick={cancel}>
              取消录制
            </button>
            <button className="action pale" onClick={resume} aria-label="继续录制">
              继续
            </button>
            <button className="action" onClick={stop}>
              停止录制
            </button>
          </>
        )}
        {phase === "finishing" && (
          <>
            <button className="action pale" disabled>
              取消录制
            </button>
            <button className="action" disabled>
              正在完成…
            </button>
          </>
        )}
        {phase === "done" && (
          <>
            <button className="action pale" disabled={sharing} onClick={closeDialog}>
              关闭
            </button>
            <button className="action pale" disabled={sharing} onClick={again}>
              重新录制
            </button>
            {shareable && (
              <button className="action pale" disabled={sharing} onClick={share}>
                {sharing ? "正在分享…" : "分享短片"}
              </button>
            )}
            <button className="action" disabled={sharing} onClick={save}>
              保存 {result?.ext.toUpperCase() ?? "视频"}
            </button>
          </>
        )}
      </div>
    </>
  );
}
