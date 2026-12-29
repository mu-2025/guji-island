import { useState, useRef, useLayoutEffect } from "react";
import { ShieldCheck, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { configure, disconnect, useConnection } from "../bridge/browserAI";
import { providers, custom } from "../bridge/aiProviders";
import { silence } from "../bridge/reader";
import type { Game } from "../engine/game";

export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    silence();
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      className="island-sheet"
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            close();
        }
      }}
    >
      <div className="sheet-heading">
        <h2>{title}</h2>
        <button type="button" onClick={close} aria-label="关闭" autoFocus>
          <X size={20} />
        </button>
      </div>
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}
export function AISettings({ g, home = false }: { g: Game; home?: boolean }) {
  const [open, set] = useState(false);
  const [error, warn] = useState("");
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const current = useConnection();
  const [provider, select] = useState<typeof custom>();
  const activeProvider = providers.find((item) => item.endpoint === current?.endpoint);
  const choose = (item?: typeof custom) => {
    select(item);
    warn("");
  };
  const close = () => {
    if (saving) return;
    set(false);
    choose();
  };
  const busy = !!g.active || g.queue.length > 0 || g.recording;
  return (
    <>
      <button
        type="button"
        className={(home ? "home-config" : "tool ai-config") + (current ? " connected" : "")}
        title={current ? "AI 已启用 · 查看配置" : "AI 配置"}
        aria-label="AI 配置"
        disabled={g.recording}
        onClick={() => set(true)}
      >
        {home ? <SlidersHorizontal size={18} /> : <Sparkles size={19} />}
        {home && (current ? "AI 已启用" : "AI 配置")}
      </button>
      {open && (
        <Sheet key={provider?.name} title="AI 配置" close={close}>
          <div className="ai-privacy">
            <ShieldCheck size={20} aria-hidden />
            <div>
              <strong>密钥不会随世界导出</strong>
              记住配置后，密钥会加密保存在此浏览器。同一浏览器档案的使用者都能调用，请勿在共享设备上保存。
            </div>
          </div>
          {current || clearing ? (
            <>
              {current && (
                <>
                  <strong className="connection-state">
                    <ShieldCheck size={18} />
                    {activeProvider?.name ?? custom.name} 已启用 ·{" "}
                    {current.remembered ? "已保存在此浏览器" : "仅当前页面"}
                  </strong>
                  <p>
                    模型　{current.model}
                    <br />
                    接口　{current.endpoint}
                  </p>
                  <p>
                    内置指令优先在本地执行。其他英语指令会发给上面的服务。更换接口前请先关闭并清除配置。
                  </p>
                </>
              )}
              <button
                className="sheet-action clear-ai"
                disabled={busy || saving}
                onClick={async () => {
                  setSaving(true);
                  setClearing(true);
                  g.cancelReply();
                  try {
                    await disconnect();
                    setClearing(false);
                    close();
                  } catch (err) {
                    warn(err instanceof Error ? err.message : "清除失败，请重试。");
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {clearing ? (saving ? "正在清除…" : "重试清除配置") : "关闭 AI 并清除配置"}
              </button>
            </>
          ) : !provider ? (
            <>
              <strong>选择 AI 服务商</strong>
              <p>不配置也能玩。接入后可以用英语创造新物种、制定法则。</p>
              <div className="ai-providers">
                {[...providers, custom].map((item) => (
                  <button key={item.name} type="button" onClick={() => choose(item)}>
                    {item.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="ai-selection">
                <strong>{provider.name}</strong>
                <button type="button" disabled={saving} onClick={() => choose()}>
                  更换服务商
                </button>
              </div>
              <form
                method="post"
                autoComplete="off"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy || saving) return;
                  const form = e.currentTarget;
                  const data = new FormData(form);
                  setSaving(true);
                  try {
                    await configure(
                      provider.endpoint || String(data.get("endpoint")),
                      String(data.get("model")),
                      String(data.get("key")),
                      data.has("remember"),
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
                    />
                    <small>填写以 /v1 或 /chat/completions 结尾的 HTTPS 地址，勿包含密钥。</small>
                  </label>
                )}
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
                  />
                </label>
                <label>
                  模型 ID{provider.model && "（可使用默认值）"}
                  <input
                    required
                    name="model"
                    maxLength={160}
                    defaultValue={provider.model}
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="填写服务商的模型名称"
                  />
                </label>
                <p>浏览器会直接向服务商发送密钥鉴权。请使用限额密钥和支持跨域的接口。</p>
                <label className="ai-consent">
                  <input type="checkbox" name="remember" defaultChecked />
                  记住配置，下次打开自动启用 AI
                </label>
                <label className="ai-consent">
                  <input type="checkbox" required />
                  我同意将未匹配的英语指令、所回复的对话、当前岛上的物体、相关造型代码和法则发送给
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
          {busy && <p role="status">请等当前任务结束再修改配置。</p>}
        </Sheet>
      )}
    </>
  );
}
