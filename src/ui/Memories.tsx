import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Bookmark, CirclePause, NotebookPen } from "lucide-react";
import { useConnection } from "../bridge/browserAI";
import { colorName, colors, cottage } from "../engine/colors";
import type { Game } from "../engine/game";
import { sourceOf } from "../engine/memories";
import { noteId, type Note } from "../engine/notebook";
import { eventLabel, houseLabel, stillHere, paintingText } from "../engine/shared";
import { visible } from "../engine/types";
import { Sheet } from "./Sheet";
import { SettingsButton } from "./primitives/configuration";
import { Button } from "./primitives/functional";
import "./memories.css";

function Summary({ g, note }: { g: Game; note: Note }) {
  const house = note.kind === "color" ? undefined : stillHere(g.w, note);
  return (
    <div className="note-summary">
      {note.kind === "color" ? (
        <i aria-hidden style={{ background: colors[note.word] }} />
      ) : (
        <Bookmark size={20} aria-hidden />
      )}
      <div>
        <strong>
          {note.kind === "color"
            ? "我喜欢" + colorName(note.word)
            : note.kind === "visit"
              ? (note.done ? "已完成 · " : "下次一起看看 ") +
                (house ? houseLabel(g.w, house) : "小屋")
              : eventLabel(note)}
        </strong>
        <small>{sourceOf(note)}</small>
        {note.kind === "visit" && !house && <small>小屋要重新选</small>}
        {note.kind === "paint" && <small>{paintingText(g.w, note)}</small>}
      </div>
    </div>
  );
}

