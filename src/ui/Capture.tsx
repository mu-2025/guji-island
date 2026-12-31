import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Video } from "lucide-react";
import type { Game } from "../engine/game";
import { PhotoPanel } from "./Photo";
import { ClipPanel } from "./Clip";
import "./capture.css";

export type CaptureTab = "photo" | "clip";

export function CaptureDialog({
  g,
  source,
  initialTab = "photo",
  close,
}: {
  g: Game;
  source: HTMLCanvasElement;
  initialTab?: CaptureTab;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<CaptureTab>(initialTab);
  const [clipMounted, setClipMounted] = useState(initialTab === "clip");
  const [busy, setBusy] = useState(false);
  const selectTab = (next: CaptureTab) => {
    if (next === "clip") setClipMounted(true);
    setTab(next);
  };
  const onBusyChange = useCallback((value: boolean) => setBusy(value), []);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="repair photo-dialog capture-dialog"
      aria-labelledby="capture-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget || busy) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
          close();
      }}
    >
      <div className="repair-heading capture-heading">
        <h2 id="capture-title">拍摄</h2>
        <div className="capture-tabs" role="tablist" aria-label="拍摄类型">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "photo"}
            disabled={busy}
            onClick={() => selectTab("photo")}
          >
            <Camera size={16} />
            拍照
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "clip"}
            disabled={busy}
            onClick={() => selectTab("clip")}
          >
            <Video size={16} />
            短片
          </button>
        </div>
      </div>
      {tab === "photo" && (
        <PhotoPanel g={g} source={source} close={close} onBusyChange={onBusyChange} />
      )}
      {clipMounted && (
        <div className="capture-panel" hidden={tab !== "clip"}>
          <ClipPanel
            g={g}
            source={source}
            close={close}
            active={tab === "clip"}
            onBusyChange={onBusyChange}
          />
        </div>
      )}
    </dialog>,
    document.body,
  );
}
