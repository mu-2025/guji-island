import { useEffect, useRef, useState } from "react";
import { Trash2, ChevronRight, ShieldCheck, SlidersHorizontal, Sparkles } from "lucide-react";
import {
  configure,
  listModels,
  siteAvailable,
  siteEndpoint,
  enableSite,
  disconnect,
  useConnection,
  useProfiles,
  companion,
  switchProfile,
  removeProfile,
  pairCodex,
} from "../bridge/browserAI";
import { providers, custom } from "../bridge/aiProviders";
import { SettingsButton } from "./primitives/configuration";
import { Sheet } from "./Sheet";
import { StorageSettings } from "./StorageSettings";
import type { Game } from "../engine/game";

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
  const [error, warn] = useState("");
  const [saving, setSaving] = useState(false);
  const [subscription, setSubscription] = useState(false);
  const profiles = useProfiles();
  const tab = (value: boolean) => {
    setSubscription(value);
    warn("");
  };
  const current = useConnection();
  const [provider, select] = useState<typeof custom>();

  const [reuse, setReuse] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [fetching, setFetching] = useState(false);
  const [listStatus, setListStatus] = useState("");
  const modelInput = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [picked, setPicked] = useState("");
  useEffect(() => () => pending.current?.abort(), []);
  const clearModels = () => {
    pending.current?.abort();
    setFetching(false);
    setModels([]);
    setListStatus("");
    // Clear IDs picked from this account, preserving independent manual input.
    if (picked && modelInput.current?.value === picked) modelInput.current.value = "";
    setPicked("");
  };
  const saved = profiles.filter((p) => p.remembered && p.endpoint === provider?.endpoint);
  useEffect(() => {
    if (reuse && !saved.some((p) => p.uid === reuse)) {
      setReuse("");
      clearModels();
    }
  }, [profiles, reuse]);
  const choose = (item?: typeof custom) => {
    setReuse("");
    clearModels();
    select(item);
    warn("");
  };
  const fetchModels = async (form: HTMLFormElement) => {
    if (!provider || fetching || saving) return;
    const data = new FormData(form);
    const endpoint = provider.endpoint || String(data.get("endpoint") ?? "");
    const key = String(data.get("key") ?? "");
    if (!endpoint.trim()) return setListStatus("请先填写接口地址。");
    if (provider.endpoint && !reuse && !key.trim()) return setListStatus("请先填写 API Key。");
    const request = new AbortController();
    pending.current = request;
    setFetching(true);
    setListStatus("正在获取模型列表…");
    try {
      const list = await listModels(endpoint, key, reuse, request.signal);
      if (request.signal.aborted) return;
      setModels(list);
      setListStatus("已获取 " + list.length + " 个模型，请在下方选择。");
    } catch (err) {
      if (request.signal.aborted) return;
      setModels([]);
      setListStatus(err instanceof Error ? err.message : "获取模型列表失败，请手动填写模型 ID。");
    } finally {
      if (!request.signal.aborted) setFetching(false);
    }
  };
  const close = () => {
    if (saving) return;
    set(false);
    choose();
  };
  const busy = !!g.active || g.queue.length > 0 || g.recording;
  const locked = busy || saving;
  const run = async (action: () => Promise<void>) => {
    if (locked) return;
    setSaving(true);
    warn("");
    g.cancelReply();
    try {
      await action();
    } catch (err) {
      warn(err instanceof Error ? err.message : "操作失败，请重试。");
    } finally {
      setSaving(false);
    }
  };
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
        {home || panel ? <SlidersHorizontal size={18} /> : <Sparkles size={19} />}
        {panel ? (
          <span className="world-config-copy">
            <b>{current ? "AI 已启用" : "AI 配置"}</b>
            <small>{current ? "管理模型、密钥与连接方式" : "配置模型后可用英语助手与自由创作"}</small>
          </span>
        ) : (
          <>
            {home && (current ? "AI 已启用" : "AI 配置")}
            {learning && "配置 AI"}
          </>
        )}
        {panel && <ChevronRight size={16} />}
      </button>
      {open && (
        <Sheet key={provider?.name} title="AI 配置" close={close}>
          <p>
            造型出错时，代码和诊断会发回原模型。每次创作最多自动修复一次，可能额外计费。
          </p>
          <p>英语助手按需发送待译文字、单轮对话，或物体、时间和天气信息。</p>
          {!provider ? (
            <>
              <div className="ai-selection">
                <strong>{profiles.length ? "我的模型" : siteAvailable ? "本站 AI · 无需密钥" : "添加模型"}</strong>
                {current && (
                  <button disabled={locked} onClick={() => run(() => switchProfile())}>
                    暂停 AI
                  </button>
                )}
              </div>
              {profiles.length > 0 && (
                <div className="model-list">
                  {profiles.map((item) => {
                    const selected = current?.uid === item.uid;
                    const preset = providers.find((p) => p.endpoint === item.endpoint);
                    const name =
                      item.endpoint === siteEndpoint
                        ? "本站 AI"
                        : item.endpoint === companion
                          ? "Codex"
                          : (preset?.name ?? new URL(item.endpoint).host);
                    return (
                      <div className="model-row" key={item.uid} data-active={selected}>
                        <button
                          disabled={locked || selected}
                          aria-pressed={selected}
                          onClick={() => run(() => switchProfile(item.uid))}
                        >
                          <span>
                            <strong>{name}</strong> · {item.model}
                            {!preset && item.endpoint !== companion && item.endpoint !== siteEndpoint && <small>{item.endpoint}</small>}
                            <small>{item.remembered ? "已保存" : "仅本页"}</small>
                          </span>
                          <b>{selected ? "使用中" : "启用"}</b>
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
              )}
              {siteAvailable && !profiles.some((p) => p.endpoint === siteEndpoint) && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(async () => {
                      await enableSite();
                      close();
                    });
                  }}
                >
                  {profiles.length > 0 && <strong>本站 AI · 无需密钥</strong>}
                  <label className="ai-consent">
                    <input type="checkbox" required />
                    我同意将未匹配的指令、引用的对话、场景、造型代码、法则和主动提交的英语助手内容发送给本站的 AI 服务。仅本页有效。
                  </label>
                  <button className="sheet-action" disabled={locked}>启用本站 AI</button>
                </form>
              )}
              <div className="ai-tabs">
                <button aria-pressed={!subscription} onClick={() => tab(false)}>
                  API 密钥
                </button>
                <button aria-pressed={subscription} onClick={() => tab(true)}>
                  订阅授权
                </button>
              </div>
              {subscription ? (
                <form
                  method="post"
                  autoComplete="off"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const code = String(new FormData(e.currentTarget).get("code"));
                    void run(async () => {
                      await pairCodex(code);
                      close();
                    });
                  }}
                >
                  <strong>ChatGPT 订阅 · 本机 Codex</strong>
                  <p>
                    在同一台电脑用 ChatGPT 登录
                    Codex，在咕叽岛项目目录运行以下命令，把「模型ID」换成账号可用的模型。
                  </p>
                  <a
                    href="https://github.com/mu-2025/guji-island/blob/main/docs/providers.md#官网连接本机-codex"
                    target="_blank"
                    rel="noreferrer"
                  >
                    查看安装与配对说明
                  </a>
                  <code>python3 -m service.web_codex 模型ID</code>
                  <p>
                    仅支持官网。保持终端开启，允许浏览器访问本地网络。刷新后需重启连接器并重新配对，按
                    Ctrl+C 可撤销授权。
                  </p>
                  <label>
                    一次性配对码
                    <input
                      type="password"
                      autoComplete="off"
                      required
                      name="code"
                      placeholder="输入终端显示的配对码，请勿填写登录令牌"
                    />
                  </label>
                  <label className="ai-consent">
                    <input type="checkbox" required />
                    我同意通过本机 Codex 向 OpenAI
                    发送未匹配的英语指令、引用的对话、场景、造型代码、法则和主动提交的英语助手内容，使用账号额度。仅本页有效。
                  </label>
                  <button className="sheet-action" disabled={locked}>
                    {saving ? "配对中…" : "配对并启用"}
                  </button>
                </form>
              ) : (
                <>
                  <p>选择服务商添加模型。不配置也能离线玩。</p>
                  <div className="ai-providers">
                    {[...providers, custom].map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        disabled={saving}
                        onClick={() => choose(item)}
                      >
                        <span>
                          {item.name}
                          <small>{item.model}</small>
                        </span>
                        <ChevronRight size={16} />
                      </button>
                    ))}
                  </div>
                </>
              )}
              {profiles.length > 0 && (
                <button
                  className="sheet-skip"
                  disabled={locked}
                  onClick={() => {
                    if (confirm("关闭 AI 并清除全部模型配置？")) void run(disconnect);
                  }}
                >
                  清除全部配置
                </button>
              )}
            </>
          ) : (
            <>
              <div className="ai-selection">
                <strong>{provider.name}</strong>
                <button type="button" disabled={saving} onClick={() => choose()}>
                  更换服务商
                </button>
              </div>
              <div className="ai-privacy">
                <ShieldCheck size={20} aria-hidden />
                <div>
                  密钥加密保存在此浏览器，不随世界导出。同一浏览器档案的使用者都能调用，请勿在共享设备上保存。
                </div>
              </div>
              <form
                method="post"
                autoComplete="off"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy || saving) return;
                  const form = e.currentTarget;
                  const data = new FormData(form);
                  g.cancelReply();
                  setSaving(true);
                  try {
                    await configure(
                      provider.endpoint || String(data.get("endpoint")),
                      String(data.get("model")),
                      String(data.get("key")),
                      data.has("remember"),
                      reuse,
                    );
                    form.reset();
                    close();
                  } catch (err) {
                    warn(err instanceof Error ? err.message : "请检查配置。");
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {provider.endpoint ? (
                  <p>直连 {new URL(provider.endpoint).hostname}</p>
                ) : (
                  <label>
                    接口地址（兼容 OpenAI Chat Completions）
                    <input
                      type="url"
                      required
                      name="endpoint"
                      maxLength={512}
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="https://api.example.com/v1"
                      onChange={(e) => {
                        const key = e.currentTarget.form?.elements.namedItem("key");
                        if (key instanceof HTMLInputElement) key.value = "";
                        clearModels();
                      }}
                    />
                    <small>
                      填写以 /v1、/chat/completions 或 /models 结尾的 HTTPS
                      地址，勿包含密钥。获取模型列表时会按此地址推导 /v1/models 或 /models。
                    </small>
                  </label>
                )}
                {saved.length > 0 && (
                  <label>
                    选择密钥
                    <select
                      className="ai-key-choice"
                      value={reuse}
                      onChange={(e) => {
                        setReuse(e.target.value);
                        clearModels();
                      }}
                    >
                      <option value="">使用新密钥</option>
                      {saved.map((p) => (
                        <option key={p.uid} value={p.uid}>
                          沿用 {p.model} 的密钥
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!reuse && (
                  <label>
                    API Key（密钥{!provider.endpoint && "，可选"}）
                    <input
                      type="password"
                      required={!!provider.endpoint}
                      pattern=".*\S.*"
                      name="key"
                      autoComplete="off"
                      maxLength={4096}
                      placeholder={provider.endpoint ? "粘贴服务商提供的密钥" : "无需鉴权可留空"}
                      onChange={clearModels}
                    />
                  </label>
                )}
                <label>
                  模型 ID{provider.model && "（可使用默认值）"}
                  <input
                    required
                    name="model"
                    ref={modelInput}
                    onChange={(e) => {
                      const id = e.target.value;
                      setPicked(models.includes(id) ? id : "");
                      setListStatus("");
                    }}
                    list="model-options"
                    maxLength={160}
                    defaultValue={provider.model}
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="填写服务商的模型名称"
                  />
                  <datalist id="model-options">
                    {[
                      ...new Set([
                        provider.model,
                        ...models,
                        ...profiles
                          .filter((p) => p.endpoint === provider.endpoint)
                          .map((p) => p.model),
                      ]),
                    ]
                      .filter(Boolean)
                      .map((model) => (
                        <option key={model} value={model} />
                      ))}
                  </datalist>
                </label>
                <div className="ai-model-fetch">
                  <SettingsButton
                    variant="pale"
                    disabled={busy || saving || fetching}
                    onClick={(e) => {
                      const form = e.currentTarget.form;
                      if (form) void fetchModels(form);
                    }}
                  >
                    {fetching ? "获取中…" : models.length ? "重新获取模型列表" : "获取模型列表"}
                  </SettingsButton>
                  <small>点击后会向此接口查询模型列表。如已填写或选用密钥，将一并发送。</small>
                </div>
                {listStatus && (
                  <p className="ai-model-status" role="status">
                    {listStatus}
                  </p>
                )}
                {models.length > 0 && (
                  <label>
                    选择模型（共 {models.length} 个）
                    <select
                      className="ai-key-choice"
                      value={models.includes(picked) ? picked : ""}
                      onChange={(e) => {
                        if (modelInput.current) modelInput.current.value = e.target.value;
                        setPicked(e.target.value);
                        setListStatus("已填入模型 ID，请确认后再启用 AI。");
                      }}
                    >
                      <option value="" disabled>
                        点这里选择模型
                      </option>
                      {models.map((model) => (
                        <option key={model} value={model}>
                          {model}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {saved.length > 0 && (
                  <p>填写新的模型 ID 可新增一行。保存相同模型 ID 会更新原密钥。</p>
                )}
                <p>浏览器会直接向服务商发送密钥鉴权。请使用限额密钥和支持跨域的接口。</p>
                <label className="ai-consent">
                  <input type="checkbox" name="remember" defaultChecked />
                  记住配置，下次打开恢复选中的模型
                </label>
                <label className="ai-consent">
                  <input type="checkbox" required />
                  我同意将未匹配的英语指令、所回复的对话、当前岛上的物体、相关造型代码、法则和主动提交的英语助手内容发送给
                  {provider.endpoint ? provider.name : "所填服务"}。服务商可能留存数据并计费。
                </label>
                <button className="sheet-action" disabled={busy || saving}>
                  {saving ? "正在启用…" : "启用 AI"}
                </button>
              </form>
            </>
          )}
          {error && (
            <p className="sheet-error" role="alert">
              {error}
            </p>
          )}
          {home && !provider && !saving && <StorageSettings g={g} />}
          {busy && <p role="status">请等当前任务结束再修改配置。</p>}
        </Sheet>
      )}
    </>
  );
}
