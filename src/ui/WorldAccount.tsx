import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Cloud,
  CloudOff,
  CloudUpload,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { Game } from "../engine/game";
import { copyForCloud } from "../bridge/cloud-saves";
import { playSave } from "../bridge/save-session";
import {
  type Account,
  type Slot,
  AccountError,
  identity,
  sendCode,
  signIn,
  signOut,
  verifyOwner,
  createCopy,
  listSaves,
  deleteSave,
} from "../bridge/island-account";
import { SettingsButton } from "./primitives/configuration";
import { ConfirmDelete } from "./primitives/ConfirmDelete";
import { IslandFace } from "./primitives/IslandFace";
import { Sheet } from "./Sheet";

const message = (e: unknown) => (e instanceof Error ? e.message : "操作未完成，请重试。");

// Keep the resend timer when the player closes the dialog to check their email.
// The code itself only lives in the open form.
let delivery: { email: string; sent: number } | undefined;
function Login({ close, done }: { close: () => void; done: (account: Account) => void }) {
  const [email, setEmail] = useState(() =>
    delivery && Date.now() - delivery.sent < 300000 ? delivery.email : "",
  );
  const [verifying, setVerifying] = useState(!!delivery && Date.now() - delivery.sent < 300000);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  const input = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const address = email.trim().toLowerCase();
  const seconds =
    delivery?.email === address ? Math.max(0, Math.ceil((delivery.sent + 60000 - now) / 1000)) : 0;
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  async function submit(verify: boolean) {
    if (controller.current) return;
    const job = new AbortController();
    controller.current = job;
    setBusy(true);
    setError("");
    try {
      if (verify) {
        const account = await signIn(address, code, job.signal);
        if (job.signal.aborted) return;
        delivery = undefined;
        done(account);
      } else {
        if (!seconds) {
          await sendCode(address, job.signal);
          if (job.signal.aborted) return;
          delivery = { email: address, sent: Date.now() };
          setNow(delivery.sent);
        }
        setVerifying(true);
        setCode("");
        requestAnimationFrame(() => input.current?.focus());
      }
    } catch (e) {
      if (!job.signal.aborted) setError(message(e));
    } finally {
      controller.current = null;
      if (!job.signal.aborted) setBusy(false);
    }
  }
  return createPortal(
    <Sheet title={verifying ? "输入验证码" : "登录 / 注册"} close={close}>
      <form
        className="island-login"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(verifying);
        }}
      >
        <div className="login-intro">
          <span>
            <IslandFace awake />
          </span>
          <div>
            {verifying ? (
              <>
                验证码已发送至 <strong>{address}</strong>，5 分钟内有效。
              </>
            ) : (
              <>目前仅限受邀邮箱，首次验证后自动注册。</>
            )}
          </div>
        </div>
        {verifying ? (
          <>
            <label>
              邮箱验证码
              <input
                key="otp"
                ref={input}
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                pattern="[0-9]{6}"
                placeholder="6 位数字"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                readOnly={busy}
              />
            </label>
            <div className="login-resend">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setVerifying(false);
                  setCode("");
                  setError("");
                }}
              >
                更换邮箱
              </button>
              <button type="button" disabled={busy || seconds > 0} onClick={() => void submit(false)}>
                {seconds ? seconds + " 秒后重发" : "重新发送"}
              </button>
            </div>
          </>
        ) : (
          <label>
            邮箱地址
            <input
              key="email"
              type="email"
              autoComplete="email"
              placeholder="请输入邮箱"
              maxLength={254}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              readOnly={busy}
            />
          </label>
        )}
        {error && (
          <div role="alert" className="account-error">
            {error}
          </div>
        )}
        <SettingsButton wide type="submit" disabled={busy || (verifying && code.length !== 6)}>
          {!verifying && <Mail size={17} />}
          {busy ? "请稍候…" : verifying ? "登录 / 注册" : seconds ? "输入已收到的验证码" : "发送验证码"}
        </SettingsButton>
        <div className="login-foot">登录不会自动上传存档。</div>
      </form>
    </Sheet>,
    document.body,
  );
}

