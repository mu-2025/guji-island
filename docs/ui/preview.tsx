import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Bookmark, BookOpen, ChevronRight, Footprints, History, RotateCcw, Sprout, Trash2 } from "lucide-react";
import { Button, Switch } from "../../src/ui/primitives/functional";
import { SettingsButton, SettingsSwitch } from "../../src/ui/primitives/configuration";
import { Btn } from "../../src/ui/primitives/Btn";
import { ConfirmDelete } from "../../src/ui/primitives/ConfirmDelete";
import "../../src/ui/theme.css";
import "../../src/ui/repair.css";
import "../../src/ui/panel.css";
import "./preview.css";

const tools = [
  ["万物", "objects", Sprout],
  ["法则", "laws", BookOpen],
  ["足迹", "events", Footprints],
  ["时光", "timeline", History],
] as const;

function Usage({ source, code }: { source: string; code: string }) {
  return (
    <details>
      <summary><ChevronRight size={15} /> 查看用法</summary>
      <p>{source}</p>
      <code>{code}</code>
    </details>
  );
}

function Preview() {
  const [count, setCount] = useState(0);
  const [weather, setWeather] = useState(true);
  const [monitor, setMonitor] = useState(false);
  const [translation, setTranslation] = useState(true);
  const [tool, setTool] = useState("万物");
  const [failed, setFailed] = useState(false);
  const [long, setLong] = useState(false);
  const [clears, setClears] = useState(0);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState("用 Tab 移动焦点，空格或回车操作。");
  const [focus, setFocus] = useState("未选择");
  const save = useRef<HTMLButtonElement>(null);
  const clear = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const track = () => {
      const el = document.activeElement;
      setFocus(el?.getAttribute("aria-label") || el?.textContent?.trim().slice(0, 20) || "未选择");
    };
    document.addEventListener("focusin", track);
    return () => document.removeEventListener("focusin", track);
  }, []);

  function reset() {
    setCount(0);
    setWeather(true);
    setMonitor(false);
    setTranslation(true);
    setTool("万物");
    setFailed(false);
    setLong(false);
    setClears(0);
    document.querySelectorAll("#preview details").forEach((item) => item.removeAttribute("open"));
    setMessage("已恢复初始状态。");
  }

  return (
    <>
      <div className="preview-header" role="banner">
        <div>
          <small><Sprout size={18} /> 咕叽岛　/　开发预览</small>
          <h1>交互组件库</h1>
        </div>
        <Button variant="pale" onClick={reset}><RotateCcw size={16} /> 重置样例</Button>
      </div>
      <p className="intro">直接试用游戏中的控件。所有操作仅影响本页，刷新即重置。</p>
      <div className="samples">
        <section aria-label="设置开关">
          <h2><span>01</span>设置开关</h2>
          <p>偏好与规则分别控制，禁用项不可操作。</p>
          <div className="setting-card">
            <div className="setting-row">
              <div className="setting-main">
                <b>性能监测</b>
                <p id="monitor-hint">{monitor ? "示例读数 · 30 FPS" : "开启后显示示例读数。"}</p>
              </div>
              <SettingsSwitch label="性能监测" aria-describedby="monitor-hint" checked={monitor}
                onCheckedChange={setMonitor} />
            </div>
            <div className="setting-row">
              <div className="setting-main">
                <b>显示中文翻译</b>
                <p><span lang="en">A new day.</span>{translation && "　新的一天。"}</p>
              </div>
              <SettingsSwitch label="显示中文翻译" checked={translation} onCheckedChange={setTranslation} />
            </div>
            <div className="setting-row setting-toggle">
              <b>风与天气</b>
              <Switch label="风与天气" checked={weather} onCheckedChange={setWeather} />
            </div>
            <div className="setting-row setting-toggle">
              <b>对象已移除 · 禁用</b>
              <Switch label="对象已移除" checked={false} disabled onCheckedChange={() => {}} />
            </div>
          </div>
          <Usage source="Worlds 的性能监测用 SettingsSwitch，Book 的世界规则用 Switch。整行含其他操作时仅开关可切换。"
            code={'import { SettingsSwitch } from "./primitives/configuration";\n<SettingsSwitch label="性能监测" checked={on} onCheckedChange={setOn} />'} />
        </section>

        <section aria-label="游戏工具栏">
          <h2><span>02</span>游戏工具栏</h2>
          <p>{tool ? "已选中「" + tool + "」，再次点击收起。" : "选择一个工具试试。"}</p>
          <div className="sample-island">
            <nav className="rail shell" aria-label="世界工具">
              {tools.map(([label, cls, icon]) => (
                <Btn key={label} icon={icon} label={label} cls={cls} pressed={tool === label}
                  fire={() => setTool(tool === label ? "" : label)}>{label}</Btn>
              ))}
            </nav>
          </div>
          <Usage source="controls 中的世界工具使用 Btn。切换项提供 pressed，命令不可用时传入 off。预览只切换选中状态。"
            code={'import { Btn } from "./primitives/Btn";\n<Btn icon={BookOpen} label="法则" pressed={active} fire={toggle}>法则</Btn>'} />
        </section>

        <section className="cleanup" aria-label="删除确认">
          <div>
            <h2><span>03</span>删除确认</h2>
            <p>先保存此刻，再试取消、清空或失败重试。</p>
            <div className="examples">
              <Button ref={save} onClick={() => { setCount(count + 1); setMessage("已添加示例书签。"); }}>
                <Bookmark size={16} /> 保存此刻
              </Button>
              <Button variant={count ? "pale" : "primary"} disabled={!count} onClick={() => setCount(count - 1)}>撤销</Button>
              <SettingsButton ref={clear} aria-haspopup="dialog" variant={count ? "pale" : "primary"} disabled={!count}
                onClick={() => setAsking(true)}>
                <Trash2 size={16} /> 清空示例书签
              </SettingsButton>
            </div>
          </div>
          <div>
            <div className="examples">
              <Button variant="pale" aria-pressed={long} onClick={() => setLong(!long)}>长文案</Button>
              <Button variant="pale" aria-pressed={failed} onClick={() => setFailed(!failed)}>首次失败</Button>
            </div>
            <p aria-live="polite">示例书签 {count} 枚　<span>成功清空 {clears} 次</span></p>
          </div>
          <Usage source="VoicePrivacy 清除全部录音前打开 ConfirmDelete。调用方负责异步提交、范围和关闭后焦点。单项可撤销操作无需套用此对话框。"
            code={'import { ConfirmDelete } from "./primitives/ConfirmDelete";\n<ConfirmDelete title="清空书签？" cancelLabel="取消" confirmLabel="确认清空" failure="请重试" onConfirm={remove} onClose={finish}>仅清空示例。</ConfirmDelete>'} />
        </section>
      </div>
      <footer><output aria-live="polite">{message}</output><span>焦点 · {focus}</span></footer>
      {asking && (
        <ConfirmDelete
          title={"清空 " + count + " 枚示例书签？"}
          cancelLabel="取消"
          confirmLabel="确认清空"
          failure="模拟清空失败。书签仍在，可以重试或取消。"
          onConfirm={async () => {
            await new Promise((resolve) => setTimeout(resolve, 450));
            if (failed) {
              setFailed(false);
              throw Error("Sample failure");
            }
          }}
          onClose={(done) => {
            setAsking(false);
            if (done) {
              setCount(0);
              setClears(clears + 1);
            }
            setMessage(done ? "已清空示例书签。" : "已取消清空。");
            requestAnimationFrame(() => (done ? save : clear).current?.focus());
          }}
        >
          <p>只清空本页的书签，不影响游戏存档。</p>
          {long && Array.from({ length: 12 }, (_, i) => (
            <p key={i}>第 {i + 1} 段 · 这是用于测试长说明的示例。请滚动到底部，检查选择按钮始终可见。</p>
          ))}
        </ConfirmDelete>
      )}
    </>
  );
}

createRoot(document.getElementById("preview")!).render(<Preview />);
