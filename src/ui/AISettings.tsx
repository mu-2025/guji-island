import { useState } from "react";
import {
  Check,
  ChevronRight,
  KeyRound,
  LockKeyhole,
  Pause,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  companion,
  configure,
  disconnect,
  enableSite,
  pairCodex,
  removeProfile,
  siteAvailable,
  siteEndpoint,
  subscriptionAvailable,
  switchProfile,
  useConnection,
  useProfiles,
} from "../bridge/browserAI";
import { providers, type Provider } from "../bridge/aiProviders";
import type { Game } from "../engine/game";
import { AIModelPicker } from "./AIModelPicker";
import { Sheet } from "./Sheet";
import { StorageSettings } from "./StorageSettings";
import openai from "./providers/openai.svg";
import claude from "./providers/claude.svg";
import gemini from "./providers/gemini.svg";
import deepseek from "./providers/deepseek.svg";
import kimi from "./providers/kimi.svg";
import zhipu from "./providers/zhipu.svg";

const icons: Record<Provider["name"], string> = {
  OpenAI: openai,
  Claude: claude,
  Gemini: gemini,
  DeepSeek: deepseek,
  Kimi: kimi,
  智谱: zhipu,
};

function Consent({ recipient, temporary = false }: { recipient: string; temporary?: boolean }) {
  return (
    <>
      <label className="ai-consent">
        <input type="checkbox" required />
        <span>
          同意向 {recipient} 发送指令、相关对话、场景和英语助手内容。
          {temporary ? "仅本页有效。" : "服务商可能留存数据并计费。"}
        </span>
      </label>
      <details className="ai-details">
        <summary>
          <ShieldCheck size={15} />
          数据与费用说明
          <ChevronRight size={14} />
        </summary>
        <div>
          创作会发送未匹配的指令、相关对话、场景、造型代码和法则。造型出错时会把代码和诊断发回原模型，每次创作最多自动修复一次，可能额外计费。
          英语助手按需发送待译文字、单轮对话或物体、时间和天气信息。
          {!temporary && "密钥加密保存在此浏览器，不随世界导出。共享设备请取消记住配置。"}
        </div>
      </details>
    </>
  );
}

type PanelActions = {
  locked: boolean;
  run: (action: () => Promise<void>, close?: boolean) => Promise<void>;
};

