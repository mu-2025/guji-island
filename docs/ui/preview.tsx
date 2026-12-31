import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Bookmark, RotateCcw, Settings2, Sprout, Trash2 } from "lucide-react";
import { Button, Switch } from "../../src/ui/primitives/functional";
import { SettingsButton, SettingsSwitch } from "../../src/ui/primitives/configuration";
import "../../src/ui/theme.css";
import "../../src/ui/repair.css";
import "../../src/ui/panel.css";
import "./preview.css";

function Preview() {
  const [count, setCount] = useState(0);
  const [weather, setWeather] = useState(true);
  const [monitor, setMonitor] = useState(false);
  const [translation, setTranslation] = useState(true);
  const [message, setMessage] = useState("点击按钮，或用 Tab 聚焦开关后按空格。");
  const dialog = useRef<HTMLDialogElement>(null);

  function reset() {
    setCount(0);
    setWeather(true);
    setMonitor(false);
    setTranslation(true);
    setMessage("已恢复初始状态。");
  }

  return (
    <>
      <div className="preview-header" role="banner">
        <div>
          <small>咕叽岛　/　组件参考　01</small>
          <h1>按钮与开关</h1>
          <p>使用游戏中的真实控件。所有操作仅影响本页，刷新即重置。</p>
        </div>
        <Button variant="pale" onClick={reset}>
          <RotateCcw size={16} /> 重置样例
        </Button>
      </div>

      <div className="samples">
        <section className="shelf" aria-label="功能视图">
          <h2><Sprout /> 功能视图</h2>
          <code>primitives/functional</code>
          <h3>操作按钮 · Button</h3>
          <div className="actions-preview">
            <Button onClick={() => {
              setCount(count + 1);
              setMessage("已添加示例书签。");
            }}>
              <Bookmark size={16} /> 保存此刻
            </Button>
            <Button variant="pale" disabled={!count} onClick={() => {
              setCount(count - 1);
              setMessage("已撤销最近一枚书签。");
            }}>
              撤销
            </Button>
          </div>
          <p>示例书签 {count} 枚。没有书签时禁用撤销。</p>
          <h3>世界规则 · Switch</h3>
          <div className="built-in">
            <div className="split">
              <b>风与天气</b>
              <Switch label="风与天气" checked={weather} onCheckedChange={(next) => {
                setWeather(next);
                setMessage(next ? "已启用风与天气。" : "已暂停风与天气。");
              }} />
            </div>
          </div>
          <div className="built-in">
            <div className="split">
              <b>对象已移除</b>
              <Switch label="对象已移除" checked={false} disabled onCheckedChange={() => {}} />
            </div>
          </div>
        </section>

        <section className="shelf" aria-label="配置视图">
          <h2><Settings2 /> 配置视图</h2>
          <code>primitives/configuration</code>
          <h3>偏好开关 · SettingsSwitch</h3>
          <div className="setting-card">
            <div className="setting-row">
              <div className="setting-main">
                <b>性能监测</b>
                <p id="monitor-hint">开启后显示示例读数。</p>
              </div>
              <SettingsSwitch label="性能监测" aria-describedby="monitor-hint" checked={monitor}
                onCheckedChange={(next) => {
                  setMonitor(next);
                  setMessage(next ? "模拟读数 · 30 FPS" : "已关闭性能监测。");
                }} />
            </div>
            <div className="setting-row">
              <b>显示中文翻译</b>
              <SettingsSwitch label="显示中文翻译" checked={translation} onCheckedChange={(next) => {
                setTranslation(next);
                setMessage(next ? "已显示译文。" : "已隐藏译文。");
              }} />
            </div>
          </div>
          <p><span lang="en">A new day.</span>{translation && "　新的一天。"}</p>
          <h3>管理操作 · SettingsButton</h3>
          <SettingsButton wide variant="pale" disabled={!count} onClick={() => dialog.current?.showModal()}>
            <Trash2 size={16} /> 清空示例书签
          </SettingsButton>
          <p>先保存一个时刻，再试用取消和确认。</p>
        </section>
      </div>

      <output aria-live="polite">{message}</output>
      <footer>仅供开发评审 · 不连接模型或本机存档</footer>
      <dialog className="repair" ref={dialog} aria-labelledby="clear-title"
        onCancel={() => setMessage("已取消清空。")}>
        <h2 id="clear-title">清空 {count} 枚示例书签？</h2>
        <div className="repair-actions">
          <SettingsButton variant="pale" onClick={() => {
            dialog.current?.close();
            setMessage("已取消清空。");
          }}>取消</SettingsButton>
          <SettingsButton variant="danger" onClick={() => {
            dialog.current?.close();
            setCount(0);
            setMessage("已清空示例书签。");
          }}>确认清空</SettingsButton>
        </div>
      </dialog>
    </>
  );
}

createRoot(document.getElementById("preview")!).render(<Preview />);
