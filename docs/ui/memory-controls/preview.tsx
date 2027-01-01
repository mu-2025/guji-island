import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen, Check, CircleAlert, CircleHelp, CirclePause, CirclePlay, FileText,
  Inbox, NotebookPen, Pencil, RotateCcw, Sprout, Trash2,
} from "lucide-react";
import { SettingsButton } from "../../../src/ui/primitives/configuration";
import { Coast, Roof, Sunset } from "./Artwork";
import { content, records, samples, type Color, type Memory, type Sample } from "./samples";
import "../../../src/ui/theme.css";
import "../../../src/ui/panel.css";
import "../../../src/ui/repair.css";
import "./preview.css";

const icons = {
  日常记录: BookOpen, 长文本: FileText, 来源未知: CircleHelp,
  空列表: Inbox, 已暂停: CirclePause, 删除失败: CircleAlert,
};

type Action =
  | { type: "correct"; item: Extract<Memory, { id: "M1" }> }
  | { type: "remove"; item: Memory };

function Decision({ action, simulateFailure, onFailure, onCancel, onConfirm }: {
  action: Action;
  simulateFailure: boolean;
  onFailure: () => void;
  onCancel: () => void;
  onConfirm: (replacement?: Memory) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [color, choose] = useState<Color | undefined>(action.type === "correct" ? action.item.color : undefined);
  const [failed, fail] = useState(false);
  const removing = action.type === "remove";

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  function confirm() {
    if (action.type === "correct") {
      if (color && color !== action.item.color) onConfirm({ ...action.item, color });
    } else if (simulateFailure) {
      fail(true);
      onFailure();
    } else onConfirm();
  }

  return (
    <dialog className="repair" ref={dialog} aria-labelledby="question" aria-describedby="original"
      onCancel={(event) => { event.preventDefault(); onCancel(); }}>
      <h2 id="question">{removing ? `删除这条${action.item.kind}？` : "更正屋顶颜色"}</h2>
      <div className="repair-content">
        <p className="original" id="original">{content(action.item)}</p>
        {removing ? (
          failed
            ? <p role="alert">模拟删除失败，原记录已保留。可以重试或取消。</p>
            : <p>只删除这条示例记录，不影响你的小岛。</p>
        ) : (
          <fieldset className="colors-preview">
            <legend>选择喜欢的颜色</legend>
            {(["紫色", "蓝色"] as const).map((shade) => (
              <label key={shade}>
                <input type="radio" name="color" value={shade} checked={color === shade}
                  onChange={() => choose(shade)} />
                <i className={shade === "蓝色" ? "blue" : "purple"}>
                  {color === shade && <Check size={14} aria-hidden="true" />}
                </i>
                {shade}
              </label>
            ))}
          </fieldset>
        )}
      </div>
      <div className="repair-actions">
        <SettingsButton variant="pale" onClick={onCancel}>取消</SettingsButton>
        <SettingsButton variant={removing ? "danger" : "primary"} onClick={confirm}
          disabled={action.type === "correct" && color === action.item.color}>
          {removing ? (failed ? "重试删除" : "确认删除") : "确认更正"}
        </SettingsButton>
      </div>
    </dialog>
  );
}

function MemoryList({ sample }: { sample: Sample }) {
  const [items, setItems] = useState(() => records(sample));
  const [paused, setPaused] = useState(sample === "已暂停");
  const [simulateFailure, setFailure] = useState(sample === "删除失败");
  const [action, setAction] = useState<Action>();
  const [message, report] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  function confirm(replacement?: Memory) {
    if (!action) return;
    if (replacement) {
      setItems(items.map((entry) => entry.id === replacement.id ? replacement : entry));
      report("已更正偏好，" + content(replacement) + "。");
    } else {
      setItems(items.filter((entry) => entry.id !== action.item.id));
      report("已删除这条" + action.item.kind + "。");
    }
    setAction(undefined);
  }

  return (
    <section className="notebook" aria-labelledby="island">
      <div className="tools">
        <h2 id="island" tabIndex={-1} ref={heading}>
          <Sprout aria-hidden="true" />小岛 A <small>{items.length} 条记忆</small>
        </h2>
        <SettingsButton variant="pale" onClick={() => {
          setPaused(!paused);
          report(paused ? "已恢复记忆。" : "");
        }}>
          {paused ? <CirclePlay size={17} /> : <CirclePause size={17} />}
          {paused ? "恢复记忆" : "暂停记忆"}
        </SettingsButton>
      </div>
      {paused && <p className="paused" role="status">记忆已暂停。已有记录会保留，恢复后才能更正。</p>}
      <p className="result" role="status">{message}</p>
      {items.length === 0 && (
        <div className="empty">
          <Inbox size={40} /><h3>还没有记住的事</h3>
          <p>重置样例，看看咕叽记住了什么。</p>
        </div>
      )}
      {items.map((item) => (
        <article key={item.id} className={item.id === "M2" ? "plan" : undefined} aria-labelledby={item.id}>
          {item.id === "M1" ? <Roof blue={item.color === "蓝色"} /> : <Sunset />}
          <div className="entry">
            <span className="kind">{item.kind}</span>
            <h3 id={item.id} className={content(item).length > 30 ? "long" : undefined}>{content(item)}</h3>
            <p className="source">
              <NotebookPen size={14} role="img" aria-label="来源" />{item.source ?? "来源未知"}
            </p>
            <div className="entry-actions">
              {item.id === "M1" && (
                <SettingsButton variant="pale" disabled={paused}
                  onClick={() => setAction({ type: "correct", item })}>
                  <Pencil size={15} /> 更正颜色
                </SettingsButton>
              )}
              <SettingsButton className="remove" variant="danger" aria-label={"删除" + item.kind}
                onClick={() => setAction({ type: "remove", item })}>
                <Trash2 size={15} /> 删除
              </SettingsButton>
            </div>
          </div>
        </article>
      ))}
      {action && (
        <Decision action={action} simulateFailure={simulateFailure} onFailure={() => setFailure(false)}
          onCancel={() => { setAction(undefined); report("已取消，记录没有变化。"); }}
          onConfirm={(replacement) => {
            confirm(replacement);
            if (!replacement) requestAnimationFrame(() => heading.current?.focus());
          }}
        />
      )}
    </section>
  );
}

function Preview() {
  const [sample, setSample] = useState<(typeof samples)[number]>(samples[0]);
  const [version, reset] = useState(0);
  function load(next: typeof sample) {
    setSample(next);
    reset((n) => n + 1);
  }

  return (
    <>
      <div className="sample-brand" role="banner">
        <img src="/icon.png" alt="" />咕叽岛 <span>示例预览</span>
        <SettingsButton variant="pale" onClick={() => load(samples[0])}>
          <RotateCcw size={16} /> 重置样例
        </SettingsButton>
      </div>
      <main>
        <div className="cover">
          <Coast />
          <h1>咕叽记住的事</h1>
          <p>以下都是虚构样例，不会影响你的小岛。</p>
        </div>
        <div className="spread">
          <aside aria-labelledby="samples">
            <h2 id="samples">切换样例</h2>
            <div className="presets">
              {samples.map((entry) => {
                const Icon = icons[entry.name];
                const active = sample === entry;
                return (
                  <SettingsButton key={entry.name} variant="pale" aria-pressed={active}
                    onClick={() => load(entry)}>
                    <Icon size={18} />{entry.name}{active && <Check className="selected" size={16} />}
                  </SettingsButton>
                );
              })}
            </div>
            <p className="hint" aria-live="polite">{sample.hint}</p>
          </aside>
          <MemoryList key={version} sample={sample.name} />
        </div>
      </main>
    </>
  );
}

createRoot(document.getElementById("preview")!).render(<Preview />);
