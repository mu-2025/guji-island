import { useSyncExternalStore } from "react";
import limits from "../../service/limits.json";
import { deepSeek } from "./aiProviders";

type Connection = { endpoint: string; model: string; id: number };
// Keep credentials outside Game, IndexedDB, preferences, and exported worlds.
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
export function configure(address: string, model: string, key: string) {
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
  if (key.trim() && !/^[!-~]+$/.test(key.trim())) throw Error("密钥中不能含空格、换行或中文。");
  secret = key.trim();
  connection = { endpoint: url.href, model: model.trim(), id: ++generation };
  changes.forEach((fn) => fn());
}
export function disconnect() {
  secret = "";
  connection = undefined;
  changes.forEach((fn) => fn());
}
export function permitted(id?: number) {
  return !!connection && connection.id === id;
}
if (typeof window !== "undefined") window.addEventListener("pagehide", disconnect);

// Only explicit typed submissions carry a connection id. Never redirect a queued
// command (or its Authorization header) to a newly configured provider.
export async function complete(id: number, text: string, scene: object, signal: AbortSignal) {
  const { default: system } = await import("../../service/director.txt?raw");
  const config = connection;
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
          ...(secret ? { Authorization: "Bearer " + secret } : {}),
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
        (secret && secret.length >= 8 && output.includes(secret))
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
