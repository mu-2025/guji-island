import { SettingsButton } from "./primitives/configuration";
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
  wantsPrompts,
  setVolume,
  resetVolumes,
  retryTracks,
} from "../audio/mix";
import { useAudioFailure } from "../audio/bundled";
import { useVoiceMode, setVoiceMode } from "../audio/voice";
import { browser, choose, useDictation, whisper } from "../bridge/dictation";
import { DictationOptions, useProviders } from "./DictationOptions";
import { recognitionAPI } from "./Dictation";
import { pauseReading, preparePrompts } from "../bridge/reader";
import type { Game } from "../engine/game";
import { isNight, sky } from "../engine/types";
import { lite } from "../edition";
import { Sheet } from "./Sheet";
import "./sound.css";

const names = { music: "背景音乐", voice: "英语朗读", wind: "风声", rain: "雨声", snow: "雪声", thunder: "雷声", waves: "海浪声" };
const icons = { music: Music2, voice: Speech, wind: Wind, rain: CloudRain, snow: Snowflake, thunder: CloudLightning, waves: Waves };

function warmVoice() {
  if (lite && wantsPrompts() && window.AudioContext)
    void Promise.resolve().then(preparePrompts).catch(() => {});
}

function retryAudio() {
  retryTracks();
  warmVoice();
}

function Mixer() {
  const failed = useAudioFailure();
  const sound = useSound();
  const mode = useVoiceMode();
  const choice = useDictation();
  const providers = useProviders();
  return (
    <div className="island-mixer">
      <button className="mix-master" aria-pressed={sound.muted} onClick={() => toggleSound("muted")}>
        {sound.muted ? <VolumeX size={21} /> : <Volume2 size={21} />}
        {sound.muted ? "打开声音" : "关闭所有声音"}
      </button>
      {failed && !sound.muted && (
        <div className="mix-status" role="status">
          部分声音暂时无法加载。
          <button className="sheet-skip" onClick={retryAudio}>重试声音</button>
        </div>
      )}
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
      {providers && (providers.length > 0 || (choice && choice !== browser && choice !== whisper)) && (
        <DictationOptions providers={providers} canUseBrowser={!!recognitionAPI()} />
      )}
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
          {choice && !providers?.length && (choice === browser || choice === whisper) && (
            <button
              className="sheet-skip"
              onClick={() => choose()}
            >
              下次重选听写方式（当前{choice === browser ? "仅浏览器" : "云端优先"}）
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
  const trigger = {
    "aria-label": "声音管理",
    "aria-haspopup": "dialog",
    "data-tip": "声音管理",
    onClick: () => setOpen(true),
  } as const;
  return (
    <>
      {wide ? (
        <SettingsButton wide variant="pale" {...trigger}>
          <Icon size={20} />
          声音管理
        </SettingsButton>
      ) : (
        <button type="button" className="tool island-sound" {...trigger}>
          <Icon size={20} />
        </button>
      )}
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

function Arrival({ g }: { g: Game }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [stalled, setStalled] = useState(false);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const timeout = window.setTimeout(() => setStalled(true), 30000);
    return () => {
      node.close();
      window.clearTimeout(timeout);
    };
  }, []);
  const missing = g.initialScene === "missing";
  const error = g.initialScene === "failed" || (g.initialScene === "loading" && stalled);
  const Icon = error || missing ? AlertCircle : LoaderCircle;
  const enter = () => {
    g.arriving = false;
    g.notify();
  };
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
        <div className="arrival-row" data-error={error || missing}>
          <Icon size={16} className={error || missing ? "" : "spin"} />
          小岛与造物
          <span>{missing ? "部分造物缺失" : error ? "未能加载" : "正在加载"}</span>
        </div>
      </section>
      {(error || missing) && (
        <div className="arrival-actions">
          <button onClick={() => location.reload()}>重新加载小岛</button>
          {missing && <button onClick={enter}>忽略缺失造物并进入</button>}
        </div>
      )}
    </dialog>
  );
}

export function IslandAudio({ g }: { g: Game }) {
  const { weather, wind } = sky(g.w);
  const night = isNight(g.w.minute);
  const quiet = g.arriving || g.recording || !!g.reel;
  const paused = g.speed === 0;
  useEffect(() => {
    window.addEventListener("pointerdown", unlockSound);
    window.addEventListener("keydown", unlockSound);
    window.addEventListener("click", unlockSound);
    return () => {
      window.removeEventListener("pointerdown", unlockSound);
      window.removeEventListener("keydown", unlockSound);
      window.removeEventListener("click", unlockSound);
      leaveIsland();
    };
  }, []);
  useLayoutEffect(() => {
    landscape(weather, wind, night, quiet, paused);
  }, [weather, wind, night, quiet, paused]);
  useLayoutEffect(() => pauseReading(paused), [paused]);
  useEffect(() => {
    if (!lite || g.arriving) return;
    unlockSound();
    warmVoice();
    window.addEventListener("online", retryAudio);
    return () => window.removeEventListener("online", retryAudio);
  }, [g.arriving]);
  return g.arriving ? <Arrival g={g} /> : null;
}
