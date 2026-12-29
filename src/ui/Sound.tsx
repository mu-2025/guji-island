import { Volume2, VolumeX, Music2, CloudRain } from "lucide-react";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { landscape, leaveIsland, toggleSound, unlockSound, useSound } from "../audio/mix";
import { prepareVoice, subscribeVoice, voiceProgress } from "../audio/voice";
import { silence } from "../bridge/reader";
import type { Game } from "../engine/game";
import { isNight, sky } from "../engine/types";
import { lite } from "../edition";
import "./sound.css";

export function SoundButton() {
  const { muted } = useSound();
  const name = muted ? "打开声音" : "关闭所有声音";
  const Icon = muted ? VolumeX : Volume2;
  return (
    <button
      type="button"
      className="tool island-sound"
      aria-label={name}
      data-tip={name}
      onClick={() => {
        if (!muted) silence();
        toggleSound("muted");
      }}
    >
      <Icon size={20} />
    </button>
  );
}

export function SoundOptions() {
  const { music, effects } = useSound();
  const progress = useSyncExternalStore(subscribeVoice, voiceProgress);
  return (
    <>
      <div className="audio-options">
        <button aria-pressed={music} onClick={() => toggleSound("music")}>
          <Music2 size={16} />
          背景音乐
        </button>
        <button aria-pressed={effects} onClick={() => toggleSound("effects")}>
          <CloudRain size={16} />
          天气音效
        </button>
      </div>
      {lite && (
        <p>
          咕叽的声音 · Kokoro Heart
          <br />
          {progress === 100 ? (
            "已就绪，英语在此设备合成。"
          ) : progress > 0 ? (
            "正在准备语音包（" + progress + "%）"
          ) : (
            <button className="link" onClick={prepareVoice}>
              {progress < 0 ? "语音包不可用，点击重试" : "下载语音包（约 104 MB）"}
            </button>
          )}
        </p>
      )}
    </>
  );
}

export function IslandAudio({ g }: { g: Game }) {
  const { weather, wind } = sky(g.w);
  const night = isNight(g.w.minute);
  const quiet = g.recording || !!g.reel;
  const { muted } = useSound();
  const progress = useSyncExternalStore(subscribeVoice, voiceProgress);
  const [entering, setEntering] = useState(lite);
  useEffect(() => {
    const end = window.setTimeout(() => setEntering(false), 2000);
    window.addEventListener("pointerdown", unlockSound);
    window.addEventListener("keydown", unlockSound);
    return () => {
      window.clearTimeout(end);
      window.removeEventListener("pointerdown", unlockSound);
      window.removeEventListener("keydown", unlockSound);
      leaveIsland();
    };
  }, []);
  useLayoutEffect(() => {
    landscape(weather, wind, night, quiet);
  }, [weather, wind, night, quiet]);
  useEffect(() => {
    const network = (
      navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection;
    if (
      lite &&
      !muted &&
      !network?.saveData &&
      !network?.effectiveType?.includes("2g") &&
      voiceProgress() === 0
    )
      prepareVoice();
  }, [muted]);
  if (!entering) return null;
  return (
    <div className="island-arrival">
      <div className="arrival-ripple">
        <img src="/guji.png" alt="" />
      </div>
      <h2>咕叽来接你啦</h2>
      <p role="status">
        {progress > 0 && progress < 100
          ? "正在准备咕叽的声音 · " + progress + "%"
          : progress === 100
            ? "咕叽的声音准备好了"
            : "正在登岛…"}
      </p>
      <button onClick={() => setEntering(false)}>直接进入 →</button>
    </div>
  );
}
