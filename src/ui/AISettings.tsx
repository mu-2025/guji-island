import { useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  Settings,
  Plus,
  Globe,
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
  validateEndpoint,
} from "../bridge/browserAI";
import { providers, type Provider } from "../bridge/aiProviders";
import type { Game } from "../engine/game";
import { AIModelPicker } from "./AIModelPicker";
import { ConfirmDelete } from "./primitives/ConfirmDelete";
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

function Consent({ recipient }: { recipient: string }) {
  return (
    <>
      <label className="ai-consent">
        <input type="checkbox" required />
        <span>同意向 {recipient} 发送指令、相关对话、场景和英语助手内容。仅本页有效，可能计费。</span>
      </label>
      <details className="ai-details">
        <summary>
          <ShieldCheck size={15} />
          数据与费用说明
          <ChevronRight size={14} />
        </summary>
        <div>
          {recipient === "本站 AI"
            ? "创作会发送未匹配的指令、当前引用、场景、造型代码和法则（不含多轮旧对话与本岛记忆）。"
            : "创作会发送未匹配的指令、本页最近最多 6 轮对话（不含旧存档历史）、未暂停的本岛记忆摘要（颜色偏好、小屋约定与共同改色；可在「咕叽记住的事」暂停停发）、场景、造型代码和法则。"}
          造型出错时会把代码和诊断发回原模型，每次创作最多自动修复一次，可能额外计费。
          英语助手按需发送待译文字、单轮对话或物体、时间和天气信息。
        </div>
      </details>
    </>
  );
}

type PanelActions = {
  locked: boolean;
  run: (action: () => Promise<void>, close?: boolean) => Promise<void>;
};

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
      <Consent recipient="OpenAI" />
      <button className="sheet-action" disabled={locked}>
        {saving ? "配对中…" : "配对并启用"}
      </button>
    </form>
  );
}

type Profile = ReturnType<typeof useProfiles>[number];
type Service = { preset?: Provider; endpoint: string; profile?: Profile };

