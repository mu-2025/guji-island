import { useEffect, useState } from "react";
import type { ModelStatus } from "../art/forms";
import type { Game } from "../engine/game";

const labels = {
  animated: "动画",
  fixed: "静态",
  sleeping: "休眠",
  loading: "加载中",
  failed: "异常",
};

function slow(s: ModelStatus) {
  return (s.state === "loading" && s.waitingMs > 8000) || (s.state === "animated" && s.waitingMs > 1000);
}

export function summarizeModels(g: Game) {
  const counts = { animated: 0, fixed: 0, sleeping: 0, loading: 0, failed: 0 };
  const alerts = [];
  for (const { id, name } of g.w.entities) {
    const s = g.stage?.actors.get(id)?.figure.status?.();
    if (!s) continue;
    counts[s.state]++;
    if (s.state === "failed" || slow(s)) alerts.push({ id, name, failed: s.state === "failed" });
  }
  return { counts, alerts };
}

// Only poll while the player is inspecting the atlas. No per-frame React updates,
// persistence or network reporting. Idle time alone never indicates a failure.
export function ModelHealth({ g, id }: { g: Game; id?: string }) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => refresh((i) => i + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (id) {
    const s = g.stage?.actors.get(id)?.figure.status?.();
    if (!s) return null;
    const age = s.lastReply == null ? undefined : Math.floor((performance.now() - s.lastReply) / 1000);
    return (
      <div className="model-health">
        造物状态 · {labels[s.state]}
        {s.loadMs != null && <span> · 加载 {(s.loadMs / 1000).toFixed(2)} 秒</span>}
        {s.state === "animated" && age != null && (
          <span> · {!g.speed ? "游戏已暂停" : age ? `上次响应 ${age} 秒前` : "刚刚响应"}</span>
        )}
        {slow(s) && <div>响应较慢，已等待 {Math.floor(s.waitingMs / 1000)} 秒</div>}
        {s.error && <div>{s.error}</div>}
      </div>
    );
  }
  const { counts, alerts } = summarizeModels(g);
  const summary = (Object.keys(counts) as ModelStatus["state"][])
    .filter((k) => counts[k])
    .map((k) => labels[k] + " " + counts[k])
    .join(" · ");
  if (!summary) return null;
  return (
    <details className="model-health">
      <summary>造物运行状态{alerts.length > 0 && <strong> · {alerts.length} 件需关注</strong>}</summary>
      {summary}
      {alerts.map(({ id, name, failed }) => (
        <button key={id} className="link" onClick={() => g.select(id)}>
          {name} · {failed ? "查看异常" : "响应较慢"}
        </button>
      ))}
    </details>
  );
}
