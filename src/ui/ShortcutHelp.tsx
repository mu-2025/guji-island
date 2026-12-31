import { section } from "./Atlas";
import { shortcutRows } from "./shortcuts";

export function Shortcuts() {
  return (
    <>
      {section("键盘快捷键")}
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
        输入框、文本域、下拉框、可编辑区域、输入法组合状态或弹窗打开时，不会触发单键快捷键。沉浸模式下仍可使用视角、拍照和播放快捷键，按 Esc 退出。
      </p>
    </>
  );
}
