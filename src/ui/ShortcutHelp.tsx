import { Keyboard } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Sheet } from "./Sheet";
import { shortcutRows } from "./shortcuts";

const keyboardQuery = "(hover: hover) and (pointer: fine)";

function useKeyboardInput() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(keyboardQuery);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(keyboardQuery).matches,
    () => true,
  );
}

export function ShortcutsButton() {
  const keyboard = useKeyboardInput();
  const [open, setOpen] = useState(false);
  if (!keyboard) return null;
  return (
    <>
      <button
        type="button"
        className="tool shortcut-open"
        aria-label="键盘快捷键"
        data-tip="键盘快捷键"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Keyboard size={20} />
      </button>
      {open &&
        createPortal(
          <Sheet title="键盘快捷键" close={() => setOpen(false)}>
            <div className="shortcut-list">
              {shortcutRows.map(({ keys, label }) => (
                <div className="shortcut-row" key={label}>
                  <span>{label}</span>
                  <span className="shortcut-keys">
                    {keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
            <p>
              在输入框或弹窗中不会触发单键快捷键；沉浸模式下仍可使用视角、拍照和播放快捷键，按 Esc 退出。
            </p>
          </Sheet>,
          document.body,
        )}
    </>
  );
}
