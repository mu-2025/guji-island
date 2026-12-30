import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Game } from "../engine/game";
import { clock, dayNo, sky, skies, stamp } from "../engine/types";
import "./photo.css";

type PhotoInfo = { name: string; minute: number; line: string };

function filename(name: string, minute: number) {
  const safe =
    name
      .replace(/[\\/:*?"<>|\s]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "guji-island";
  return safe + "-第" + dayNo(minute) + "天-" + clock(minute).replace(":", "") + ".png";
}

function compose(source: HTMLCanvasElement, info: PhotoInfo, watermark: boolean) {
  const out = document.createElement("canvas");
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(source, 0, 0);
  if (!watermark) return out;
  const scale = Math.max(1, out.width / 1600);
  const pad = Math.round(28 * scale);
  const gradient = ctx.createLinearGradient(0, out.height * 0.7, 0, out.height);
  gradient.addColorStop(0, "rgba(8, 36, 42, 0)");
  gradient.addColorStop(1, "rgba(8, 36, 42, 0.58)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, Math.round(out.height * 0.7), out.width, Math.ceil(out.height * 0.3));
  ctx.textBaseline = "bottom";
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = Math.round(8 * scale);
  ctx.shadowOffsetY = Math.round(2 * scale);
  const brand = "咕叽岛 · Guji Island";
  ctx.font = `600 ${Math.round(18 * scale)}px system-ui, -apple-system, "PingFang SC", sans-serif`;
  const brandWidth = ctx.measureText(brand).width;
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255, 253, 245, 0.82)";
  ctx.fillText(brand, out.width - pad, out.height - pad);
  ctx.textAlign = "left";
  ctx.fillStyle = "#fffdf5";
  ctx.font = `700 ${Math.round(34 * scale)}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
  ctx.fillText(
    info.name,
    pad,
    out.height - pad - Math.round(40 * scale),
    Math.max(80, out.width - pad * 2 - brandWidth - Math.round(18 * scale)),
  );
  ctx.fillStyle = "rgba(255, 253, 245, 0.9)";
  ctx.font = `500 ${Math.round(22 * scale)}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
  ctx.fillText(info.line, pad, out.height - pad);
  return out;
}

export function PhotoDialog({
  g,
  source,
  close,
}: {
  g: Game;
  source: HTMLCanvasElement;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [watermark, setWatermark] = useState(true);
  const [saving, setSaving] = useState(false);
  const [info] = useState<PhotoInfo>(() => {
    const w = g.w;
    return {
      name: w.name,
      minute: w.minute,
      line: stamp(w.minute) + " · " + skies[sky(w).weather],
    };
  });
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    const target = preview.current;
    const out = compose(source, info, watermark);
    if (!target || !out) return;
    target.width = out.width;
    target.height = out.height;
    target.getContext("2d")?.drawImage(out, 0, 0);
  }, [source, info, watermark]);
  const save = () => {
    const target = preview.current;
    if (!target || saving) return;
    setSaving(true);
    target.toBlob((blob) => {
      setSaving(false);
      if (!blob) {
        g.toast("图片生成失败，请重试。");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename(info.name, info.minute);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      g.toast("图片已保存。");
      close();
    }, "image/png");
  };
  return createPortal(
    <dialog
      ref={dialog}
      className="repair photo-dialog"
      aria-labelledby="photo-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) close();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget || saving) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
          close();
      }}
    >
      <div className="repair-heading">
        <h2 id="photo-title">拍照</h2>
      </div>
      <div className="repair-content photo-content">
        <canvas ref={preview} className="photo-preview" aria-label="当前画面预览" />
        <label className="photo-toggle">
          <input
            type="checkbox"
            checked={watermark}
            onChange={(e) => setWatermark(e.currentTarget.checked)}
          />
          <span>添加世界名称、时间与天气水印</span>
        </label>
        <p>图片只在本机生成，不会上传。进入沉浸模式隐藏界面后再拍，画面会更干净。</p>
      </div>
      <div className="repair-actions">
        <button className="action pale" disabled={saving} onClick={close}>
          关闭
        </button>
        <button className="action" disabled={saving} onClick={save}>
          {saving ? "正在保存…" : "保存图片"}
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
