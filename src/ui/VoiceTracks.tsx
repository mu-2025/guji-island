import { ConfirmDelete } from "./primitives/ConfirmDelete";
import { SettingsSwitch } from "./primitives/configuration";
import { Download, Mic, ShieldCheck, Square, Trash2, Upload, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Game } from "../engine/game";
import type { Player, VoiceMode } from "../cinema/player";
import { capture } from "../bridge/voice";
import { lite } from "../edition";
import { wav } from "../bridge/pcm";
import { playOriginal, useReader, silence } from "../bridge/reader";
import { getVoice, removeVoices, setVoice } from "../engine/storage";

export function SavedVoice({ g, id }: { g: Game; id: string }) {
  const audio = useReader();
  const [url, show] = useState(""),
    [ask, confirm] = useState(false);
  useEffect(() => {
    let closed = false,
      resource = "";
    void getVoice(id)
      .then((blob) => {
        if (closed) return;
        if (blob) resource = URL.createObjectURL(blob);
        show(resource);
      })
      .catch(() => show(""));
    return () => {
      closed = true;
      if (resource) URL.revokeObjectURL(resource);
    };
  }, [id, g.voiceRevision]);
  if (!url) return null;
  const on = audio.focus === id && audio.phase !== "idle";
  const remove = async () => {
    if (!ask) {
      confirm(true);
      return;
    }
    if (on) silence();
    try {
      await setVoice(id, false);
      g.voiceRevision++;
      show("");
      g.toast("已删除这句原声，文字仍保留。");
    } catch {
      g.toast("录音没有删除，请重新尝试。");
    }
  };
  return (
    <div className="voice-row">
      <button disabled={g.recording} onClick={() => void playOriginal(id, g.toast)}>
        {on ? <Square size={14} /> : <Volume2 size={16} />}
        {on ? "停止" : "听原声"}
      </button>
      <a
        href={url}
        aria-label="保存原声 WAV"
        data-tip="保存原声 WAV"
        download={"Guji-Island-" + id.slice(0, 8) + ".wav"}
      >
        <Download size={16} />
      </a>
      <button aria-label={ask ? "确认删除这句原声" : "删除这句原声"} onClick={remove}>
        <Trash2 size={15} />
        {ask && "确认删除"}
      </button>
      {ask && (
        <button aria-label="保留这句原声" onClick={() => confirm(false)}>
          <X size={14} />
        </button>
      )}
    </div>
  );
}
export function VoicePrivacy({ g }: { g: Game }) {
  const [ask, confirm] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      {!lite && (
        <div className="setting-row voice-pref">
          <div className="setting-main">
            <b>保留对话原声</b>
            <p id="keep-voice-detail">仅用于原有录音方式。开启语音接入时，创作服务也会收到录音。</p>
          </div>
          <SettingsSwitch
            label="保留对话原声"
            aria-describedby="keep-voice-detail"
            checked={g.keepVoice}
            onCheckedChange={g.retainVoice}
          />
        </div>
      )}
      <div className="setting-row voice-pref">
        <div className="setting-main">
          <b>保留听写原声</b>
          <p id="keep-dictation">留在此浏览器，可在对话和回放中听到。同用设备的人也能听到。浏览器听写只返回文字。备份不含录音。</p>
          <div className="setting-actions">
            <button
              type="button"
              ref={trigger}
              className="setting-link danger"
              aria-haspopup="dialog"
              onClick={() => confirm(true)}
            >
              <Trash2 size={15} aria-hidden />
              清除本机录音
            </button>
            {ask && (
              <ConfirmDelete
                title="清除本机录音？"
                cancelLabel="保留"
                confirmLabel="确认清除"
                confirmName="确认清除所有世界的原声、补录和补录台词"
                failure="录音没有删除，请重试。"
                onConfirm={async () => {
                  silence();
                  await removeVoices();
                }}
                onClose={(completed) => {
                  confirm(false);
                  if (completed) {
                    g.voiceRevision++;
                    g.toast("本机当前档案下所有世界的原声、补录和补录台词已清除。");
                  }
                  requestAnimationFrame(() => {
                    // The dialog can restore focus without scrolling after a layout change.
                    trigger.current?.focus({ preventScroll: true });
                    trigger.current?.scrollIntoView({ block: "center", inline: "nearest" });
                  });
                }}
              >
                <p>影响当前档案的所有世界</p>
                <p className="delete-scope"><Trash2 size={16} aria-hidden />永久删除原声、补录和补录台词</p>
                <p className="keep-scope"><ShieldCheck size={16} aria-hidden />保留原对话文字和回放画面</p>
              </ConfirmDelete>
            )}
          </div>
        </div>
        <SettingsSwitch
          label="保留听写原声"
          aria-describedby="keep-dictation"
          disabled={g.recording}
          checked={g.keepDictation}
          onCheckedChange={g.retainDictation}
        />
      </div>
    </>
  );
}

