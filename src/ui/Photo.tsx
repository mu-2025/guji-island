import { Button } from "./primitives/functional";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Game } from "../engine/game";
import { sky, skies, stamp } from "../engine/types";
import { baseName, drawWatermark, type PhotoInfo } from "./watermark";
import { canShareFile, shareFile } from "./share";
import { capturePrefs, loadCapturePrefs, saveCapturePrefs } from "./capturePrefs";
import "./photo.css";

function compose(source: HTMLCanvasElement, info: PhotoInfo, watermark: boolean, caption: string) {
  const out = document.createElement("canvas");
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(source, 0, 0);
  if (watermark) drawWatermark(ctx, out.width, out.height, info, caption);
  return out;
}

export function PhotoPanel({
  g,
  source,
  close,
  onBusyChange,
}: {
  g: Game;
  source: HTMLCanvasElement;
  close: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const preview = useRef<HTMLCanvasElement>(null);
  const touched = useRef(false);
  const [shot] = useState(() => g.stage?.snapshot() ?? source);
  const [watermark, setWatermark] = useState(() => capturePrefs().photoWatermark);
  const [busy, setBusy] = useState<"save" | "copy" | "share" | null>(null);
  const [shareable] = useState(() => canShareFile({ name: "photo.png", type: "image/png" }));
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const [info] = useState<PhotoInfo>(() => {
    const w = g.w;
    return {
      name: w.name,
      minute: w.minute,
      line: stamp(w.minute) + " · " + skies[sky(w).weather],
    };
  });
  const [caption, setCaption] = useState(info.name);
  useEffect(() => {
    onBusyChange?.(!!busy);
  }, [busy, onBusyChange]);
  useEffect(() => {
    let alive = true;
    loadCapturePrefs().then((prefs) => {
      if (alive && !touched.current) setWatermark(prefs.photoWatermark);
    });
    return () => {
      alive = false;
    };
  }, []);
  useLayoutEffect(() => {
    const target = preview.current;
    const out = compose(shot, info, watermark, caption);
    if (!target || !out) return;
    target.width = out.width;
    target.height = out.height;
    target.getContext("2d")?.drawImage(out, 0, 0);
  }, [shot, info, watermark, caption]);
  const save = () => {
    const target = preview.current;
    if (!target || busy) return;
    setStatus(undefined);
    setBusy("save");
    target.toBlob((blob) => {
      setBusy(null);
      if (!blob) {
        setStatus({ text: "图片生成失败，请重试。", error: true });
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = baseName(info.name, info.minute) + ".png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      g.toast("图片已保存。");
      close();
    }, "image/png");
  };
  const copy = () => {
    const target = preview.current;
    if (!target || busy) return;
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
      setStatus({ text: "当前浏览器不支持复制图片，请使用保存图片。", error: true });
      return;
    }
    setStatus(undefined);
    setBusy("copy");
    target.toBlob((blob) => {
      if (!blob) {
        setBusy(null);
        setStatus({ text: "图片生成失败，请重试。", error: true });
        return;
      }
      navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).then(
        () => {
          setBusy(null);
          setStatus({ text: "图片已复制到剪贴板。" });
        },
        () => {
          setBusy(null);
          setStatus({ text: "复制失败，请允许剪贴板权限或使用保存图片。", error: true });
        },
      );
    }, "image/png");
  };
  const share = () => {
    const target = preview.current;
    if (!target || busy) return;
    setStatus(undefined);
    setBusy("share");
    target.toBlob((blob) => {
      if (!blob) {
        setBusy(null);
        setStatus({ text: "图片生成失败，请重试。", error: true });
        return;
      }
      const name = baseName(info.name, info.minute);
      shareFile(new File([blob], name + ".png", { type: "image/png" }), name).then((result) => {
        setBusy(null);
        if (result === "shared") setStatus({ text: "图片已分享。" });
        else if (result === "cancelled") setStatus({ text: "已取消分享，可继续保存或复制。" });
        else if (result === "unsupported")
          setStatus({ text: "当前浏览器不支持分享图片，请使用保存图片或复制图片。", error: true });
        else setStatus({ text: "分享失败，请重试或使用保存图片。", error: true });
      });
    }, "image/png");
  };
  return (
    <>
      <div className="repair-content photo-content">
        <canvas ref={preview} className="photo-preview" aria-label="当前画面预览" />
        <label className="photo-toggle">
          <input
            type="checkbox"
            checked={watermark}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              touched.current = true;
              setWatermark(checked);
              void saveCapturePrefs({ photoWatermark: checked });
              setStatus(undefined);
            }}
          />
          <span>添加世界名称、时间与天气水印</span>
        </label>
        {watermark && (
          <label className="photo-caption">
            <span>水印文字</span>
            <input
              type="text"
              value={caption}
              maxLength={30}
              placeholder={info.name}
              aria-label="水印文字"
              onChange={(e) => {
                setCaption(e.currentTarget.value);
                setStatus(undefined);
              }}
            />
          </label>
        )}
        <p>
          图片只在本机生成，不会上传；分享时会打开系统分享面板，由你选择目标应用。进入沉浸模式隐藏界面后再拍，画面会更干净。
        </p>
      </div>
      {status && (
        <p
          className={"photo-status" + (status.error ? " error" : "")}
          role="status"
          aria-live="polite"
        >
          {status.text}
        </p>
      )}
      <div className="repair-actions">
        <Button variant="pale" disabled={!!busy} onClick={close}>
          关闭
        </Button>
        <Button variant="pale" disabled={!!busy} onClick={copy}>
          {busy === "copy" ? "正在复制…" : "复制图片"}
        </Button>
        {shareable && (
          <Button variant="pale" disabled={!!busy} onClick={share}>
            {busy === "share" ? "正在分享…" : "分享图片"}
          </Button>
        )}
        <Button disabled={!!busy} onClick={save}>
          {busy === "save" ? "正在保存…" : "保存图片"}
        </Button>
      </div>
    </>
  );
}
