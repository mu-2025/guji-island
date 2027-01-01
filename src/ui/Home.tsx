import { cloudEnabled } from "../bridge/save-session";
import { ArrowRight, CircleCheck, LockKeyhole, Pause, Play, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Game } from "../engine/game";
import loop from "./island.mp4";
import animatedIsland from "./island-loop.webp";
import island from "./island.webp";
import github from "./github.svg";
import wechatIcon from "./wechat.svg";
import groupCode from "./guji-group.webp";
import wechat from "./guji-wechat.webp";
import { AISettings } from "./AISettings";
import { SoundButton } from "./Sound";
import { unlockSound } from "../audio/mix";
import { Sheet } from "./Sheet";

function IslandLoop() {
  const video = useRef<HTMLVideoElement>(null);
  const [autoplay] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [playing, setPlaying] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [failed, setFailed] = useState(false);
  const description = "咕叽在屋前挥手，小象在池边喝水，小猴穿过彩虹桥，星空鲸游过树梢";

  function animateImage() {
    setFallback(true);
    setPlaying(true);
  }

  useEffect(() => {
    const player = video.current;
    if (!autoplay || !player) return;
    // Some mobile browsers reject even silent inline playback. Only fetch WebP on failure.
    player.defaultMuted = player.muted = true;
    void player.play().catch((error) => {
      if (player === video.current && error.name !== "AbortError") animateImage();
    });
  }, [autoplay]);

  if (failed) return <img src={island} width="1600" height="900" alt={description} />;
  return (
    <>
      {fallback ? (
        <img
          src={playing ? animatedIsland : island}
          alt={description}
          onError={() => setFailed(true)}
        />
      ) : (
        <video
          ref={video}
          src={loop}
          poster={island}
          width="1600"
          height="900"
          aria-label={description}
          preload="none"
          muted
          playsInline
          loop
          onPlaying={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => (autoplay ? animateImage() : setFailed(true))}
        />
      )}
      <button
        className="home-playback"
        aria-label={playing ? "暂停小岛动画" : "播放小岛动画"}
        onClick={() => {
          const player = video.current;
          if (fallback) setPlaying(!playing);
          else if (player?.paused) void player.play().catch(animateImage);
          else player?.pause();
        }}
      >
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
    </>
  );
}

function HomeLinks() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <nav className="home-links" aria-label="关注与共建">
        <SoundButton />
        <button
          aria-label="微信公众号与开源社群"
          title="微信公众号与开源社群"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <img src={wechatIcon} width="28" height="28" alt="" />
        </button>
        <a
          href="https://github.com/mu-2025/guji-island"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="在 GitHub 查看开源完整版"
          title="GitHub · 开源完整版"
        >
          <img src={github} width="24" height="24" alt="" />
        </a>
      </nav>
      {open && (
        <Sheet title="微信扫一扫" close={() => setOpen(false)}>
          <div className="home-follow">
            <section>
              <img src={wechat} width="258" height="258" alt="咕叽口语公众号二维码" />
              <h3>公众号</h3>
            </section>
            <section>
              <img src={groupCode} width="258" height="258" alt="咕叽岛共建群入群二维码" />
              <h3>加入社群，一起共建</h3>
            </section>
          </div>
          <p className="home-contact">
            群码过期？关注公众号，发送<strong>「开源社群」</strong>获取新群码，也可直接留言。
          </p>
        </Sheet>
      )}
    </>
  );
}

export function Home({ g }: { g: Game }) {
  const [problem, report] = useState("");
  function enter() {
    try {
      if (!window.isSecureContext || !window.indexedDB) throw Error();
    } catch {
      report("请用支持本地存储的浏览器通过 HTTPS 打开，并允许此站点保存数据。");
      return;
    }
    const context = document.createElement("canvas").getContext("webgl2");
    if (!context) {
      report("小岛需要 WebGL 2。请打开浏览器硬件加速，或换用新版浏览器。");
      return;
    }
    context.getExtension("WEBGL_lose_context")?.loseContext();
    unlockSound();
    location.hash = "play";
  }
  return (
    <div className="island-home">
      <div className="home-bar">
        <div className="home-logo">
          <span className="crest">
            <img alt="" src="/icon.png" />
          </span>
          <span>
            咕叽岛<span className="home-subtitle"> · 造物计划</span>
          </span>
          <span className="home-edition">轻量版</span>
        </div>
        <HomeLinks />
      </div>
      <section className="home-hero">
        <div className="home-message">
          <div className="home-tag">
            <Sparkles size={18} fill="#ffdb72" />
            语言即世界
          </div>
          <h1>
            用英语，
            <br />
            创造你的世界
          </h1>
        </div>
        <div className="home-scene">
          <IslandLoop />
        </div>
        <div className="home-intro">
          <p>说一句英语，让小岛下雨，或请一只星空鲸游过树梢。和咕叽一起，看看明早岛上会发生什么。</p>
          <div className="home-actions">
            <button className="enter-island" onClick={enter}>
              进入小岛
              <ArrowRight size={21} />
            </button>
            {cloudEnabled && (
              <button className="home-config" onClick={() => location.assign("/cloud/")}>
                登录 / 云存档
              </button>
            )}
            <AISettings g={g} home />
          </div>
          <small>
            <span>
              <CircleCheck size={14} />
              无需登录，未配置 AI 也能玩
            </span>
            <span>
              <LockKeyhole size={14} />
              {cloudEnabled
                ? "单机存档保存在本机，云存档可跨设备续玩"
                : "存档保存在此浏览器，请定期导出"}
            </span>
          </small>
          {problem && (
            <p className="home-error" role="alert">
              {problem}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