function ApiForm({
  service,
  run,
  locked,
  back,
  onBeforeRemove,
}: PanelActions & { service: Service; back: () => void; onBeforeRemove: () => void }) {
  const existing = useProfiles();
  const profiles = existing.filter((p) => p.endpoint === service.endpoint);
  const [uid, setUid] = useState(service.profile?.uid);
  const saved = profiles.find((p) => p.uid === uid);
  const [address, setAddress] = useState(service.endpoint);
  const [changed, setChanged] = useState(false);
  const [deleting, setDeleting] = useState<{ uid: string; model: string }>();
  const save = useRef<HTMLButtonElement>(null);
  const removeBtn = useRef<HTMLButtonElement>(null);
  function reviewScope() {
    const button = save.current;
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: "end" });
  }
  const reuse = !changed && saved?.available && saved.remembered ? saved.uid : "";
  return (
    <form
      className="ai-form"
      method="post"
      autoComplete="off"
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.defaultPrevented || e.nativeEvent.isComposing) return;
        if (e.repeat || e.target instanceof HTMLInputElement) {
          e.preventDefault();
          if (!e.repeat) reviewScope();
        }
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if ((e.nativeEvent as SubmitEvent).submitter !== save.current) {
          reviewScope();
          return;
        }
        const data = new FormData(e.currentTarget);
        const key = String(data.get("key") ?? "").trim();
        void run(async () => {
          if (!key && !reuse) throw Error("请填写 API 密钥。");
          const endpoint = validateEndpoint(address);
          const model = String(data.get("model")).trim();
          if (!service.preset && providers.some((p) => p.endpoint === endpoint))
            throw Error("此地址已有服务商，请返回对应卡片配置。");
          if (
            profiles.some((p) => p.uid !== uid && p.model === model && p.endpoint === endpoint) ||
            (endpoint !== service.endpoint && existing.some((p) => p.endpoint === endpoint))
          )
            throw Error("此配置已存在，请返回对应卡片编辑。");
          await configure(endpoint, model, key, true, key ? "" : reuse, uid);
          back();
        });
      }}
    >
      {profiles.length > 1 && (
        <label>
          已存配置
          <select
            className="ai-key-choice"
            value={uid}
            onChange={(e) => {
              setAddress(service.endpoint);
              setChanged(false);
              setDeleting(undefined);
              setUid(e.target.value);
            }}
          >
            {profiles.map((p) => (
              <option key={p.uid} value={p.uid}>
                {p.model}
              </option>
            ))}
          </select>
        </label>
      )}
      {!service.preset && (
        <label>
          API 地址
          <input
            name="endpoint"
            type="url"
            required
            maxLength={512}
            autoCapitalize="none"
            spellCheck={false}
            placeholder="https://api.example.com/v1"
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              setChanged(true);
            }}
          />
        </label>
      )}
      <AIModelPicker
        key={uid}
        provider={service.preset}
        address={address}
        reuse={reuse}
        initial={saved?.model}
        locked={locked}
      />
      <p className="ai-disclosure" id="provider-scope">
        创作会向所选服务发送指令、本页近期对话（不含旧档）、未暂停的本岛记忆摘要（颜色偏好、小屋约定与共同改色）、场景、造型代码和法则，可能计费。
        造型出错时，代码和诊断会发回该服务，最多自动修复一次，可能额外计费。
      </p>
      <div className="ai-actions">
        {saved && (
          <button
            type="button"
            ref={removeBtn}
            className="ai-remove"
            aria-label="删除配置"
            aria-haspopup="dialog"
            title="删除配置"
            disabled={locked}
            onClick={() => setDeleting({ uid: saved.uid, model: saved.model })}
          >
            <Trash2 size={18} />
          </button>
        )}
        <button type="submit" ref={save} className="sheet-action" aria-describedby="provider-scope" disabled={locked}>
          保存并启用
        </button>
      </div>
      {deleting && (
        <ConfirmDelete
          title={`删除 ${deleting.model} 的配置？`}
          cancelLabel="保留"
          confirmLabel="确认删除"
          failure="配置没有删除，请重试。"
          onConfirm={async () => {
            onBeforeRemove();
            await removeProfile(deleting.uid);
          }}
          onClose={(deleted) => {
            setDeleting(undefined);
            if (deleted) {
              back();
              return;
            }
            requestAnimationFrame(() => removeBtn.current?.focus({ preventScroll: true }));
          }}
        >
          <p>仅删除此浏览器保存的这条 AI 配置。</p>
          <p className="delete-scope">
            <Trash2 size={16} aria-hidden />
            移除已保存的密钥和模型设置
          </p>
          <p className="keep-scope">
            <ShieldCheck size={16} aria-hidden />
            保留全部世界存档、造物和对话
          </p>
        </ConfirmDelete>
      )}
    </form>
  );
}