function SavedModels({
  profiles,
  locked,
  run,
}: PanelActions & { profiles: ReturnType<typeof useProfiles> }) {
  const current = useConnection();
  return (
    <section className="ai-saved">
      <div className="ai-line">
        <h3>我的模型</h3>
        {current && (
          <button disabled={locked} onClick={() => run(() => switchProfile())}>
            <Pause size={14} />
            暂停 AI
          </button>
        )}
      </div>
      <div className="model-list">
        {profiles.map((item) => {
          const selected = current?.uid === item.uid;
          const preset = providers.find((p) => p.endpoint === item.endpoint);
          const name =
            siteAvailable && item.endpoint === siteEndpoint
              ? "本站 AI"
              : subscriptionAvailable && item.endpoint === companion
                ? "Codex"
                : (preset?.name ?? new URL(item.endpoint).host);
          return (
            <div className="model-row" key={item.uid} data-active={selected}>
              <button
                disabled={locked || selected || !item.available}
                aria-pressed={selected}
                onClick={() => run(() => switchProfile(item.uid))}
              >
                {preset ? <img src={icons[preset.name]} alt="" /> : <Sparkles size={20} />}
                <span>
                  <strong>{name}</strong>
                  {!item.remembered && <small>仅本页</small>}
                  <span>{item.model}</span>
                  {!preset && item.endpoint.startsWith("https:") && <small>{item.endpoint}</small>}
                </span>
                <b>
                  {selected ? (
                    <>
                      <Check size={15} />
                      使用中
                    </>
                  ) : item.available ? (
                    "启用"
                  ) : (
                    "缺少密钥"
                  )}
                </b>
              </button>
              <button
                disabled={locked}
                aria-label={"删除 " + name + " " + item.model}
                onClick={() => {
                  if (confirm("删除 " + name + " · " + item.model + "？"))
                    void run(() => removeProfile(item.uid));
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function SubscriptionForm({ saving, locked, run }: PanelActions & { saving: boolean }) {
  return (
    <form
      method="post"
      autoComplete="off"
      className="ai-pair"
      onSubmit={(e) => {
        e.preventDefault();
        const code = String(new FormData(e.currentTarget).get("code"));
        void run(() => pairCodex(code), true);
      }}
    >
      <div className="ai-line">
        <h3>本机 Codex</h3>
        <a
          href="https://github.com/mu-2025/guji-island/blob/main/docs/providers.md#本机轻量版连接-codex"
          target="_blank"
          rel="noreferrer"
        >
          配对说明
        </a>
      </div>
      <p>使用 ChatGPT 订阅额度。替换模型 ID 后运行</p>
      <code>python3 -m service.web_codex 模型ID {location.origin}</code>
      <label>
        一次性配对码
        <input
          type="password"
          autoComplete="off"
          required
          name="code"
          placeholder="输入终端显示的配对码"
        />
      </label>
      <Consent recipient="OpenAI" temporary />
      <button className="sheet-action" disabled={locked}>
        {saving ? "配对中…" : "配对并启用"}
      </button>
    </form>
  );
}

function AIPanel({ g, home, dismiss }: { g: Game; home: boolean; dismiss: () => void }) {
  const [error, warn] = useState("");
  const [saving, setSaving] = useState(false);
  const [subscription, setSubscription] = useState(false);
  const [provider, select] = useState<Provider>();
  const profiles = useProfiles();
  const busy = !!g.active || g.queue.length > 0 || g.recording;
  const locked = busy || saving;
  const choose = (item?: Provider) => {
    select(item);
    warn("");
  };
  const run = async (action: () => Promise<void>, close = false) => {
    if (locked) return;
    setSaving(true);
    warn("");
    g.cancelReply();
    try {
      await action();
      if (close) dismiss();
    } catch (err) {
      warn(err instanceof Error ? err.message : "操作失败，请重试。");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Sheet key={provider?.name} title="AI 配置" close={() => !saving && dismiss()}>
      <div className="ai-panel">
        {provider ? (
          <form
            method="post"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              void run(
                () =>
                  configure(
                    provider.endpoint,
                    String(data.get("model")),
                    String(data.get("key") ?? ""),
                    data.has("remember"),
                    String(data.get("reuse") ?? ""),
                  ),
                true,
              );
            }}
          >
            <div className="ai-line ai-provider-heading">
              <strong>
                <img src={icons[provider.name]} alt="" />
                {provider.name}
              </strong>
              <button type="button" disabled={saving} onClick={() => choose()}>
                更换服务商
              </button>
            </div>
            <AIModelPicker provider={provider} locked={locked} />
            <label className="ai-consent">
              <input type="checkbox" name="remember" defaultChecked />
              记住配置
              <small>
                <LockKeyhole size={13} />
                本机加密保存
              </small>
            </label>
            <Consent recipient={provider.name} />
            <button className="sheet-action" disabled={locked}>
              {saving ? "正在启用…" : "启用 AI"}
            </button>
          </form>
        ) : (
          <>
            {profiles.length > 0 && <SavedModels profiles={profiles} locked={locked} run={run} />}
            {siteAvailable && !profiles.some((p) => p.endpoint === siteEndpoint) && (
              <details className="ai-site">
                <summary>
                  <Sparkles size={18} />
                  本站 AI · 无需密钥
                  <ChevronRight size={16} />
                </summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(enableSite, true);
                  }}
                >
                  <Consent recipient="本站 AI" temporary />
                  <button className="sheet-action" disabled={locked}>
                    启用本站 AI
                  </button>
                </form>
              </details>
            )}
            {subscriptionAvailable && (
              <div className="ai-tabs" role="group" aria-label="接入方式">
                {["API 密钥", "订阅授权"].map((label, i) => (
                  <button
                    key={label}
                    disabled={saving}
                    aria-pressed={subscription === (i === 1)}
                    onClick={() => {
                      setSubscription(i === 1);
                      warn("");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {subscriptionAvailable && subscription ? (
              <SubscriptionForm saving={saving} locked={locked} run={run} />
            ) : (
              <section>
                <div className="ai-line">
                  <h3>{profiles.length ? "添加模型" : "选择服务商"}</h3>
                  {!subscriptionAvailable && (
                    <small>
                      <KeyRound size={14} />
                      API 密钥
                    </small>
                  )}
                </div>
                <div className="ai-providers">
                  {providers.map((item) => (
                    <button key={item.name} type="button" disabled={saving} onClick={() => choose(item)}>
                      <img src={icons[item.name]} alt="" />
                      {item.name}
                    </button>
                  ))}
                </div>
              </section>
            )}
            {(profiles.length > 0 || home) && (
              <div className="ai-footer">
                {home && <StorageSettings g={g} />}
                {profiles.length > 0 && (
                  <button
                    className="ai-clear"
                    disabled={locked}
                    onClick={() => {
                      if (confirm("关闭 AI 并清除全部模型配置？")) void run(disconnect);
                    }}
                  >
                    清除全部配置
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {error && (
          <p className="sheet-error" role="alert">
            {error}
          </p>
        )}
        {busy && <p role="status">请等当前任务结束再修改配置。</p>}
      </div>
    </Sheet>
  );
}

export function AISettings({
  g,
  home = false,
  panel = false,
  learning = false,
}: {
  g: Game;
  home?: boolean;
  panel?: boolean;
  learning?: boolean;
}) {
  const [open, set] = useState(false);
  const current = useConnection();
  return (
    <>
      <button
        type="button"
        className={
          (learning
            ? "study-config"
            : panel
              ? "world-config"
              : home
                ? "home-config"
                : "tool ai-config") + (current ? " connected" : "")
        }
        data-tip={current ? "AI 设置" : learning ? "启用翻译、灵感和表达整理" : "配置 AI，自由创作"}
        aria-label={learning ? "配置助手模型" : "AI 配置"}
        disabled={g.recording}
        onClick={() => set(true)}
      >
        {!panel && (home ? <SlidersHorizontal size={18} /> : <Sparkles size={19} />)}
        {panel ? (
          <>
            AI 配置
            <span className="setting-value">{current ? "已启用" : "未启用"}</span>
          </>
        ) : (
          <>
            {home && (current ? "AI 已启用" : "AI 配置")}
            {learning && "配置 AI"}
          </>
        )}
        {panel && <ChevronRight size={16} />}
      </button>
      {open && <AIPanel g={g} home={home} dismiss={() => set(false)} />}
    </>
  );
}
