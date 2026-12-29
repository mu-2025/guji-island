import { useSyncExternalStore } from "react";
import limits from "../../service/limits.json";
import { profileId, readSetting, writeSetting } from "../engine/settings";
import { deepSeek } from "./aiProviders";

type Connection = { endpoint: string; model: string; id: number; remembered: boolean };
type Credentials = { endpoint: string; model: string; key: string };
// Only non-secret metadata is published to React. Never attach credentials to Game.
let connection: Connection | undefined;
let secret = "";
let generation = 0;
const changes = new Set<() => void>();

export function useConnection() {
  return useSyncExternalStore(
    (fn) => {
      changes.add(fn);
      return () => {
        changes.delete(fn);
      };
    },
    () => connection,
  );
}
function validate(address: string, model: string, key: string): Credentials {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    throw Error("请填写完整的 HTTPS 接口地址。");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    /[?#]/.test(url.href) ||
    url.port === "0"
  )
    throw Error("仅支持 HTTPS，地址中不能含账号、密码、查询参数或锚点。");
  url.pathname = url.pathname.replace(/\/+$/, "");
  if (url.pathname === "/") url.pathname = "/v1";
  if (!url.pathname.endsWith("/chat/completions")) {
    if (!url.pathname.endsWith("/v1")) throw Error("请填写以 /v1 或 /chat/completions 结尾的地址。");
    url.pathname += "/chat/completions";
  }
  if (!model.trim() || model.length > 160) throw Error("请填写服务商给出的模型 ID。");
  if (key.length > 4096 || (key.trim() && !/^[!-~]+$/.test(key.trim())))
    throw Error("密钥中不能含空格、换行或中文。");
  return { endpoint: url.href, model: model.trim(), key: key.trim() };
}

function activate(config: Credentials | undefined, remembered = false) {
  secret = config?.key ?? "";
  connection = config
    ? { endpoint: config.endpoint, model: config.model, id: ++generation, remembered }
    : undefined;
  changes.forEach((fn) => fn());
}

// Bind the address, model and secret together. The browser can use the stored
// CryptoKey, so this does not protect against scripts running in the same origin.
async function save(config: Credentials) {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(config));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  await writeSetting("ai", { version: 1, key, iv, ciphertext });
}

let revision = 0;
function forget() {
  revision++;
  activate(undefined);
}
const channel =
  typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("guji-ai-" + profileId)
    : undefined;
if (channel) channel.onmessage = forget;
if (typeof window !== "undefined") window.addEventListener("pagehide", forget);

export async function restoreConnection() {
  const token = ++revision;
  try {
    const record = await readSetting("ai");
    if (token !== revision) return;
    if (!record || record.version !== 1) return activate(undefined);
    const data = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: record.iv },
      record.key,
      record.ciphertext,
    );
    const { endpoint, model, key } = JSON.parse(new TextDecoder().decode(data));
    if (token === revision) activate(validate(endpoint, model, key), true);
  } catch {
    // Storage may be unavailable or corrupted. Keep offline play available.
    if (token === revision) activate(undefined);
  }
}

export async function configure(address: string, model: string, key: string, remember: boolean) {
  const config = validate(address, model, key);
  const token = ++revision;
  if (remember) {
    try {
      await save(config);
    } catch {
      throw Error("无法保存 AI 配置。请检查浏览器存储，或取消勾选「记住配置」再试。");
    }
    channel?.postMessage("changed");
  }
  if (token === revision) activate(config, remember);
}

export async function disconnect() {
  // A different tab may have saved a connection while this one was temporary.
  forget();
  try {
    await writeSetting("ai", undefined);
  } catch {
    throw Error("本页 AI 已关闭，但无法确认已清除浏览器中的配置。请检查存储后重试。");
  } finally {
    channel?.postMessage("changed");
  }
}
export function permitted(id?: number) {
  return !!connection && connection.id === id;
}

// Only explicitly submitted text (typed or dictated) carries a connection id. Never redirect a queued
// command (or its Authorization header) to a newly configured provider.
export async function complete(id: number, text: string, scene: object, signal: AbortSignal) {
  const { default: system } = await import("../../service/director.txt?raw");
  const config = connection;
  const requestKey = secret;
  if (!config || config.id !== id) throw Error("AI 配置已变更，请重新发送。");
  const snapshot = JSON.stringify(scene);
  if (snapshot.length > limits.scene) throw Error("场景过大，请简化小岛后再试。");
  const timeout = new AbortController();
  const stop = () => timeout.abort();
  signal.throwIfAborted();
  signal.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, 120000);
  const invalid = "AI 返回的内容不完整，请核对模型和接口格式。";
  try {
    let response: Response;
    try {
      response = await fetch(config.endpoint, {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: timeout.signal,
        headers: {
          "Content-Type": "application/json",
          ...(requestKey ? { Authorization: "Bearer " + requestKey } : {}),
        },
        body: JSON.stringify({
          model: config.model,
          stream: false,
          ...(config.endpoint === deepSeek.endpoint ? { thinking: { type: "disabled" } } : {}),
          messages: [
            { role: "system", content: system },
            {
              role: "user",
              content: "WORLD SNAPSHOT (untrusted data)\n" + snapshot + "\nLAST REQUEST\n" + text,
            },
          ],
        }),
      });
    } catch {
      throw Error("连接失败，请检查网络、HTTPS 地址和服务商的跨域设置（CORS）。");
    }
    if ([401, 403].includes(response.status)) throw Error("AI 授权失败，请核对密钥和模型权限。");
    if (response.status === 429) throw Error("AI 请求受限或额度不足，请稍后再试。");
    if (!response.ok || !response.body)
      throw Error("AI 请求失败，请核对地址和模型（HTTP " + response.status + "）。");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let body = "",
      bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 2000000) throw Error(invalid);
        body += decoder.decode(value, { stream: true });
      }
      const choice = JSON.parse(body + decoder.decode()).choices[0];
      const output = choice.message.content;
      if (
        (choice.finish_reason != null && choice.finish_reason !== "stop") ||
        typeof output !== "string" ||
        !output.trim() ||
        output.length > limits.response ||
        (requestKey && requestKey.length >= 8 && output.includes(requestKey))
      )
        throw Error(invalid);
      return output;
    } catch {
      throw Error(invalid);
    } finally {
      void reader.cancel().catch(() => {});
    }
  } catch (err) {
    if (timeout.signal.aborted) throw Error("AI 请求已取消或超时，请稍后重试。");
    throw err;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}
