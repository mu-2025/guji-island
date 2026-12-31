import { Button } from "./primitives/functional";
import { CheckCircle2, LoaderCircle, Wrench, ShieldCheck } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { Game } from "../engine/game";
import type { Evidence, Issue } from "../repair/types";
import { explain } from "../repair/explain";
import { one } from "../engine/types";

function summary(facts: Evidence) {
  const counts = [
    facts.steps && facts.steps.toLocaleString() + " 步",
    facts.scenes && facts.scenes + " 种情境",
    facts.frames && facts.frames + " 帧动画",
  ].filter(Boolean);
  return counts.join(" · ") || "已检查创作内容";
}
function Measures({ g, facts, title }: { g: Game; facts: Evidence; title: string }) {
  return (
    <div className="measures">
      <b>{title}</b> {summary(facts)}
      {facts.tracks.map((t) => (
        <p key={t.id}>
          {one(g.w, t.id)?.name || t.id} 行进 {t.travel.toFixed(1)} 格
          {t.turns > 0 ? "，折返 " + t.turns + " 次" : ""}
          {t.samples > 0
            ? "。抽查 " + t.samples + " 处落脚点，" + (t.gaps ? t.gaps + " 处偏离表面。" : "均有支撑。")
            : ""}
        </p>
      ))}
      {!!facts.steps && (
        <p>{facts.changed ? "开启法则后，世界发生了变化。" : "暂时没测到法则带来的变化。"}</p>
      )}
      {facts.notes.slice(0, 3).map((n, i) => (
        <p key={i}>
          {n.includes("副本中另一条法则") ? "副本中另有法则出错，当前世界未受影响。" : explain(n)}
        </p>
      ))}
    </div>
  );
}
function Finding({ text, highlight = true }: { text: string; highlight?: boolean }) {
  const msg = explain(text);
  return (
    <div>
      <p className={highlight ? "repair-message" : ""}>{msg}</p>
      {msg !== text && (
        <details>
          <summary>技术详情</summary>
          <p>{text}</p>
        </details>
      )}
    </div>
  );
}
function Intent({ issue }: { issue: Issue }) {
  return (
    <div className="repair-intent">
      {issue.kind !== "draft" && <b>{issue.name}</b>}
      <p dir="auto">{issue.request}</p>
    </div>
  );
}
export function Repair({ g }: { g: Game }) {
  const ref = useRef<HTMLDialogElement>(null);
  const r = g.repair,
    issue = r.issue!,
    result = r.receipt;
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.querySelector("h2")?.focus({ preventScroll: true });
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [r.running, result?.headline]);
  const Icon = r.running
    ? LoaderCircle
    : result?.applied
      ? CheckCircle2
      : result?.noChange
        ? ShieldCheck
        : Wrench;
  const retry = result && !result.applied;
  const finished = result && !r.running;
  const stale = !r.running && !result?.applied && r.stale;
  const title = r.running
    ? "正在修复"
    : result?.headline || { draft: "修复这次创作", law: "修复法则", art: "修复造型或动画" }[issue.kind];
  const close = r.close;
  return (
    <dialog
      ref={ref}
      className="repair"
      aria-labelledby="repair-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target !== ref.current) return;
        const b = ref.current.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
          close();
      }}
    >
      <div className="repair-heading">
        <i>
          <Icon size={22} className={r.running ? "spin" : ""} />
        </i>
        <h2 id="repair-title" tabIndex={-1} aria-live="polite">
          {title}
        </h2>
      </div>
      <div
        className={"repair-content" + (!result && !r.running && !stale ? " repair-form" : "")}
        key={r.running ? "active" : result ? "done" : "start"}
      >
        {r.running ? (
          <>
            <strong role="status">{r.status}</strong>
            <p>正在副本里检查。原世界暂时停在这一刻。</p>
            {result?.model && <p>已发出一次返修请求，取消后也可能消耗额度。</p>}
          </>
        ) : (
          <>
            {!result && (
              <div className="repair-original">
                <Intent issue={issue} />
                {issue.error && <Finding text={issue.error} />}
              </div>
            )}
            {result && (
              <>
                <strong>{result.model ? "本次已请求 1 次 AI 返修" : "仅在本机检查，未调用 AI"}</strong>
                {[...new Set(result.applied && result.model ? [] : result.details)].map((d, i) => (
                  <Finding text={d} highlight={!result.applied && !result.noChange} key={i} />
                ))}
                {result.before && !result.applied && (
                  <Measures g={g} facts={result.before} title="原版" />
                )}
                {result.after && <Measures g={g} facts={result.after} title="复验" />}
                {result.applied && result.model && result.details.length > 0 && (
                  <details>
                    <summary>修复前的问题</summary>
                    {result.details.map((d, i) => (
                      <Finding text={d} highlight={false} key={i} />
                    ))}
                    {result.before && <Measures g={g} facts={result.before} title="原版" />}
                  </details>
                )}
                {result.applied && (
                  <p>运行检查已通过，实际效果请回到世界确认。{!g.speed && "世界已暂停，点播放继续。"}</p>
                )}
              </>
            )}
            {!result?.applied &&
              (stale ? (
                <p>世界里的对象已经变化。请取回原话，按现在的场景重新描述。</p>
              ) : (
                <>
                  <label>
                    哪里不对？<span>选填，可用中文</span>
                    <textarea
                      rows={2}
                      maxLength={500}
                      aria-label="补充故障现象"
                      placeholder="什么时候出现？你看到了什么？"
                      defaultValue={r.symptom}
                      onChange={(e) => {
                        r.symptom = e.target.value;
                      }}
                    />
                  </label>
                </>
              ))}
          </>
        )}
      </div>
      {!r.running && !result?.applied && !stale && (
        <p className="repair-cost">
          先在本机检查。需要返修时，把原话、故障和相关场景交给 <b>AI，最多 1 次</b>
          。复验通过才应用，可撤销。
        </p>
      )}
      <div className="repair-actions">
        {r.running ? (
          <Button variant="pale" onClick={close}>
            取消修复
          </Button>
        ) : result?.applied ? (
          <>
            <Button
              variant="pale"
              onClick={() => {
                close();
                g.undo();
              }}
            >
              撤销修复
            </Button>
            <Button
              onClick={() => {
                close();
                g.panel();
              }}
            >
              回到世界
            </Button>
          </>
        ) : (
          <>
            <Button variant="pale" onClick={close}>
              {finished ? "返回" : "暂不修复"}
            </Button>
            {stale ? (
              <Button
                onClick={() => {
                  close();
                  g.dismiss();
                  g.panel();
                  g.replyTo = undefined;
                  g.draftText(issue.request);
                }}
              >
                取回原话
              </Button>
            ) : (
              <Button onClick={r.start}>
                {retry ? "重新修复" : "开始修复"}
              </Button>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
