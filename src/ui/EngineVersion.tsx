import { Check, Cpu, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { lite } from "../edition";

function version(page: Document) {
  const meta = page.querySelector<HTMLMetaElement>('meta[name="guji-engine"]');
  const entry = page.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute("src");
  if (!meta || !entry) return;
  const fallback = entry.match(/-([\w-]{8})\.js$/)?.[1];
  const engine = meta.content || fallback;
  const build = meta.dataset.build || fallback;
  if (!engine || !build) return;
  const css = page.querySelector('link[rel="stylesheet"]')?.getAttribute("href");
  const run = meta.dataset.run;
  return { engine, build, run, signature: [engine, build, run, entry, css].join("/") };
}

export function EngineVersion() {
  const [current] = useState(() => version(document));
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<"checking" | "unknown" | NonNullable<typeof current>>("checking");
  useEffect(() => {
    if (!current) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    let active = true;
    async function check() {
      setResult("checking");
      try {
        // Only the same origin's static landing page. Never send the game
        // profile, settings, account credentials or the world to a version API.
        const response = await fetch("/", {
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          referrerPolicy: "no-referrer",
          signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const latest = version(new DOMParser().parseFromString(await response.text(), "text/html"));
        if (!latest) throw Error();
        if (active) setResult(latest);
      } catch {
        if (active) setResult("unknown");
      } finally {
        clearTimeout(timer);
      }
    }
    void check();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [current, attempt]);
  const state =
    typeof result === "string" ? result : current?.signature === result.signature ? "same" : "changed";
  const label = {
    checking: "正在核对…",
    same: lite ? "本站最新版" : "本机最新版",
    changed: "版本已更新",
    unknown: "暂时无法核对",
  };
  return (
    <div className="engine-version">
      <div className="engine-top">
        <i className="engine-badge">
          <Cpu size={18} aria-hidden />
        </i>
        <div className="engine-copy">
          <details>
            <summary>{lite ? "轻量版" : "本地完整版"} · 版本详情</summary>
            <small>造物引擎 <code>{current?.engine ?? "开发中"}</code></small>
            {current && <small>构建 {current.build}{current.run && " · 第 " + current.run + " 版"}</small>}
          </details>
        </div>
        {current && (
          <span role="status" className={"engine-state " + state}>
            {state === "same" && <Check size={13} aria-hidden />}
            {label[state]}
          </span>
        )}
      </div>
      {current && (
        <button
          type="button"
          className="engine-check"
          aria-label="检查版本"
          onClick={() => retry((n) => n + 1)}
          disabled={state === "checking"}
        >
          <RefreshCw size={13} aria-hidden />
          <span>检查版本</span>
        </button>
      )}
      {state === "changed" && typeof result !== "string" && (
        <small className="engine-note">
          {current?.engine !== result.engine && "可用引擎 " + result.engine + "。"}
          保存进度后刷新页面即可切换。
        </small>
      )}
    </div>
  );
}
