import { memo, useEffect, useState } from "react";
import { Quality } from "../art/quality";
import { QUALITY_LABELS } from "./qualityLabels";
import { Activity } from "lucide-react";
import type { Game } from "../engine/game";
import { modelWorkerCount } from "../bridge/model-pool";
import { summarizeModels } from "./ModelHealth";
import "./performance.css";

const number = new Intl.NumberFormat("zh-CN");

function snapshot(g: Game, fps?: number) {
  const stage = g.stage;
  if (!stage) return;
  const { calls, triangles } = stage.gl.info.render;
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  const heap =
    memory && Number.isFinite(memory.usedJSHeapSize)
      ? Math.round(memory.usedJSHeapSize / 1048576) + " MiB"
      : "—";
  const { counts, alerts } = summarizeModels(g);
  const slow = alerts.length - counts.failed;
  const selected = g.selected && stage.actors.get(g.selected)?.figure.status?.();
  const level = QUALITY_LABELS[stage.qualityLevel];
  return {
    calls,
    triangles,
    fps,
    quality: g.quality === Quality.Auto ? QUALITY_LABELS[Quality.Auto] + " · " + level : level,
    heap,
    workers: modelWorkerCount(),
    counts,
    slow,
    loadMs: selected ? selected.loadMs : undefined,
  };
}

// Sample Three's existing frame counter without installing a second animation loop.
export const PerformanceMonitor = memo(function PerformanceMonitor({ g }: { g: Game }) {
  const [data, setData] = useState<ReturnType<typeof snapshot>>();
  useEffect(() => {
    let timer: number | undefined;
    function reset() {
      window.clearInterval(timer);
      if (document.hidden) return;
      let previous = performance.now();
      let frame = g.stage?.gl.info.render.frame;
      setData(snapshot(g));
      timer = window.setInterval(() => {
        const now = performance.now();
        const next = g.stage?.gl.info.render.frame;
        const fps =
          next != null && frame != null && next >= frame && now > previous
            ? ((next - frame) * 1000) / (now - previous)
            : undefined;
        setData(snapshot(g, fps));
        previous = now;
        frame = next;
      }, 1000);
    }
    reset();
    document.addEventListener("visibilitychange", reset);
    return () => {
      document.removeEventListener("visibilitychange", reset);
      window.clearInterval(timer);
    };
  }, [g]);
  if (!data) return null;
  const { fps, quality, workers, heap, calls, triangles, counts, slow, loadMs } = data;
  return (
    <aside className="performance-monitor" aria-label="性能监测" aria-live="off">
      <div className="perf-fps" data-low={fps != null && fps < 24}>
        <Activity size={15} />
        <b>{fps?.toFixed(1) ?? "—"}</b> FPS
      </div>
      <div>
        JS 堆 <b>{heap}</b>
      </div>
      <div>
        画质 <b>{quality}</b>
      </div>
      <div>
        造物 Worker <b>{workers}</b>
      </div>
      <div>
        绘制调用 <b>{number.format(calls)}</b>
      </div>
      <div>
        三角形 <b>{number.format(triangles)}</b>
      </div>
      <div className="perf-models">
        <span>
          动画 <b>{counts.animated}</b>
        </span>
        <span>
          静态 <b>{counts.fixed}</b>
        </span>
        <span>
          休眠 <b>{counts.sleeping}</b>
        </span>
        <span>
          加载 <b>{counts.loading}</b>
        </span>
      </div>
      {loadMs != null && (
        <div className="perf-load">
          选中造物加载 <b>{(loadMs / 1000).toFixed(2)} s</b>
        </div>
      )}
      {(counts.failed > 0 || slow > 0) && (
        <div className="perf-alert">
          异常 {counts.failed} · 响应慢 {slow}
        </div>
      )}
    </aside>
  );
});
