import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Bookmark,
  Check,
  CircleAlert,
  CirclePause,
  CirclePlay,
  House,
  NotebookPen,
  Paintbrush,
  Palette,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useConnection, usingSite } from "../bridge/browserAI";
import { lite } from "../edition";
import { colorName, colors, cottage } from "../engine/colors";
import type { Game } from "../engine/game";
import { sourceOf } from "../engine/memories";
import { noteId, type Note } from "../engine/notebook";
import { eventLabel, houseLabel, stillHere, paintingText } from "../engine/shared";
import { visible } from "../engine/types";
import { Sheet } from "./Sheet";
import { SettingsButton, SettingsSwitch } from "./primitives/configuration";
import { Button } from "./primitives/functional";
import "./memories.css";

function Summary({ g, note }: { g: Game; note: Note }) {
  const house = note.kind === "color" ? undefined : stillHere(g.w, note);
  const Icon = note.kind === "color" ? Palette : note.kind === "visit" ? House : Paintbrush;
  return (
    <div className={"note-summary note-" + note.kind}>
      <span className="note-icon" aria-hidden="true">
        <Icon size={24} />
        {note.kind === "color" && <i style={{ background: colors[note.word] }} />}
      </span>
      <div>
        <span className="note-kind">
          {note.kind === "color" ? "颜色偏好" : note.kind === "visit" ? "小屋约定" : "共同经历"}
        </span>
        <strong>
          {note.kind === "color"
            ? "我喜欢" + colorName(note.word)
            : note.kind === "visit"
              ? (note.done ? "已完成 · " : "下次一起看看 ") + (house ? houseLabel(g.w, house) : "小屋")
              : eventLabel(note)}
        </strong>
        <small className="note-source">{sourceOf(note)}</small>
        {note.kind === "visit" && !house && (
          <small className="note-warning">现在无法核对原来的小屋，请重新选择。</small>
        )}
        {note.kind === "paint" && (
          <small className={house ? undefined : "note-warning"}>{paintingText(g.w, note)}</small>
        )}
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
    const node = root.current;
    if (!node?.parentElement) return;
    node.parentElement.scrollTop = 0;
    // Moving between steps replaces the focused button. Keep Tab inside the sheet.
    if (node.closest("dialog[open]") && !node.contains(document.activeElement))
      node.focus({ preventScroll: true });
  }, [panel, message, failure]);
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
      <div
        className="island-notes"
        ref={root}
        role="group"
        aria-label="本岛记忆管理"
        aria-busy={busy}
        tabIndex={-1}
      >
        <div className="note-place">
          <NotebookPen size={18} aria-hidden />
          <span>{g.w.name} · 仅限本机</span>
          {page && panel.kind === "list" && !failure && <small>{page.items.length} 条记忆</small>}
        </div>
        {failure && panel.kind === "retryForget" ? (
          <section>
            <h3>还要忘掉这一条吗？</h3>
            <Summary g={g} note={panel.note} />
            <p role="alert">
              <CircleAlert size={19} aria-hidden />
              删除没有完成。重试会先核对这条记忆，内容有变化时会请你重新确认。
            </p>
            <div className="note-actions">
              <SettingsButton variant="pale" onClick={() => void notes.cancelForget()}>
                取消
              </SettingsButton>
              <SettingsButton variant="danger" onClick={() => void notes.retryForget()}>
                <RotateCcw size={16} aria-hidden />
                重试删除
              </SettingsButton>
            </div>
          </section>
        ) : failure ? (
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
                    <Trash2 size={16} aria-hidden />
                    确认忘掉
                  </SettingsButton>
                </div>
              </section>
            ) : note ? (
              <section>
                <h3>{saveLabel === "确认更正" ? "更新记住的颜色？" : "要记住这件事吗？"}</h3>
                {note.kind === "color" && preference ? (
                  <>
                    <div className="note-change">
                      <div>
                        <small>原来</small>
                        <i aria-hidden style={{ background: colors[preference.word] }} />
                        {colorName(preference.word)}
                      </div>
                      <ArrowRight size={20} aria-hidden />
                      <div>
                        <small>更正后</small>
                        <i aria-hidden style={{ background: colors[note.word] }} />
                        {colorName(note.word)}
                      </div>
                    </div>
                    <p>
                      {note.word === preference.word
                        ? "和原来一样，无需更正。"
                        : "只更正喜欢的颜色，不会给小屋改色。"}
                    </p>
                  </>
                ) : (
                  <Summary g={g} note={note} />
                )}
                <p>
                  只保存在这个浏览器的这座岛，同用这里的人也能看到。默认不发给 AI，仅在你主动开启「允许当前 AI 参考本岛记忆」后才发送已核对的只读摘要。普通对话照常保留。
                </p>
                <div className="note-actions">
                  <SettingsButton variant="pale" onClick={back}>
                    算了
                  </SettingsButton>
                  <SettingsButton
                    onClick={() => void notes.confirm(note)}
                    disabled={note.kind === "color" && note.word === preference?.word}
                  >
                    {saveLabel}
                  </SettingsButton>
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
                        aria-pressed={word === preference?.word}
                        onClick={() => notes.choose(word, "picker")}
                      >
                        <i aria-hidden style={{ background: colors[word] }} />
                        {colorName(word)}
                        {word === preference?.word && <Check size={15} aria-hidden />}
                      </SettingsButton>
                    ))}
                </div>
                <SettingsButton variant="pale" onClick={back}>
                  返回
                </SettingsButton>
              </>
            ) : (
              <>
                <p className="note-privacy">
                  仅保存在此浏览器的这座岛，同用的人也能看到。默认不发给 AI，不随备份或分支复制。未暂停时可直接本机问答或点「这次用一下」；如需让自选 AI 参考，可在下方按需开启。
                </p>
                {!busy && !notes.editable && (
                  <p role="alert">当前只能查看。请在持有小岛写入权限的窗口管理记忆。</p>
                )}
                {page.paused && (
                  <p className="note-paused" role="status">
                    <CirclePause size={18} aria-hidden />
                    已暂停，可查看和删除。暂停期间不会发送给 AI，也不参与本机回答。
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
                      {page.paused ? (
                        <CirclePlay size={16} aria-hidden />
                      ) : (
                        <CirclePause size={16} aria-hidden />
                      )}
                      {page.paused ? "恢复记忆" : "暂停记忆"}
                    </SettingsButton>
                  </div>
                )}
                {notes.enabled && (
                  <div className="note-ai-share">
                    {lite && usingSite() ? (
                      <small>本站 AI 不支持携带本岛记忆；未暂停时仍可在本机问答或点「这次用一下」。</small>
                    ) : lite && !connection ? (
                      <small>
                        离线或未配置 AI 时不发送任何记忆，仍可直接在输入框提问或点「这次用一下」。配置自选 AI 后可在此按需开启参考。
                      </small>
                    ) : (
                      <>
                        <div className="note-ai-share-row">
                          <strong>允许当前 AI 参考本岛记忆</strong>
                          <SettingsSwitch
                            label="允许当前 AI 参考本岛记忆"
                            checked={notes.shareWithAI}
                            disabled={!page.items.length}
                            aria-describedby="note-ai-share-desc"
                            onCheckedChange={(next) => notes.setShareWithAI(next, connection?.id)}
                          />
                        </div>
                        <small id="note-ai-share-desc">
                          默认关闭，仅当前页面与当前 AI 有效。开启后只发送已核对的颜色偏好、在岛约定和共同改色摘要；暂停记忆、切换 AI、换岛或刷新后自动关闭。
                        </small>
                      </>
                    )}
                  </div>
                )}
                {!page.items.length ? (
                  <section className="note-empty">
                    <Bookmark size={24} aria-hidden />
                    <strong>还没有记住的事</strong>
                    <small>
                      {page.paused
                        ? "恢复记忆后，可以添加新的偏好或约定。"
                        : "选一种颜色、约好下次见，或在对话里确认一次刷屋顶的经历。"}
                    </small>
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
                              className="note-remove"
                              onClick={() => notes.open({ kind: "forget", note: n })}
                            >
                              <Trash2 size={15} aria-hidden />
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
