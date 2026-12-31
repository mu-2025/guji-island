import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import type { Game } from "../../engine/game";

let practiced = false;
let enabledHere = false;

async function permission() {
  try {
    return (await navigator.permissions.query({ name: "microphone" })).state;
  } catch {
    return enabledHere ? "granted" : "prompt";
  }
}

export type VoiceInput = ReturnType<typeof useVoiceInput>;

export function useVoiceInput(g: Game, field: RefObject<HTMLTextAreaElement | null>) {
  const hold = useRef<((e: PointerEvent, field: HTMLTextAreaElement) => void) | null>(null);
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(false);

  const dismiss = () => {
    request.current?.abort();
    request.current = null;
    setPending(false);
    setNotice("");
  };
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2400);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    dismiss();
    return () => request.current?.abort();
  }, [g.book.id, g.atHome, !!g.draft]);

  const prepare = async (held?: () => boolean) => {
    if (request.current) return false;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const hide = () => {
      if (document.hidden) dismiss();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        dismiss();
      }
    };
    document.addEventListener("visibilitychange", hide, { signal });
    window.addEventListener("pagehide", dismiss, { signal });
    window.addEventListener("keydown", escape, { signal, capture: true });
    try {
      const state = await permission();
      if (signal.aborted || document.hidden || (held && !held())) return false;
      if (state === "denied") {
        g.toast("麦克风已被禁用，请在网站设置中允许使用。");
        return false;
      }
      if (state === "granted" && held) return true;
      if (state !== "granted") {
        setPending(true);
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        for (const track of stream.getTracks()) track.stop();
        if (signal.aborted) return false;
        enabledHere = true;
      }
      setNotice("已就绪，按住说话");
    } catch {
      if (!signal.aborted) g.toast("无法启用麦克风，请检查网站权限和设备。");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
      controller.abort();
    }
    return false;
  };

  const onPointerDown = (e: PointerEvent) => {
    const node = field.current;
    if (!node || node.value || document.activeElement === node || !hold.current) return;
    hold.current(e, node);
  };
  return {
    hold,
    prepare,
    pending,
    dismiss,
    resetPermission: () => {
      enabledHere = false;
    },
    hint: () => setNotice("按住说话"),
    listening: () => {
      practiced = true;
      setNotice("");
      setEditing(false);
    },
    placeholder: pending ? "请允许使用麦克风" : notice,
    intro: !editing && !practiced,
    onPointerDown,
    onFocus: () => {
      dismiss();
      setEditing(true);
    },
    onBlur: () => setEditing(false),
  };
}
