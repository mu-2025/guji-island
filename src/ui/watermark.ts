import { clock, dayNo } from "../engine/types";

export type PhotoInfo = { name: string; minute: number; line: string };

export function baseName(name: string, minute: number) {
  const safe =
    name
      .replace(/[\\/:*?"<>|\s]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "guji-island";
  return safe + "-第" + dayNo(minute) + "天-" + clock(minute).replace(":", "");
}

export function drawWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  info: PhotoInfo,
  caption: string,
) {
  const scale = Math.max(1, width / 1600);
  const pad = Math.round(28 * scale);
  ctx.save();
  const gradient = ctx.createLinearGradient(0, height * 0.7, 0, height);
  gradient.addColorStop(0, "rgba(8, 36, 42, 0)");
  gradient.addColorStop(1, "rgba(8, 36, 42, 0.58)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, Math.round(height * 0.7), width, Math.ceil(height * 0.3));
  ctx.textBaseline = "bottom";
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = Math.round(8 * scale);
  ctx.shadowOffsetY = Math.round(2 * scale);
  const brand = "咕叽岛 · Guji Island";
  ctx.font = `600 ${Math.round(18 * scale)}px system-ui, -apple-system, "PingFang SC", sans-serif`;
  const brandWidth = ctx.measureText(brand).width;
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255, 253, 245, 0.82)";
  ctx.fillText(brand, width - pad, height - pad);
  ctx.textAlign = "left";
  ctx.fillStyle = "#fffdf5";
  ctx.font = `700 ${Math.round(34 * scale)}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
  ctx.fillText(
    caption.trim() || info.name,
    pad,
    height - pad - Math.round(40 * scale),
    Math.max(80, width - pad * 2 - brandWidth - Math.round(18 * scale)),
  );
  ctx.fillStyle = "rgba(255, 253, 245, 0.9)";
  ctx.font = `500 ${Math.round(22 * scale)}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
  ctx.fillText(info.line, pad, height - pad);
  ctx.restore();
}