export function VoiceSource({
  p,
  blocked,
  rec,
  setRec,
}: {
  p: Player;
  blocked: boolean;
  rec: boolean;
  setRec: (v: boolean) => void;
}) {
  const stop = useRef<Awaited<ReturnType<typeof capture>> | undefined>(undefined);
  const file = useRef<HTMLInputElement>(null),
    alive = useRef(true),
    meter = useRef<HTMLMeterElement>(null);
  const [waiting, wait] = useState(false),
    [error, warn] = useState(""),
    [second, clock] = useState(0),
    [del, confirm] = useState(false);
  function finish(save: boolean) {
    const session = stop.current;
    if (!session) return;
    stop.current = undefined;
    const { pcm, peak } = session();
    setRec(false);
    if (save) {
      if (peak < 0.004 || pcm.length < 5850) {
        warn("没有听清，原来的声音已保留。");
        return;
      }
      void p.changeSound("retake", wav(pcm));
    }
  }
  async function begin() {
    p.pause();
    silence();
    wait(true);
    warn("");
    confirm(false);
    try {
      const session = await capture((value) => {
        if (meter.current) meter.current.value = value;
      }, 120);
      if (!alive.current || document.hidden) {
        session();
        return;
      }
      stop.current = session;
      clock(0);
      setRec(true);
    } catch {
      warn("无法使用麦克风，请检查权限或导入音频。");
    } finally {
      if (alive.current) wait(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    const hide = () => {
      if (document.hidden) finish(false);
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", hide);
      stop.current?.();
      stop.current = undefined;
    };
  }, []);
  useEffect(() => {
    if (!rec) return;
    const timer = window.setInterval(() => clock((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [rec]);
  useEffect(() => {
    if (second >= 120 && rec) finish(true);
  }, [second, rec]);
  const locked = blocked || waiting || rec;
  return (
    <div className="sound-choice">
      <label>
        声音
        <select
          aria-label="回放声音"
          disabled={locked}
          value={p.mode}
          onChange={(e) => {
            confirm(false);
            void p.changeSound(e.currentTarget.value as VoiceMode);
          }}
        >
          {p.mic && <option value="original">我的原声</option>}
          {p.dub && <option value="retake">补录原声</option>}
          {!lite && <option value="computer">本机配音</option>}
          <option value="silent">仅音效</option>
        </select>
      </label>
      {rec ? (
        <div className="dubbing">
          <meter min="0" max="1" ref={meter} />
          <span>{second}s</span>
          <button onClick={() => finish(true)}>
            <Square size={12} />
            保存
          </button>
          <button aria-label="放弃补录" onClick={() => finish(false)}>
            <X size={14} />
          </button>
        </div>
      ) : (
        <div className="dub-tools">
          <button onClick={begin} disabled={locked}>
            <Mic size={14} />
            {waiting ? "等候麦克风" : p.dub ? "重新补录" : "补录这句"}
          </button>
          <button onClick={() => file.current?.click()} disabled={locked}>
            <Upload size={14} />
            导入
          </button>
          <input
            hidden
            type="file"
            accept="audio/*,.wav,.m4a,.mp3,.aac,.webm"
            ref={file}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) {
                warn("");
                void p.changeSound("retake", f);
              }
            }}
          />
          {p.dub && (
            <button
              aria-label={del ? "确认删除补录" : "删除补录"}
              disabled={locked}
              onClick={() => {
                if (!del) {
                  confirm(true);
                  return;
                }
                confirm(false);
                void p.changeSound(p.mic ? "original" : lite ? "silent" : "computer", undefined, true);
              }}
            >
              <Trash2 size={13} />
              {del && "确认"}
            </button>
          )}
        </div>
      )}
      {!rec && (
        <small>
          补录和导入仅存本机。{p.mode === "original" || p.mode === "retake"
            ? "导出视频会包含所选录音。"
            : "导出视频不含你的录音。"}
        </small>
      )}
      {rec && <p className="read-quote">{p.text}</p>}
      {error && <p className="film-note">{error}</p>}
    </div>
  );
}
