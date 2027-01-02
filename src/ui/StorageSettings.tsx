import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, HardDrive, RefreshCw, Trash2 } from "lucide-react";
import { siteSpace, type Usage } from "../engine/maintenance";
import type { Game } from "../engine/game";
import { Sheet } from "./Sheet";
import "./storage.css";

function bytes(n: number) {
  const i = n ? Math.min(3, Math.floor(Math.log(n) / Math.log(1024))) : 0;
  return (
    (n / 1024 ** i).toLocaleString("zh-CN", { maximumFractionDigits: 2 }) +
    " " +
    ["B", "KiB", "MiB", "GiB"][i]
  );
}

const rows = [
  ["worlds", "世界与分支"],
  ["snapshots", "快照与书签"],
  ["creations", "造物与法则库"],
  ["replays", "回放画面"],
  ["voices", "原声与补录"],
  ["notes", "咕叽记住的事"],
] as const;

function StoragePanel({ g, close }: { g: Game; close: () => void }) {
  const [usage, setUsage] = useState<Usage>();
  const [site, setSite] = useState<Awaited<ReturnType<typeof siteSpace>>>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function refresh(clean = false) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (clean) {
        const result = await g.storageUsage("clean");
        setMessage(result.count ? "已清理约 " + bytes(result.unused) : "复查后没有可清理的数据。");
      }
      const [data, estimate] = await Promise.all([g.storageUsage("inspect"), siteSpace()]);
      setUsage(data);
      setSite(estimate);
    } catch (err) {
      setError(
        err instanceof Error && !(err instanceof DOMException)
          ? err.message
          : "无法检查存储，请稍后重试。",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  const total = rows.reduce((sum, [key]) => sum + (usage?.[key] ?? 0), 0);
  return (
    <Sheet title="存储管理" close={close}>
      <div className="storage-panel" aria-busy={busy}>
        <div className="storage-summary">
          <div>
            <span>此浏览器（当前档案）· 游戏数据估算</span>
            <strong>{usage ? bytes(total) : "—"}</strong>
          </div>
          <button aria-label="刷新用量" disabled={busy} onClick={() => void refresh()}>
            <RefreshCw size={17} />
          </button>
        </div>
        {usage && (
          <>
            <div className="storage-bar" aria-hidden>
              {rows.map(([key]) => (
                <i key={key} style={{ flexGrow: usage[key] ?? 0 }} />
              ))}
            </div>
            <dl className="storage-list">
              {rows.map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{bytes(usage[key] ?? 0)}</dd>
                </div>
              ))}
            </dl>
            <details>
              <summary>网站占用与估算方式</summary>
              {site
                ? "整个网站已用约 " + bytes(site.usage) + "，浏览器配额约 " + bytes(site.quota) + "。"
                : "此浏览器未提供网站配额。"}
              档案按未压缩内容估算，不含应用设置和密钥，可能与实际占用不同。
            </details>
            {site?.high && (
              <p className="sheet-error" role="alert">
                网站已使用至少 80% 的存储配额，请及时导出重要世界。
              </p>
            )}
            <section className="storage-clean">
              <strong>可清理约 {bytes(usage.unused)}</strong>
              {usage.count > 0 && <p>
                游戏会定期清理无引用的回放、录音、补录和已删岛屿的记忆。手动清理前会再次核对所有世界和快照，保留书签、造物、法则和设置。
              </p>}
              <button
                className="sheet-action"
                disabled={busy || !usage.count}
                onClick={() => void refresh(true)}
              >
                <Trash2 size={17} />
                {usage.count ? "清理无用数据" : "暂无可清理数据"}
              </button>
            </section>
          </>
        )}
        {error && (
          <p className="sheet-error" role="alert">
            {error}
          </p>
        )}
        <div role="status">{busy ? "正在核对存档…" : message}</div>
      </div>
    </Sheet>
  );
}

export function StorageSettings({ g }: { g: Game }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="storage-open"
        aria-label="存储管理"
        onClick={() => setOpen(true)}
      >
        <HardDrive size={18} />
        <span className="setting-main">
          <b>存储管理</b>
          <small>查看存档、回放与录音占用，清理无用数据</small>
        </span>
        <ChevronRight size={16} />
      </button>
      {open && createPortal(<StoragePanel g={g} close={() => setOpen(false)} />, document.body)}
    </>
  );
}
