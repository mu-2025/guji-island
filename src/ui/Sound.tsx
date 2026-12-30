import {
  Volume2,
  VolumeX,
  Music2,
  CloudRain,
  CloudLightning,
  Waves,
  Wind,
  Snowflake,
  Speech,
  Check,
  AlertCircle,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  defaults,
  channels,
  landscape,
  leaveIsland,
  toggleSound,
  unlockSound,
  useSound,
  volume,
  setVolume,
  resetVolumes,
  readyTracks,
  needsGesture,
} from "../audio/mix";
import { useVoiceMode, setVoiceMode } from "../audio/voice";
import { dictation } from "../bridge/whisper";
import { preparePrompts } from "../bridge/reader";
import type { Game } from "../engine/game";
import { isNight, sky } from "../engine/types";
import { lite } from "../edition";
import { Sheet } from "./Sheet";
import "./sound.css";

const names = { music: "背景音乐", voice: "英语朗读", wind: "风声", rain: "雨声", snow: "雪声", thunder: "雷声", waves: "海浪声" };
const icons = { music: Music2, voice: Speech, wind: Wind, rain: CloudRain, snow: Snowflake, thunder: CloudLightning, waves: Waves };

function Mixer() {
  const sound = useSound();
  const mode = useVoiceMode();
  const [choice, setChoice] = useState(dictation.choice);
  return (
    <div className="island-mixer">
      <button className="mix-master" aria-pressed={sound.muted} onClick={() => toggleSound("muted")}>
        {sound.muted ? <VolumeX size={21} /> : <Volume2 size={21} />}
        {sound.muted ? "打开声音" : "关闭所有声音"}
      </button>
      {channels.map((channel) => {
        const Icon = icons[channel],
          off = sound.off.includes(channel),
          value = sound.volume[channel];
        const silent = off || value === 0;
        const Toggle = silent ? VolumeX : Volume2;
        return (
          <div key={channel} className="mix-track" data-quiet={silent || sound.muted}>
            <Icon size={18} />
            <span>{names[channel]}</span>
            <output>{off ? "静音" : value + "%"}</output>
            <input
              type="range"
              aria-label={names[channel] + "音量"}
              min="0"
              max="100"
              value={value}
              onChange={(e) => setVolume(channel, e.currentTarget.valueAsNumber)}
            />
            <button
              aria-label={(silent ? "打开" : "关闭") + names[channel]}
              onClick={() => {
                if (!value) setVolume(channel, defaults[channel]);
                else toggleSound(channel);
              }}
            >
              <Toggle size={18} />
            </button>
          </div>
        );
      })}
      <button className="mix-reset" onClick={resetVolumes}>
        <RotateCcw size={14} />
        恢复默认音量
      </button>
      {lite && (
        <div className="mix-status">
          <label>
            动态英文朗读
            <select value={mode} onChange={(e) => setVoiceMode(e.currentTarget.value as typeof mode)}>
              <option value="ask">首次播放时询问</option>
              <option value="device">浏览器朗读</option>
              <option value="click">点击时云端合成</option>
            </select>
          </label>
          固定提示使用内置音频。云端朗读仅在点击时将动态英文发给 Cloudflare（Aura-2），额度不足时改用浏览器。
          {choice && (
            <button
              className="sheet-skip"
              onClick={() => {
                dictation.choice = undefined;
                setChoice(undefined);
              }}
            >
              下次重选听写方式（当前{choice === "browser" ? "仅浏览器" : "云端优先"}）
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function SoundButton({ wide = false }: { wide?: boolean }) {
  const { muted } = useSound();
  const [open, setOpen] = useState(false);
  const Icon = muted ? VolumeX : Volume2;
  return (
    <>
      <button
        type="button"
        className={wide ? "action wide pale" : "tool island-sound"}
        aria-label="声音管理"
        aria-haspopup="dialog"
        data-tip="声音管理"
        onClick={() => setOpen(true)}
      >
        <Icon size={20} />
        {wide && "声音管理"}
      </button>
      {open &&
        createPortal(
          <Sheet title="声音管理" keepReading close={() => setOpen(false)}>
            <Mixer />
          </Sheet>,
          document.body,
        )}
    </>
  );
}
export function SoundOptions() {
  return <SoundButton wide />;
}

function Row({
  label,
  ok,
  error,
  detail,
}: {
  label: string;
  ok: boolean;
  error?: boolean;
  detail?: string;
}) {
  const Icon = error ? AlertCircle : ok ? Check : LoaderCircle;
  return (
    <div className="arrival-row" data-error={!!error}>
      <Icon size={16} className={!ok && !error ? "spin" : ""} />
      {label}
      <span>{detail || (error ? "未能加载" : ok ? "已就绪" : "正在加载")}</span>
    </div>
  );
}

function Arrival({ g }: { g: Game }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { weather, wind } = sky(g.w);
  const night = isNight(g.w.minute);
  const [retry, setRetry] = useState(0);
  const [music, setMusic] = useState("loading");
  const [clips, setClips] = useState("loading");
  const [stalled, setStalled] = useState(false);
  const voice = !!volume("voice");
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const timeout = window.setTimeout(() => setStalled(true), 30000);
    return () => {
      node.close();
      window.clearTimeout(timeout);
    };
  }, []);
  useEffect(() => {
    let active = true;
    setMusic("loading");
    setClips("loading");
    readyTracks(weather, wind, night).then(
      () => {
        if (active) setMusic("done");
      },
      () => {
        if (active) setMusic("error");
      },
    );
    if (voice) {
      Promise.resolve()
        .then(preparePrompts)
        .then(
          () => {
            if (active) setClips("done");
          },
          () => {
            if (active) setClips("error");
          },
        );
    }
    return () => {
      active = false;
    };
  }, [weather, wind, night, voice, retry]);
  const scene = g.initialScene === "ready";
  const error = g.initialScene === "failed" || (!scene && g.initialScene === "loading" && stalled);
  const missing = g.initialScene === "missing";
  const audioError = music === "error" || (voice && clips === "error");
  const voiceDone = !voice || clips === "done";
  const ready = scene && music === "done" && voiceDone;
  const enter = () => {
    unlockSound();
    g.arriving = false;
    g.notify();
  };
  useEffect(() => {
    if (ready && !needsGesture()) {
      g.arriving = false;
      g.notify();
    }
  }, [g, ready]);
  return (
    <dialog
      ref={dialog}
      className="island-arrival"
      aria-label="正在登岛"
      onCancel={(e) => e.preventDefault()}
    >
      <div className="arrival-ripple">
        <img src="/guji.png" alt="" />
      </div>
      <h2>咕叽来接你啦</h2>
      <section aria-live="polite">
        <Row
          label="小岛与造物"
          ok={scene}
          error={missing || error}
          detail={missing ? "部分造物缺失" : undefined}
        />
        <Row
          label="音乐与环境声"
          detail={
            volume("music") || volume("rain") || volume("wind") || volume("snow") ? undefined : "已静音"
          }
          ok={music === "done"}
          error={music === "error"}
        />
        {voice && <Row label="内置英语提示" ok={voiceDone} error={clips === "error"} />}
      </section>
      <div className="arrival-actions">
        {(error || missing) && <button onClick={() => location.reload()}>重新加载小岛</button>}
        {audioError && <button onClick={() => setRetry((n) => n + 1)}>重试声音</button>}
        {(scene || missing) && (
          <button onClick={enter}>
            {missing
              ? "忽略缺失造物并进入"
              : audioError
                ? "跳过失败项进入"
                : ready
                  ? "开启声音并进入"
                  : music === "done"
                    ? "语音后台准备，先进入"
                    : "先进入，声音稍后播放"}
          </button>
        )}
      </div>
    </dialog>
  );
}

export function IslandAudio({ g }: { g: Game }) {
  const { weather, wind } = sky(g.w);
  const night = isNight(g.w.minute);
  const quiet = g.arriving || g.recording || !!g.reel;
  useEffect(() => {
    window.addEventListener("pointerdown", unlockSound);
    window.addEventListener("keydown", unlockSound);
    return () => {
      window.removeEventListener("pointerdown", unlockSound);
      window.removeEventListener("keydown", unlockSound);
      leaveIsland();
    };
  }, []);
  useLayoutEffect(() => {
    landscape(weather, wind, night, quiet);
  }, [weather, wind, night, quiet]);
  return g.arriving ? <Arrival g={g} /> : null;
}
