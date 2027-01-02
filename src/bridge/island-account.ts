import { cloudEnabled } from "./save-session";

export type Account = { userId: string; email: string };
export type Slot = { id: string; name: string; revision: number; updated: string };
const base = "/api/saas/v1";
const auth = "/api/auth";
const json = (data: object) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(data),
});

export class AccountError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call(path: string, init: RequestInit = {}) {
  if (!cloudEnabled) throw Error("未启用云存档");
  const response = await fetch(path, {
    credentials: "same-origin",
    redirect: "error",
    cache: "no-store",
    ...init,
    signal: init.signal
      ? AbortSignal.any([init.signal, AbortSignal.timeout(15000)])
      : AbortSignal.timeout(15000),
  }).catch(() => {
    throw Error("暂时无法连接云端，请检查网络后重试。");
  });
  if (!response.ok) {
    const messages: Record<number, string> = {
      400: path.endsWith("sign-in/email-otp")
        ? "验证码有误或已过期，请重新输入。"
        : "请检查输入后再试。",
      401: path.endsWith("sign-in/email-otp") ? "验证码有误或已过期，请重新输入。" : "请重新登录。",
      403: path.startsWith(auth + "/") ? "云存档目前仅向受邀邮箱开放。" : "账号已变化，请重新登录。",
      409: "云端进度已变化或存档已满，请刷新后再试。",
      429: "请求过于频繁或已达发送上限，请稍后再试。",
    };
    throw new AccountError(response.status, messages[response.status] || "云端暂时不可用，请稍后重试。");
  }
  return response;
}

export async function identity(signal?: AbortSignal): Promise<Account | null> {
  try {
    const me: Account = await (await call(base + "/me", { signal })).json();
    if (!me.userId || !me.email) throw Error("暂时无法确认登录状态。");
    return me;
  } catch (error) {
    if (error instanceof AccountError && error.status === 401) return null;
    throw error;
  }
}
export function sendCode(email: string, signal: AbortSignal) {
  return call(auth + "/email-otp/send-verification-otp", {
    ...json({ email, type: "sign-in" }),
    signal,
  });
}
export async function signIn(email: string, otp: string, signal: AbortSignal) {
  await call(auth + "/sign-in/email-otp", { ...json({ email, otp, name: "" }), signal });
  const me = await identity(signal);
  if (!me || me.email.toLowerCase() !== email) throw Error("未能确认登录账号，请重试。");
  return me;
}
export async function signOut() {
  await call(auth + "/sign-out", json({}));
  if (typeof BroadcastChannel === "function") {
    const channel = new BroadcastChannel("island-session");
    channel.postMessage("changed");
    channel.close();
  }
}
export async function verifyOwner(owner: string, signal?: AbortSignal) {
  if ((await identity(signal))?.userId !== owner)
    throw new AccountError(401, "登录状态已变化，请重新确认。");
}
export async function listSaves(owner: string, signal: AbortSignal): Promise<Slot[]> {
  const data = await (await call(base + "/saves", { signal })).json();
  await verifyOwner(owner, signal);
  if (data.version !== 1 || !Array.isArray(data.saves)) throw Error("云存档列表不可用。");
  return data.saves;
}
export async function createCopy(owner: string, copy: { id: string; body: Blob }) {
  await verifyOwner(owner);
  const response = await call(base + "/saves/" + copy.id, {
    method: "POST",
    headers: { "x-guji-bind-account": owner, "x-guji-sync": "save-v1", "x-save-revision": "0" },
    body: copy.body,
  });
  const head: Slot = await response.json();
  if (head.id !== copy.id || head.revision !== 1) throw Error("无法核对保存结果，请刷新列表。");
}
export async function deleteSave(owner: string, save: Slot) {
  await call(base + "/saves/" + encodeURIComponent(save.id), {
    method: "DELETE",
    headers: {
      "x-guji-bind-account": owner,
      "x-guji-sync": "delete-v1",
      "x-save-revision": String(save.revision),
    },
  });
}