function AIPanel({ g, home, dismiss }: { g: Game; home: boolean; dismiss: () => void }) {
  const [error, warn] = useState("");
  const [saving, setSaving] = useState(false);
  const [subscription, setSubscription] = useState(false);
  const [service, select] = useState<Service>();
  const [askClear, setAskClear] = useState(false);
  const clearBtn = useRef<HTMLButtonElement>(null);
  const profiles = useProfiles();
  const current = useConnection();
  const special =
    subscriptionAvailable || siteAvailable
      ? profiles.find((p) => p.endpoint === companion || p.endpoint === siteEndpoint)
      : undefined;
  const custom = profiles.filter(
    (p) => p.endpoint.startsWith("https:") && !providers.some((v) => v.endpoint === p.endpoint),
  );
  const services: Service[] = [
    ...providers.map((preset) => ({ preset, endpoint: preset.endpoint })),
    ...Array.from(new Set(custom.map((p) => p.endpoint)), (endpoint) => ({ endpoint })),
  ];
  const busy = !!g.active || g.queue.length > 0 || g.recording;
  const locked = busy || saving;
  const choose = (item?: Service) => {
    select(item);
    setAskClear(false);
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
    <Sheet
      key={service ? "edit" : "list"}
      title={service ? (service.preset?.name ?? "自定义服务商") : "AI 配置"}
      back={service ? () => !saving && choose() : undefined}
      close={() => !saving && dismiss()}
    >
      <div className="ai-panel">
        <div className="ai-privacy">
          <ShieldCheck size={18} />
          <span>密钥仅保存在当前浏览器，本站不存储。</span>
        </div>
        {service ? (
          <ApiForm
            service={service}
            run={run}
            locked={locked}
            back={() => choose()}
            onBeforeRemove={() => g.cancelReply()}
          />
        ) : (
          <>
            {profiles.some((p) => p.available) && (
              <p className="ai-disclosure">
                点已配置的服务即可切换并清空当前对话窗口。之后的创作会向它发送指令、本页近期对话、未暂停的本岛记忆摘要（颜色偏好、小屋约定与共同改色）、场景和代码，可能计费。
              </p>
            )}
            {special && (
              <div className="ai-line">
                <button
                  disabled={locked || current?.uid === special.uid}
                  aria-pressed={current?.uid === special.uid}
                  onClick={() => run(() => switchProfile(special.uid))}
                >
                  {special.endpoint === companion ? "Codex" : "本站 AI"} · {special.model}
                  {current?.uid === special.uid && <Check size={15} />}
                </button>
                <button
                  aria-label="断开连接"
                  disabled={locked}
                  onClick={() => run(() => removeProfile(special.uid))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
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
                  <Consent recipient="本站 AI" />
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
              <>
                <div className="ai-providers">
                  {services.map(({ preset, endpoint }) => {
                    const items = profiles.filter((p) => p.endpoint === endpoint);
                    const profile =
                      items.find((p) => p.uid === current?.uid) ??
                      items.findLast((p) => p.available) ??
                      items.at(-1);
                    const active = !!profile && current?.uid === profile.uid;
                    const name = preset?.name ?? new URL(endpoint).host;
                    const edit = () => choose({ preset, endpoint, profile });
                    return (
                      <div
                        className="ai-card"
                        key={endpoint}
                        data-ready={!!profile?.available}
                        data-active={active}
                        title={preset ? profile?.model : endpoint}
                      >
                        <button
                          className="ai-select"
                          disabled={locked}
                          aria-label={name}
                          aria-pressed={active}
                          onClick={() => {
                            if (!profile?.available) edit();
                            else if (!active) void run(() => switchProfile(profile.uid));
                          }}
                        >
                          {active && (
                            <span className="ai-tick">
                              <Check size={13} strokeWidth={3} />
                            </span>
                          )}
                          {preset ? <img src={icons[preset.name]} alt="" /> : <Globe size={26} />}
                          <span>{name}</span>
                        </button>
                        <button
                          className="ai-gear"
                          aria-label={"配置 " + name}
                          title={"配置 " + name}
                          disabled={locked}
                          onClick={edit}
                        >
                          <Settings size={16} />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button className="ai-add" disabled={locked} onClick={() => choose({ endpoint: "" })}>
                  <Plus size={17} />
                  自定义服务商
                </button>
              </>
            )}
            {(home || profiles.length > 1) && (
              <div className="ai-footer">
                {home && <StorageSettings g={g} />}
                {profiles.length > 1 && (
                  <button
                    type="button"
                    ref={clearBtn}
                    className="ai-clear"
                    aria-haspopup="dialog"
                    disabled={locked}
                    onClick={() => setAskClear(true)}
                  >
                    清除全部配置
                  </button>
                )}
              </div>
            )}
            {askClear && (
              <ConfirmDelete
                title="清除全部 AI 配置？"
                cancelLabel="保留"
                confirmLabel="确认清除"
                failure="配置没有清除，请重试。"
                onConfirm={async () => {
                  g.cancelReply();
                  await disconnect();
                }}
                onClose={(cleared) => {
                  setAskClear(false);
                  if (!cleared) {
                    requestAnimationFrame(() => clearBtn.current?.focus({ preventScroll: true }));
                  }
                }}
              >
                <p>将关闭 AI 并仅删除此浏览器保存的全部模型配置。</p>
                <p className="delete-scope">
                  <Trash2 size={16} aria-hidden />
                  移除全部已保存的密钥、服务商和模型设置
                </p>
                <p className="keep-scope">
                  <ShieldCheck size={16} aria-hidden />
                  保留全部世界存档、造物、法则和对话
                </p>
              </ConfirmDelete>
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
