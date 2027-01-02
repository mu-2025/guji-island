import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import { askRuleModel, useConnection, usingSite } from "../bridge/browserAI";
import { studioRule, studioStatus } from "../bridge/protocol";
import type { Game } from "../engine/game";
import { endpoints } from "../engine/relations";
import { visible } from "../engine/types";
import { lite } from "../edition";
import { localRule, ruleRequest, type Suggestion } from "./law-draft";
import { objectName, programName } from "./law-text";
import { Button } from "./primitives/functional";
import { RuleVoice } from "./RuleVoice";
import "./law-composer.css";

function example(g: Game) {
  const lamp = endpoints(g.w, "lit")[0];
  if (lamp)
    return (
      (g.w.programs?.some((p) => p.spec.to === lamp.id + ".lit") ? "下雨时，" : "天黑后，") +
      "点亮" +
      objectName(g.w, lamp.id)
    );
  if (endpoints(g.w, "chilled").length) return "优先冷藏";
  const item = g.w.entities.find((e) => visible(e) && e.role === "walker") ?? g.w.entities.find(visible);
  return item ? "下雨时，让" + objectName(g.w, item.id) + "发光" : "天黑后开灯";
}
type Review = Suggestion | { kind: "permission"; service: string } | { kind: "pending" };
function marker(g: Game) {
  const w = g.w;
  return { world: w, minute: w.minute, serial: w.serial, seq: w.seq, book: g.book.id };
}
function current(g: Game, m: ReturnType<typeof marker>) {
  return (
    g.w === m.world &&
    g.book.id === m.book &&
    g.w.minute === m.minute &&
    g.w.serial === m.serial &&
    g.w.seq === m.seq &&
    !g.switching &&
    !g.startingBranch &&
    !g.speed
  );
}
export function LawComposer({
  g,
  editing,
  clearEdit,
}: {
  g: Game;
  editing?: string;
  clearEdit: () => void;
}) {
  const connection = useConnection();
  const [provider, setProvider] = useState("");
  const [text, write] = useState("");
  const [voice, speaking] = useState(false);
  const [notice, tell] = useState("");
  const [review, set] = useState<Review>();
  const input = useRef<HTMLTextAreaElement>(null);
  const pin = useRef<ReturnType<typeof marker> | undefined>(undefined);
  const request = useRef<AbortController | undefined>(undefined);
  const model = lite ? !usingSite() && connection?.model : provider;
  const selected = g.w.programs?.find((p) => p.id === editing);
  const line = selected ? (selected.on ? "只用两晚" : "恢复这条法则") : example(g);
  const previous = useRef<string | undefined>(undefined);
  const unsent = useRef("");
  useEffect(() => {
    if (previous.current === editing) return;
    reset();
    speaking(false);
    if (editing) {
      if (!previous.current) unsent.current = text;
      write("");
      requestAnimationFrame(() => {
        input.current?.scrollIntoView({ block: "nearest" });
        input.current?.focus();
      });
    } else {
      write(unsent.current);
      unsent.current = "";
    }
    previous.current = editing;
  }, [editing]);
  useEffect(() => {
    if (editing && !selected) clearEdit();
  }, [editing, selected]);
  const blocked = g.switching || g.startingBranch || g.recording;
  function reset() {
    request.current?.abort();
    request.current = undefined;
    pin.current = undefined;
    set(undefined);
    tell("");
  }
  function change(value: string) {
    reset();
    write(value);
  }
  function stale() {
    reset();
    tell("小岛已变化，请再核对一次。");
  }
  useEffect(() => {
    if (lite) return;
    const ac = new AbortController();
    studioStatus(ac.signal)
      .then((info) => {
        if (!ac.signal.aborted && info.provider && info.provider !== "off") setProvider(info.provider);
      })
      .catch(() => {});
    return () => ac.abort();
  }, []);
  useEffect(() => {
    if (pin.current) stale();
    return () => {
      request.current?.abort();
      request.current = undefined;
    };
  }, [connection?.id]);
  useEffect(() => {
    if (review && pin.current && !current(g, pin.current)) stale();
  }, [review, g.w, g.w.minute, g.w.serial, g.w.seq, g.speed, g.switching, g.book.id]);
  useEffect(() => {
    const cancel = () => {
      if (request.current) {
        reset();
        tell("这次分析已取消。");
      }
    };
    const hide = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener("pagehide", cancel);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", cancel);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  function result(next: Suggestion) {
    if (next.kind === "clarify") {
      reset();
      tell(next.message);
      return;
    }
    set(next);
  }
  function draft() {
    if (blocked || voice || review || !text.trim() || text.length > 500) return;
    if (g.speed) g.pause();
    tell("");
    pin.current = marker(g);
    try {
      const local = localRule(g.w, text, editing);
      if (local) return result(local);
      if (model) set({ kind: "permission", service: model });
      else tell("暂时没读懂。试试「" + line + "」，或先接入 AI。");
    } catch {
      tell("这条法则无法执行，请检查条件和对象。");
    }
  }
  async function understand() {
    if (!model || review?.kind !== "permission" || request.current || !pin.current) return;
    const origin = pin.current;
    if (!current(g, origin) || review.service !== model) return stale();
    const ac = new AbortController();
    request.current = ac;
    set({ kind: "pending" });
    try {
      const requestPlan = ruleRequest(g.w, text.trim(), editing);
      const signal = AbortSignal.any([ac.signal, AbortSignal.timeout(90000)]);
      const response =
        lite && connection
          ? await askRuleModel(connection.id, requestPlan.body, signal)
          : await studioRule(requestPlan.body, signal);
      if (request.current !== ac || ac.signal.aborted) return;
      if (!current(g, origin) || pin.current !== origin || signal.aborted) return stale();
      result(requestPlan.read(response));
    } catch {
      if (ac.signal.aborted || request.current !== ac) return;
      reset();
      tell("没拿到可以执行的法则。你可以改写或重试，小岛没有改变。");
    } finally {
      if (request.current === ac) request.current = undefined;
    }
  }
  function save() {
    if (!pin.current || review?.kind !== "ready" || blocked || !current(g, pin.current)) return stale();
    try {
      const from = g.w,
        change = review.confirm(from);
      g.apply("法则 · " + review.name, [change]);
      if (g.w === from) throw Error();
      previous.current = undefined;
      clearEdit();
      reset();
      write(unsent.current);
      unsent.current = "";
      tell(review.editing ? "法则已修改。" : "已记下，播放小岛后生效。");
    } catch {
      stale();
    }
  }
  const focus = () => requestAnimationFrame(() => input.current?.focus());
  return (
    <section className="write-law" aria-label="写下法则">
      {selected && review?.kind !== "ready" && (
        <div className="editing-law">
          <span>修改「{programName(g.w, selected)}」</span>
          <button
            type="button"
            className="link"
            onClick={() => {
              clearEdit();
              write("");
            }}
          >
            取消修改
          </button>
        </div>
      )}
      {review?.kind !== "ready" && (
        <div className="law-entry">
          <textarea
            ref={input}
            aria-label="用一句话定法则"
            placeholder={selected ? "想改哪一处？" : "想让小岛怎么做？"}
            rows={2}
            maxLength={500}
            readOnly={!!review || voice}
            value={text}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Escape" &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229 &&
                !e.currentTarget.readOnly
              ) {
                e.preventDefault();
                e.stopPropagation();
                e.nativeEvent.stopPropagation();
                e.currentTarget.blur();
                return;
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                draft();
              }
            }}
          />
          {!review && (
            <RuleVoice
              key={editing ?? "new"}
              disabled={blocked}
              onActive={speaking}
              onText={(value) => {
                change(text.trim() ? text.trim() + " " + value : value);
                focus();
              }}
            />
          )}
        </div>
      )}
      {!review &&
        !voice &&
        (text.trim() ? (
          <Button wide onClick={draft} disabled={blocked || text.length > 500}>
            看看法则
          </Button>
        ) : (
          <Button
            className="law-example"
            variant="pale"
            onClick={() => {
              change(line);
              focus();
            }}
          >
            <ArrowUpRight size={15} aria-hidden="true" />
            {line}
          </Button>
        ))}
      {text.length > 500 && <p role="alert">请把这句话缩短到 500 字以内。</p>}
      {review && (
        <div className="law-review">
          {review.kind === "permission" && (
            <p>
              把这句话、当前时间、可选对象和法则摘要发给 {review.service}{" "}
              理解一次？可能计费，不含录音和对话。
            </p>
          )}
          {review.kind === "pending" && <p role="status">正在理解这句话…</p>}
          {review.kind === "choose" && (
            <>
              <b>你指的是哪一个？</b>
              {review.options.map((option, i) => (
                <Button
                  key={i}
                  wide
                  variant="pale"
                  onClick={() => {
                    if (!pin.current || !current(g, pin.current)) return stale();
                    try {
                      result(option.select());
                    } catch {
                      stale();
                    }
                  }}
                >
                  {option.label}
                </Button>
              ))}
            </>
          )}
          {review.kind === "ready" && (
            <div className="rule-sentence" role="status">
              {review.editing && <small>修改「{review.name}」</small>}
              <b>{review.sentence}</b>
            </div>
          )}
          <div className="law-row">
            <Button
              variant="pale"
              onClick={() => {
                reset();
                focus();
              }}
            >
              {review.kind === "pending" ? "取消请求" : review.kind === "ready" ? "再改改" : "返回"}
            </Button>
            {review.kind === "permission" && (
              <Button onClick={() => void understand()}>同意并请 AI 理解</Button>
            )}
            {review.kind === "ready" && (
              <Button disabled={blocked} onClick={save}>
                <Check size={16} />
                {review.editing ? "确认修改" : "记下法则"}
              </Button>
            )}
          </div>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
