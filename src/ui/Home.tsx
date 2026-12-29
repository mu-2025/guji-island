import { ArrowRight, CloudRain, CircleCheck, LockKeyhole, Pause, Play, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import type { Game } from "../engine/game";
import loop from "./island.mp4";
import island from "./island.webp";
import github from "./github.svg";
import wechatIcon from "./wechat.svg";
import groupCode from "./guji-group.webp";
import wechat from "./guji-wechat.webp";
import { AISettings } from "./AISettings";
import { Sheet } from "./Sheet";

function IslandLoop() {
  const video = useRef<HTMLVideoElement>(null);
  const [autoplay] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const description = "咕叽和两只绒团在橡果屋前，四周环绕果树、花丛和海浪";
  if (failed) return <img src={island} width="1200" height="900" alt={description} />;
  return (
    <>
      <video
        ref={video}
        src={loop}
        poster={island}
        width="1024"
        height="768"
        aria-label={description}
        autoPlay={autoplay}
        preload="none"
        muted
        playsInline
        loop
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      <button
        className="home-playback"
        aria-label={playing ? "暂停小岛动画" : "播放小岛动画"}
        onClick={() => {
          const player = video.current;
          if (player?.paused) void player.play().catch(() => setPlaying(false));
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
          <div className="home-quote">
            <CloudRain size={23} color="#218a9d" fill="#abebfb" />
            Make it rain!
          </div>
        </div>
        <div className="home-intro">
          <p>说一句英语，让小岛下雨，或请一只星空鲸游过树梢。和咕叽一起，看看明早岛上会发生什么。</p>
          <div className="home-actions">
            <button className="enter-island" onClick={enter}>
              进入小岛
              <ArrowRight size={21} />
            </button>
            <AISettings g={g} home />
          </div>
          <small>
            <span>
              <CircleCheck size={14} />
              无需登录，未配置 AI 也能玩
            </span>
            <span>
              <LockKeyhole size={14} />
              存档保存在此浏览器，请定期导出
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