function SavedIslands({ g, account, reload }: { g: Game; account: Account; reload: () => void }) {
  const [modal, setModal] = useState<"copy" | "list">();
  const [slots, setSlots] = useState<Slot[]>();
  const [remove, setRemove] = useState<Slot>();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const pending = useRef<ReturnType<typeof copyForCloud> | null>(null);
  const current = useRef(true);
  const owner = account.userId;
  useEffect(() => {
    current.current = true;
    return () => {
      current.current = false;
    };
  }, []);
  useEffect(() => {
    if (modal !== "list") return;
    const controller = new AbortController();
    setSlots(undefined);
    setError("");
    listSaves(owner, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setSlots(data);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof AccountError && e.status === 401) reload();
        else setError(message(e));
      });
    return () => controller.abort();
  }, [modal, owner, refresh, reload]);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      if (e instanceof AccountError && e.status === 401) reload();
      else setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function close() {
    if (busy) return;
    setModal(undefined);
    setName("");
    setError("");
    pending.current = null;
  }
  async function launch(id: string, title?: string) {
    await g.persist();
    if (g.unsaved) throw Error("请先导出本机进度，避免丢失更改。");
    await verifyOwner(owner);
    if (current.current) playSave({ owner, id, name: title });
  }
  async function copy() {
    await g.persist();
    if (g.unsaved) throw Error("本机保存失败，请先导出备份。");
    pending.current ??= copyForCloud(g.book, g.library);
    await createCopy(owner, pending.current);
    await launch(pending.current.id);
  }
  return (
    <div className="world-account signed-in">
      <div className="account-line">
        <Cloud size={18} />
        <strong>{account.email}</strong>
        <button
          type="button"
          className="account-logout"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await signOut();
              reload();
            })
          }
        >
          <LogOut size={14} />
          退出登录
        </button>
      </div>
      <div className="account-buttons">
        <SettingsButton
          disabled={busy}
          onClick={() => {
            setError("");
            setModal("copy");
          }}
        >
          <CloudUpload size={16} />
          同步这座岛
        </SettingsButton>
        <SettingsButton
          variant="pale"
          disabled={busy}
          onClick={() => {
            setError("");
            setModal("list");
          }}
        >
          云存档
        </SettingsButton>
      </div>
      {!modal && error && (
        <div className="account-error" role="alert">
          {error}
        </div>
      )}
      {modal &&
        createPortal(
          <Sheet title={modal === "copy" ? "同步这座岛？" : "云存档"} close={close}>
            {modal === "copy" ? (
              <>
                <p>
                  将「{g.w.name}」复制到 <strong>{account.email}</strong>
                  ，并进入自动同步的云端副本。本机原岛保留。
                </p>
                <p>
                  只上传这座岛的进度、法则、相关造物和近期文字对话。录音、回放、设置和其他岛留在本机。
                </p>
                <div className="account-buttons">
                  <SettingsButton disabled={busy} variant="pale" onClick={close}>
                    取消
                  </SettingsButton>
                  <SettingsButton disabled={busy} onClick={() => void run(copy)}>
                    {busy ? "正在同步…" : "确认同步"}
                  </SettingsButton>
                </div>
              </>
            ) : (
              <>
                <div className="save-list-head">
                  <span>{account.email}</span>
                  <button
                    aria-label="刷新云存档"
                    disabled={busy}
                    onClick={() => setRefresh((x) => x + 1)}
                  >
                    <RefreshCw size={16} />
                  </button>
                </div>
                {!slots && !error && <p role="status">正在读取云存档…</p>}
                {slots?.length === 0 && (
                  <p>还没有云存档。可新建小岛，或返回「我的世界」同步当前小岛。</p>
                )}
                {slots?.map((slot) => (
                  <div className="save-entry" key={slot.id}>
                    <div>
                      <strong>{slot.name}</strong>
                      <small>
                        {new Date(slot.updated).toLocaleString("zh-CN", {
                          month: "numeric",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        · 版本 {slot.revision}
                      </small>
                    </div>
                    <SettingsButton
                      disabled={busy}
                      variant="pale"
                      onClick={() => void run(() => launch(slot.id))}
                    >
                      继续玩
                    </SettingsButton>
                    <button
                      aria-label={"删除云存档 " + slot.name}
                      disabled={busy}
                      onClick={() => setRemove(slot)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
                <form
                  className="cloud-create"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (name.trim()) void run(() => launch(crypto.randomUUID(), name.trim()));
                  }}
                >
                  <label>
                    新建云端小岛
                    <input
                      placeholder="给小岛起个名字"
                      maxLength={30}
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <SettingsButton
                    type="submit"
                    wide
                    disabled={busy || !slots || slots.length >= 10 || !name.trim()}
                  >
                    <Plus size={16} />
                    新建云端小岛
                  </SettingsButton>
                  <small>每个账号最多 10 份存档，每份最多 4 MiB。</small>
                </form>
              </>
            )}
            {error && (
              <div className="account-error" role="alert">
                {error}
              </div>
            )}
          </Sheet>,
          document.body,
        )}
      {remove && (
        <ConfirmDelete
          title={"删除「" + remove.name + "」的云存档？"}
          cancelLabel="取消"
          confirmLabel="删除云存档"
          guardOpeningTap
          failure="删除失败，请取消后刷新列表。"
          onConfirm={() => deleteSave(owner, remove)}
          onClose={(ok) => {
            setRemove(undefined);
            if (ok) setRefresh((x) => x + 1);
          }}
        >
          <p>删除后无法从账号恢复这座岛。本机单机存档不受影响。</p>
        </ConfirmDelete>
      )}
    </div>
  );
}

export function WorldAccount({ g }: { g: Game }) {
  const [account, setAccount] = useState<Account | null>();
  const [login, setLogin] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, retry] = useState(0);
  const reload = useCallback(() => retry((x) => x + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    const channel =
      typeof BroadcastChannel === "function" ? new BroadcastChannel("island-session") : null;
    if (channel) channel.onmessage = reload;
    window.addEventListener("online", reload);
    window.addEventListener("focus", reload);
    if (!login) {
      setUnavailable(false);
      identity(controller.signal)
        .then((me) => {
          if (!controller.signal.aborted) setAccount(me);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setAccount(undefined);
            setUnavailable(true);
          }
        });
    }
    return () => {
      controller.abort();
      channel?.close();
      window.removeEventListener("online", reload);
      window.removeEventListener("focus", reload);
    };
  }, [attempt, login, reload]);
  if (account) return <SavedIslands key={account.userId} g={g} account={account} reload={reload} />;
  return (
    <div className="world-account local">
      <div className="account-line">
        <span className="account-state">
          <CloudOff size={16} />
          {unavailable ? "离线模式" : account === null ? "未登录" : "本机模式"}
        </span>
        <SettingsButton
          onClick={() => (unavailable ? reload() : setLogin(true))}
          aria-haspopup={unavailable ? undefined : "dialog"}
          disabled={!unavailable && account === undefined}
        >
          {unavailable ? "重新连接" : account === undefined ? "连接中…" : "登录 / 注册"}
          <ArrowRight size={15} />
        </SettingsButton>
      </div>
      <p>
        {unavailable
          ? "暂时无法连接云端，进度仍保存在本机。"
          : "进度只保存在这台设备上。\n登录后可同步到云端，换设备接着玩。"}
      </p>
      {login && (
        <Login
          close={() => setLogin(false)}
          done={(me) => {
            setLogin(false);
            setAccount(me);
          }}
        />
      )}
    </div>
  );
}
