import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight } from "lucide-react";
import { browser, choose, discover, useDictation, whisper, type Provider } from "../bridge/dictation";
import { lite } from "../edition";
import { Sheet } from "./Sheet";
import { SettingsButton } from "./primitives/configuration";
import "./dictation.css";

import { recognitionAPI } from "./voice/recognition";

function useProviders(load = true) {
  const [providers, set] = useState<Provider[]>();
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    void discover(controller.signal).then((list) => {
      if (!controller.signal.aborted) set(list);
    });
    return () => controller.abort();
  }, [load]);
  return providers;
}

export function DictationSetting({ disabled, keep }: { disabled: boolean; keep: boolean }) {
  const [open, show] = useState(false);
  const current = useDictation();
  const providers = useProviders(!lite);
  if (!lite && !providers?.length && !current) return null;
  return (
    <>
      <SettingsButton
        className="world-config"
        aria-label="英语听写"
        aria-describedby="dictation-status"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => show(true)}
      >
        英语听写
        <span className="setting-value" id="dictation-status">
          {current?.name ?? (lite ? "使用时询问" : "原有录音方式")}
        </span>
        <ChevronRight size={16} aria-hidden />
      </SettingsButton>
      {open && createPortal(<DictationOptions keep={keep} initial={providers} close={() => show(false)} />, document.body)}
    </>
  );
}

type Options = { keep: boolean; close: () => void; prepare?: () => void };

export function DictationOptions({ close, prepare, initial, keep }: Options & { initial?: Provider[] }) {
  const loaded = useProviders(!initial);
  const providers = initial ?? loaded;
  return (
    <Sheet title="选择英语听写方式" close={close}>
      {providers ? (
        <Choices keep={keep} providers={providers} close={close} prepare={prepare} />
      ) : (
        <p role="status">正在获取听写方式…</p>
      )}
    </Sheet>
  );
}

function Choices({ providers, close, prepare, keep }: Options & { providers: Provider[] }) {
  const current = useDictation();
  const choices = lite ? [...providers, whisper, ...(recognitionAPI() ? [browser] : [])] : providers;
  const [selected, select] = useState(
    choices.find((item) => item.id === current?.id && item.name === current.name) ?? choices[0],
  );
  const unchanged = selected?.id === current?.id && selected?.name === current?.name;
  const apply = (provider?: Provider) => {
    choose(provider);
    close();
    if (provider) prepare?.();
  };
  return (
    <div className="dictation-options">
      {choices.length ? (
        <>
          <div className="dictation-list" role="radiogroup" aria-label="听写服务">
            {choices.map((item) => (
              <label key={item.id}>
                <input
                  type="radio"
                  name="dictation-provider"
                  checked={item === selected}
                  onChange={() => select(item)}
                />
                {item.name}
              </label>
            ))}
          </div>
          <div className="dictation-note" aria-live="polite">
            {selected === browser ? (
              <>浏览器可能把录音发给它的语音服务商。</>
            ) : (
              <>
                松开后，录音发给{selected.name}识别。
                {selected === whisper && "额度不足时改用浏览器，可能联网。"}
              </>
            )}
            {selected === browser
              ? "浏览器只返回文字，回放可补录。"
              : keep
                ? "已开启本机留存，可在设置中关闭或清除原声。"
                : "游戏不保存录音，可在设置中开启留存。"}
            创作 AI 启用后可能收到指令文字。
          </div>
          <small>{prepare ? "按住说话，松开发送，拖到垃圾桶松开取消。限 30 秒。" : "选择仅在本页有效。"}</small>
          <button className="sheet-action" onClick={() => unchanged ? close() : apply(selected)}>
            {unchanged ? "完成" : "同意使用"}
          </button>
        </>
      ) : (
        <p role="status">暂无可用的听写服务。</p>
      )}
      {prepare ? (
        <button className="sheet-skip" onClick={close}>继续打字</button>
      ) : current && (
        <button className="sheet-skip" onClick={() => apply()}>
          {lite ? "下次使用时询问" : "恢复原有录音方式"}
        </button>
      )}
    </div>
  );
}