export function Memories({ g }: { g: Game }) {
  const notes = g.notes,
    { panel, page, busy, failure, message, preference } = notes;
  const connection = useConnection();
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const body = root.current?.parentElement;
    if (body) body.scrollTop = 0;
  }, [panel, message]);
  if (!panel) return null;
  const back = () => notes.open();
  const note = panel.kind === "save" ? panel.note : undefined;
  const forget = panel.kind === "forget";
  const houses = g.w.entities.filter((e) => cottage(e) && visible(e));
  const visits = page?.items.filter((n) => n.kind === "visit").length ?? 0;
  const saveLabel = note?.kind === "color" && preference ? "确认更正" : "记住这一条";
  const useBlocked = notes.occupied || !!g.draft.trim();
  return createPortal(
    <Sheet title="咕叽记住的事" close={notes.close}>
      <div className="island-notes" ref={root} aria-busy={busy}>
        <div className="note-place">
          <NotebookPen size={17} aria-hidden />
          {g.w.name} · 仅限本机
        </div>
        {failure ? (
          <>
            <p role="alert">{failure}</p>
            <SettingsButton onClick={() => void notes.load()}>重新读取</SettingsButton>
          </>
        ) : !page ? (
          <p role="status">正在打开本岛记忆…</p>
        ) : (
          <fieldset disabled={busy}>
            {forget ? (
              <section>
                <h3>
                  {panel.note ? "忘掉这条记忆？" : "忘掉本岛全部 " + page.items.length + " 条记忆？"}
                </h3>
                {panel.note && <Summary g={g} note={panel.note} />}
                <p>忘掉后无法撤销。普通对话、以前的备份和岛上发生过的变化都会保留。</p>
                <div className="note-actions">
                  <SettingsButton variant="pale" onClick={back}>
                    取消
                  </SettingsButton>
                  <SettingsButton variant="danger" onClick={() => void notes.forget(panel.note)}>
                    确认忘掉
                  </SettingsButton>
                </div>
              </section>
            ) : note ? (
              <section>
                <h3>{saveLabel === "确认更正" ? "更新记住的颜色？" : "要记住这件事吗？"}</h3>
                <Summary g={g} note={note} />
                {note.kind === "color" && preference && (
                  <p>会替换原来记住的{colorName(preference.word)}。不会改变小岛。</p>
                )}
                <p>只保存在这个浏览器的这座岛，同用这里的人也能看到。不发给 AI。普通对话照常保留。</p>
                <div className="note-actions">
                  <SettingsButton variant="pale" onClick={back}>
                    算了
                  </SettingsButton>
                  <SettingsButton onClick={() => void notes.confirm(note)}>{saveLabel}</SettingsButton>
                </div>
              </section>
            ) : panel.kind === "checking" ? (
              <p role="status">正在核对这座岛的回放…</p>
            ) : panel.kind === "houses" ? (
              <>
                <h3>下次一起看看哪座小屋？</h3>
                <p>咕叽会等你来问，不会自己出发。每座岛最多保留 3 个约定。</p>
                {!houses.length && <p>先在岛上放一座可见的小屋。</p>}
                {message && <p role="status">{message}</p>}
                {houses.map((e) => {
                  const label = houseLabel(g.w, e);
                  return (
                    <SettingsButton
                      variant="pale"
                      key={e.id}
                      aria-label={"选择 " + label}
                      onClick={() => notes.visit(e, panel.visit)}
                    >
                      {label}
                      {label === e.name && ` · 坐标 ${+e.x.toFixed(1)}, ${+e.z.toFixed(1)}`}
                    </SettingsButton>
                  );
                })}
                <SettingsButton variant="pale" onClick={back}>
                  返回
                </SettingsButton>
              </>
            ) : panel.kind === "colors" ? (
              <>
                <h3>想让咕叽记住哪种颜色？</h3>
                <div className="note-swatches">
                  {Object.keys(colors)
                    .filter((k) => colors[k])
                    .map((word) => (
                      <SettingsButton
                        variant="pale"
                        key={word}
                        onClick={() => notes.choose(word, "picker")}
                      >
                        <i aria-hidden style={{ background: colors[word] }} />
                        {colorName(word)}
                      </SettingsButton>
                    ))}
                </div>
                <SettingsButton variant="pale" onClick={back}>
                  返回
                </SettingsButton>
              </>
            ) : (
              <>
                <p>
                  只在这个浏览器的这座岛保留，同用这里的人也能看到。选用后才在本机回答，不发给
                  AI，不随备份或分支复制。
                </p>
                {!busy && !notes.editable && (
                  <p role="alert">当前只能查看。请在持有小岛写入权限的窗口管理记忆。</p>
                )}
                {page.paused && (
                  <p className="note-paused">
                    <CirclePause size={18} />
                    已暂停。恢复后仍需主动选用。
                  </p>
                )}
                {message && <p role="status">{message}</p>}
                {notes.editable && (
                  <div className="note-actions">
                    {!page.paused && !preference && (
                      <SettingsButton onClick={() => notes.open({ kind: "colors" })}>
                        选一种颜色
                      </SettingsButton>
                    )}
                    {!page.paused && (
                      <SettingsButton
                        variant="pale"
                        disabled={visits >= 3}
                        onClick={() => notes.open({ kind: "houses" })}
                      >
                        {visits >= 3 ? "已有 3 个约定" : "约好下次见"}
                      </SettingsButton>
                    )}
                    <SettingsButton
                      variant="pale"
                      onClick={() => void notes.save(page.items, !page.paused)}
                    >
                      {page.paused ? "恢复记忆" : "暂停记忆"}
                    </SettingsButton>
                  </div>
                )}
                {!page.items.length ? (
                  <section className="note-empty">
                    <Bookmark size={24} aria-hidden />
                    <strong>还没有记住的事</strong>
                    <small>选一种颜色、约好下次见，或在对话里确认一次刷屋顶的经历。</small>
                  </section>
                ) : (
                  <>
                    {useBlocked && notes.enabled && <p>请先处理输入或等当前任务结束，再选用记忆。</p>}
                    {page.items.map((n) => (
                      <section className="note-item" key={noteId(n)}>
                        <Summary g={g} note={n} />
                        <div className="note-actions">
                          {notes.enabled && (
                            <>
                              {(n.kind === "color" || stillHere(g.w, n)) && (
                                <SettingsButton
                                  disabled={useBlocked}
                                  onClick={() => void notes.use(n, connection?.id)}
                                >
                                  这次用一下
                                </SettingsButton>
                              )}
                              {n.kind === "visit" && (
                                <>
                                  {stillHere(g.w, n) && (
                                    <SettingsButton variant="pale" onClick={() => void notes.done(n)}>
                                      {n.done ? "恢复约定" : "标为完成"}
                                    </SettingsButton>
                                  )}
                                  <SettingsButton
                                    variant="pale"
                                    onClick={() => notes.open({ kind: "houses", visit: n })}
                                  >
                                    重新选小屋
                                  </SettingsButton>
                                </>
                              )}
                              {n.kind === "color" && (
                                <SettingsButton
                                  variant="pale"
                                  onClick={() => notes.open({ kind: "colors" })}
                                >
                                  更正颜色
                                </SettingsButton>
                              )}
                            </>
                          )}
                          {notes.editable && (
                            <SettingsButton
                              variant="pale"
                              onClick={() => notes.open({ kind: "forget", note: n })}
                            >
                              {n.kind === "visit" ? "取消约定" : "忘掉这条"}
                            </SettingsButton>
                          )}
                        </div>
                      </section>
                    ))}
                    {notes.editable && (
                      <SettingsButton variant="danger" onClick={() => notes.open({ kind: "forget" })}>
                        忘掉本岛全部
                      </SettingsButton>
                    )}
                  </>
                )}
                {page.items.filter((n) => n.kind === "paint").length >= 8 && (
                  <small>已有 8 段经历。请先忘掉一条，再从对话里选新的。</small>
                )}
                <small>
                  忘掉记忆不会删除普通对话、已有备份或已发给服务的内容。小岛的实际变化仍会出现在场景里。
                </small>
              </>
            )}
          </fieldset>
        )}
      </div>
    </Sheet>,
    document.body,
  );
}

export function NoteUse({ g }: { g: Game }) {
  const notes = g.notes,
    u = notes.selected;
  if (!u) return null;
  return (
    <div className="note-use shell" role="group" aria-label="本机记忆">
      <div aria-live="polite">
        <small>本次使用 · 仅本机</small>
        <strong>{u.text}</strong>
      </div>
      <div className="note-actions">
        {u.paint ? (
          <>
            <Button onClick={notes.paint}>确认改色</Button>
            <Button
              variant="pale"
              onClick={() => {
                u.paint = undefined;
                u.text = "已取消，小岛没有变。";
                g.notify();
              }}
            >
              取消
            </Button>
          </>
        ) : u.changed && u.word ? (
          <>
            <Button
              variant="pale"
              onClick={() => {
                u.changed = false;
                g.notify();
              }}
            >
              只改这次
            </Button>
            <Button onClick={() => notes.choose(u.word!, "chat")}>也改记忆</Button>
          </>
        ) : (
          <Button variant="pale" onClick={notes.explain}>
            为什么
          </Button>
        )}
        <Button variant="pale" onClick={notes.exit}>
          这次不用
        </Button>
      </div>
    </div>
  );
}
