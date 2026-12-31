import { useEffect, useState } from "react";
import { browser, choose, discover, useDictation, whisper, type Provider } from "../bridge/dictation";
import { lite } from "../edition";

export function useProviders() {
  const [providers, set] = useState<Provider[]>();
  useEffect(() => {
    const controller = new AbortController();
    void discover(controller.signal).then((list) => {
      if (!controller.signal.aborted) set(list);
    });
    return () => controller.abort();
  }, []);
  return providers;
}

export function DictationOptions({ providers, done, canUseBrowser }: {
  providers: Provider[];
  done?: () => void;
  canUseBrowser: boolean;
}) {
  const current = useDictation();
  const choices = lite ? [...providers, whisper, ...(canUseBrowser ? [browser] : [])] : providers;
  const [selected, select] = useState(
    choices.find((item) => item.id === current?.id && item.name === current.name)?.id ??
    (done ? choices[0]?.id : ""),
  );
  const provider = choices.find((item) => item.id === selected);
  return (
    <div className="mix-status">
      <label>
        英语听写
        <select value={selected} onChange={(e) => select(e.target.value)}>
          {!done && <option value="">{lite ? "下次询问" : "原有录音方式"}</option>}
          {choices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {provider && (
        <p>
          {provider === browser
            ? "浏览器可能将录音发给它的语音服务商。"
            : <>松开发送时，{lite ? "本站" : "本机服务"}会将本句录音交给{provider.name}识别。游戏不保存录音。{!lite && "识别后的文字按现有创作设置处理。"}
              {provider === whisper && "额度不足时改用浏览器听写，浏览器可能将录音发给它的服务商。"}</>}
        </p>
      )}
      {(done || selected !== (current?.id ?? "") || provider?.name !== current?.name) && (
        <button className="sheet-action" onClick={() => { choose(provider); done?.(); }}>
          {provider ? "同意使用" + provider.name : "恢复默认方式"}
        </button>
      )}
      {!done && <p role="status">当前使用{current?.name ?? (lite ? "首次询问" : "原有录音方式")}，选择仅本页有效。</p>}
    </div>
  );
}
