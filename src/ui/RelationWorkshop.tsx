import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, ChevronRight, Undo2, X } from "lucide-react";
import { Button } from "./primitives/functional";
import type { Duration, Output, RelationDraft, Signal } from "../contracts/relations";
import { clock, one, visible, type World } from "../engine/types";
import type { Control, Test } from "../engine/living/programs";
import {
  deadline,
  editable,
  endpoints,
  previewRelation,
  verifyRelation,
  type Preview,
  type Ready,
} from "../engine/relations";
import { relationPhrase, withPriority } from "../engine/phrases";
import type { Comparison } from "./project-relation";
import { RelationOutlook, type Period } from "./RelationOutlook";
import "./relation-workshop.css";

const signals: Record<Signal, string> = {
  always: "始终",
  night: "天黑后",
  nightOutside: "天黑且有人在外",
  outside: "有人在外",
  home: "无人还在外面",
  rain: "下雨时",
  calm: "停风时",
};
export function testName(t: Test) {
  if (t.read === "sky.minute" && t.op === "gte" && t.value === 0) return "始终";
  if (t.op === "eq") {
    if (t.read === "sky.night" && t.value === true) return "天黑后";
    if (t.read === "sky.weather" && t.value === "rain") return "下雨时";
    if (t.read === "sky.wind" && t.value === 0) return "停风时";
    if (t.read === "sky.residentsOutside") return t.value ? "有人在外" : "无人还在外面";
    if (t.read.endsWith(".outsideShelter"))
      return t.read.split(".")[0] + (t.value ? " 在外" : " 已回家");
  }
  return t.read + " " + t.op + " " + String(t.value);
}
function clauseText(world: World, spec: Control) {
  function describe(t: Test) {
    const read = testName(t);
    if (!t.read.endsWith(".outsideShelter") || t.op !== "eq") return read;
    const id = t.read.split(".")[0];
    const person = one(world, id);
    if (!person) return read;
    const name = world.entities.some((e) => e !== person && e.name === person.name)
      ? person.name + " · " + id
      : person.name;
    return name + (t.value ? "在外" : "已回家");
  }
  const when = spec.when?.map(describe).join(spec.any ? "或" : "且") || "始终";
  return when + (spec.unless?.length ? "，除非" + spec.unless.map(describe).join("且") : "");
}
function fields(spec: Control, on: boolean) {
  return [
    ["状态", on ? "启用" : "停用"],
    ["触发条件", spec.when?.map(testName).join(spec.any ? " 或 " : " 且 ") || "始终"],
    ["例外", spec.unless?.map(testName).join(" 且 ") || "无"],
    ["动作", (spec.value ? "请求" : "暂停") + (spec.to.endsWith(".lit") ? "照明" : "冷藏")],
    ["优先级", String(spec.priority)],
    ["期限", deadline(spec)],
  ];
}

function Difference({ plan }: { plan: Ready }) {
  const before = plan.previous && fields(plan.previous.spec, plan.previous.on);
  return (
    <div className="relation-diff">
      <h3>
        {before ? "修改" : "新增"} · {plan.name}
      </h3>
      <p>
        目标 {plan.target}　法则 {plan.id}
      </p>
      <dl>
        {fields(plan.next.spec, plan.next.on).map(([label, value], i) => {
          const old = before?.[i][1];
          const changed = old !== undefined && old !== value;
          return (
            <div key={label} data-changed={changed}>
              <dt>{label}</dt>
              <dd>
                {changed && (
                  <>
                    <strong>修改</strong> <del>{old}</del> →{" "}
                  </>
                )}
                {value}
                {before && !changed && <small>保留</small>}
              </dd>
            </div>
          );
        })}
      </dl>
      {plan.conflicts.length > 0 && (
        <p className="relation-warning">
          请留意同一端口 · {plan.conflicts.join("、")}
          。同时触发时，指令先执行，法则按优先级从高到低排序，同级按标识排序。
        </p>
      )}
    </div>
  );
}

function Manual({
  world,
  edit,
  preview,
  guided,
}: {
  world: World;
  edit?: string;
  preview: (v: RelationDraft) => void;
  guided: boolean;
}) {
  const program = editable(world).find((p) => p.id === edit);
  const devices = (["lit", "chilled"] as Output[]).flatMap((field) =>
    endpoints(world, field).map((e) => ({
      value: e.id + "." + field,
      id: e.id,
      field,
      label: e.name + " · " + e.id + (field === "lit" ? " 照明" : " 冷藏"),
    })),
  );
  const [target, pick] = useState(devices[0]?.value ?? "");
  const [enabled, enable] = useState(true);
  const [when, requireSignal] = useState<Signal>("night");
  const [unless, exclude] = useState<Signal | "">("");
  const [subject, bind] = useState("");
  const [priority, rank] = useState(program?.spec.priority ?? 5);
  const [kind, span] = useState<Duration["kind"]>(edit ? "clock" : "open");
  const [time, until] = useState(program?.spec.until ? clock(program.spec.until) : "19:09");
  const [amount, count] = useState("2");
  const [field, modify] = useState("duration");
  const [more, expand] = useState(!guided || !!edit);
  const useSubject = [when, unless].some((g) => ["outside", "home", "nightOutside"].includes(g));
  const options = Object.entries(signals).map(([k, v]) => (
    <option key={k} value={k}>
      {v}
    </option>
  ));
  function submit() {
    const duration: Duration =
      kind === "open" ? { kind } : kind === "clock" ? { kind, time } : { kind, count: Number(amount) };
    if (edit) {
      const patch =
        field === "duration"
          ? { duration }
          : field === "priority"
            ? { priority }
            : field === "when"
              ? { when }
              : { unless: unless || null };
      preview({ version: 1, op: "patch", id: edit, patch });
      return;
    }
    const dest = devices.find((d) => d.value === target);
    if (!dest) return;
    preview({
      version: 1,
      op: "add",
      target: dest.id,
      field: dest.field,
      value: enabled,
      when,
      priority,
      ...(unless ? { unless } : {}),
      ...(useSubject && subject ? { subject } : {}),
      ...(kind === "open" ? {} : { duration }),
    });
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="relation-form"
    >
      {edit ? (
        <>
          <p>
            修改 {program?.name} · {edit}
          </p>
          <label>
            只改一项
            <select value={field} onChange={(e) => modify(e.target.value)}>
              <option value="duration">期限</option>
              <option value="priority">优先级</option>
              <option value="when">触发条件</option>
              <option value="unless">例外</option>
            </select>
          </label>
        </>
      ) : (
        <>
          <label>
            作用目标
            <select value={target} onChange={(e) => pick(e.target.value)}>
              {!devices.length && <option value="">还没有灯或食物</option>}
              {devices.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          {more && (
            <label>
              运行方式
              <select
                value={enabled ? "run" : "pause"}
                onChange={(e) => enable(e.target.value === "run")}
              >
                <option value="run">请求运行</option>
                <option value="pause">暂停使用</option>
              </select>
            </label>
          )}
        </>
      )}
      {(!edit || field === "when") && (
        <label>
          触发条件
          <select value={when} onChange={(e) => requireSignal(e.target.value as Signal)}>
            {options}
          </select>
        </label>
      )}
      {guided && !edit && !more && (
        <Button variant="pale" onClick={() => expand(true)}>
          更多设置 · 例外、期限和优先级
        </Button>
      )}
      {more && (!edit || field === "unless") && (
        <label>
          以下情况除外
          <select value={unless} onChange={(e) => exclude(e.target.value as Signal | "")}>
            <option value="">无</option>
            {options.slice(1)}
          </select>
        </label>
      )}
      {more && !edit && useSubject && (
        <label>
          观察居民
          <select value={subject} onChange={(e) => bind(e.target.value)}>
            <option value="">所有在场居民</option>
            {world.entities
              .filter((e) => e.role === "walker" && visible(e))
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {e.id}
                </option>
              ))}
          </select>
        </label>
      )}
      {more && (!edit || field === "priority") && (
        <label>
          优先级
          <select value={priority} onChange={(e) => rank(+e.target.value)}>
            {Array.from({ length: 11 }, (_, i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
        </label>
      )}
      {more && (!edit || field === "duration") && (
        <>
          <label>
            生效期限
            <select
              value={kind}
              onChange={(e) => {
                span(e.target.value as Duration["kind"]);
                count(e.target.value === "minutes" ? "45" : "2");
              }}
            >
              <option value="open">长期</option>
              <option value="clock">今天的指定时刻</option>
              <option value="minutes">接下来的分钟数</option>
              <option value="nights">只在接下来几晚</option>
            </select>
          </label>
          {kind === "clock" && (
            <label>
              截止时间
              <input required type="time" value={time} onChange={(e) => until(e.target.value)} />
            </label>
          )}
          {(kind === "minutes" || kind === "nights") && (
            <label>
              {kind === "minutes" ? "持续分钟数" : "夜晚数"}
              <input
                required
                type="number"
                min={1}
                max={kind === "minutes" ? 14400 : 7}
                step={1}
                value={amount}
                onChange={(e) => count(e.target.value)}
              />
            </label>
          )}
        </>
      )}
      <Button wide type="submit" disabled={edit ? !program : !target}>
        预览法则 <ChevronRight size={16} />
      </Button>
    </form>
  );
}

function PhraseHelp({
  world,
  choose,
  until,
  local,
}: {
  world: World;
  choose: (s: string) => void;
  until?: number;
  local: boolean;
}) {
  const lamps = endpoints(world, "lit"),
    food = endpoints(world, "chilled");
  const lighting = lamps.length > 0;
  const cooling = food.length > 0;
  const outside = world.entities.some((e) => e.role === "walker" && visible(e));
  const exampleTime = Math.min(
    until ?? Infinity,
    world.minute + 8,
    world.minute - (world.minute % 1440) + 1439,
  );
  const time = exampleTime > world.minute ? "到 " + clock(exampleTime) : "";
  const examples = [
    ...(lighting ? ["优先照明" + time] : []),
    ...(cooling ? [local ? "优先冷藏" : outside ? "大家到家后优先冷藏" : "优先冷藏" + time] : []),
    ...(editable(world).length
      ? [time ? "改" + time : "暂停这条法则"]
      : outside && lighting
        ? ["有人在外时优先照明"]
        : cooling
          ? ["暂停冷藏"]
          : lighting
            ? ["关灯"]
            : []),
  ];
  if (!examples.length) return <p>还没有可用的灯或食物。先在「万物」添加照明或冷藏能力。</p>;
  return (
    <div className="phrase-help">
      {local && (
        <p className="relation-context">
          {[
            lighting &&
              (lamps.length === 1 ? "照明 · " + lamps[0].name : "照明 · " + lamps.length + " 个目标"),
            cooling &&
              (food.length === 1 ? "冷藏 · " + food[0].name : "冷藏 · " + food.length + " 个目标"),
          ]
            .filter(Boolean)
            .join("　")}
        </p>
      )}
      <p>
        {local
          ? "点例句再改写。可以加上截止时间或优先级，预览后再确认。"
          : "说清想让什么运行、什么时候运行。下面的例句可以点选后改写。"}
      </p>
      <div>
        {[...new Set(examples)].map((s) => (
          <Button
            variant="pale"
            key={s}
            onClick={(ev) => {
              choose(s);
              ev.currentTarget.form?.querySelector("textarea")?.focus();
            }}
          >
            {s}
          </Button>
        ))}
      </div>
    </div>
  );
}

function Reading({ world, value, until }: { world: World; value: string; until?: number }) {
  let feedback = "";
  let ok = false;
  try {
    const clause = relationPhrase(value);
    const p = previewRelation(world, clause);
    if (p.status === "ready") {
      const spec = p.next.spec;
      const output = spec.to.endsWith(".lit") ? "照明" : "冷藏";
      feedback =
        (clause.op === "patch" ? "修改已有法则" : "新法则") +
        " · " +
        (p.next.on
          ? clauseText(world, spec) + "，" + (spec.value ? "申请" : "暂停") + output
          : "停用" + output + "法则") +
        (spec.until ? "，" + deadline(spec) : "") +
        (p.next.on ? "，优先级 " + spec.priority : "") +
        "。";
      if (until && spec.until && spec.until > until) feedback += "这一晚只演算到 " + clock(until) + "。";
      if (p.conflicts.length) feedback += "已有同类法则，预览时可以核对。";
      ok = true;
    } else feedback = p.reason + (p.status === "choose" ? "点「预览法则」选择目标。" : "");
  } catch {
    feedback = "还没读懂。可以点选上面的例句，改动作、条件或截止时间。";
  }
  return (
    <p className="phrase-reading" data-ready={ok} aria-live="polite">
      {feedback}
    </p>
  );
}

export function RelationWorkshop({
  world,
  commit,
  close,
  undo,
  forecast,
  project,
  guided = true,
  until,
}: {
  world: World;
  commit: (plan: Ready) => void;
  close: () => void;
  undo?: () => void;
  forecast?: (plan: Ready) => ReactNode;
  project?: (plan: Ready) => Comparison;
  guided?: boolean;
  until?: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [edit, modify] = useState<string>();
  const [phrase, type] = useState("");
  const [text, mode] = useState(guided);
  const [pending, set] = useState<{
    input: RelationDraft;
    plan: Preview;
    outcome?: Comparison;
    version: number;
    restore?: number;
  }>();
  const version = useRef(0);
  const [period, selectPeriod] = useState<Period>("first");
  const [message, say] = useState("");
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  function reset() {
    set(undefined);
    selectPeriod("first");
    say("");
    modify(undefined);
    type("");
  }
  function preview(input: RelationDraft, restore?: number) {
    say("");
    const plan = previewRelation(world, input);
    try {
      const outcome = plan.status === "ready" ? project?.(plan) : undefined;
      set({ input, plan, outcome, version: ++version.current, restore });
    } catch {
      set({
        input,
        version: ++version.current,
        plan: { status: "reject", reason: "无法完成预演，原世界未变。请检查设备或重新选择。" },
      });
    }
    dialog.current?.scrollTo(0, 0);
  }
  function submit(plan: Ready) {
    try {
      commit(pending?.outcome ? pending.outcome.verify(world) : verifyRelation(world, plan));
      reset();
      say(plan.next.on ? "已保存。下一分钟按当时的条件执行。" : "法则已停用。已经发生的结果保留。");
    } catch (e) {
      set(undefined);
      say(e instanceof Error ? e.message : "提交失败，请重新预览。");
    }
  }
  const plan = pending?.plan;
  function retry() {
    if (
      !pending?.outcome?.first ||
      !plan ||
      plan.status !== "ready" ||
      plan.request.op !== "add" ||
      !plan.request.value
    )
      return;
    const input = plan.request;
    const priority = pending.restore ?? 10;
    if (pending.restore === undefined && (!pending.outcome.first.canRaise || input.priority >= 10))
      return;
    const suggested = text ? withPriority(phrase, priority) : "";
    if (suggested.length > 150) return;
    return {
      priority,
      run: () => {
        if (text) type(suggested);
        preview({ ...input, priority }, pending.restore === undefined ? input.priority : undefined);
      },
    };
  }
  const list = editable(world);
  return (
    <dialog
      className="relation-desk"
      ref={dialog}
      aria-label="编辑法则"
      onCancel={(e) => {
        e.stopPropagation();
        close();
      }}
    >
      <div className="desk-row">
        <h2>
          <BookOpen size={20} />
          编辑法则 · {clock(world.minute)}
        </h2>
        <button type="button" onClick={close} aria-label="关闭法则编辑器">
          <X size={19} />
        </button>
      </div>
      {pending && plan ? (
        <>
          {plan.status === "ready" ? (
            <>
              {pending.outcome ? (
                <>
                  <div className="outlook-title">
                    <h3>
                      {plan.previous ? "修改" : "新增"} · {plan.name}
                    </h3>
                    <p>
                      {plan.next.on
                        ? clauseText(world, plan.next.spec) +
                          " · " +
                          (plan.next.spec.value ? "申请" : "暂停") +
                          " · 优先级 " +
                          plan.next.spec.priority
                        : "停用法则"}{" "}
                      · {deadline(plan.next.spec)}
                    </p>
                  </div>
                  <RelationOutlook
                    key={pending.version}
                    view={pending.outcome}
                    revise={retry()}
                    period={period}
                    select={selectPeriod}
                  />
                  <details className="outlook-details" open={!!plan.previous || !pending.outcome.first}>
                    <summary>
                      核对条件、例外和冲突
                      {plan.conflicts.length ? " · " + plan.conflicts.length + " 条提示" : ""}
                    </summary>
                    <Difference plan={plan} />
                  </details>
                </>
              ) : (
                <Difference plan={plan} />
              )}
              {forecast?.(plan)}
              {(!pending.outcome || !pending.outcome.first) && (
                <p>
                  {world.circuit
                    ? "未触发或命中例外时，恢复原配电顺序。申请仍须有电和接线。"
                    : "条件不再成立时，释放这条法则的效果。"}
                </p>
              )}
            </>
          ) : (
            <p role="status">{plan.reason}</p>
          )}
          {plan.status === "choose" &&
            plan.candidates.map((c) => (
              <Button
                key={c.id}
                wide
                variant="pale"
                onClick={() =>
                  preview(
                    pending.input.op === "add"
                      ? { ...pending.input, target: c.id }
                      : { ...pending.input, id: c.id },
                  )
                }
              >
                {c.label}
              </Button>
            ))}
          <div className="desk-row">
            {text && phrase.trim() && (
              <Button
                variant="pale"
                onClick={() => {
                  set(undefined);
                  say("");
                }}
              >
                继续改写
              </Button>
            )}
            <Button variant="pale" onClick={reset}>
              取消
            </Button>
            {plan.status === "ready" && <Button onClick={() => submit(plan)}>确认法则</Button>}
          </div>
        </>
      ) : (
        <>
          <div className="desk-tabs">
            <button
              aria-pressed={!text}
              onClick={() => {
                reset();
                mode(false);
              }}
            >
              手动设置
            </button>
            <button
              aria-pressed={text}
              onClick={() => {
                reset();
                mode(true);
              }}
            >
              离线短句
            </button>
          </div>
          {message && (
            <p role="status" className="desk-message">
              {message}
            </p>
          )}
          {text ? (
            <form
              className="relation-form"
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  preview(relationPhrase(phrase));
                } catch (e) {
                  say(e instanceof Error ? e.message : "请检查短句。");
                }
              }}
            >
              <PhraseHelp
                world={world}
                local={!!project}
                until={until}
                choose={(value) => {
                  say("");
                  type(value);
                }}
              />
              <textarea
                required
                maxLength={150}
                aria-label="法则短句"
                placeholder="点选上面的例句，或自己写一句"
                value={phrase}
                onChange={(e) => {
                  say("");
                  type(e.target.value);
                }}
              />
              {phrase.trim() && !message && <Reading value={phrase} world={world} until={until} />}
              <details>
                <summary>支持的短句格式</summary>
                <p>入夜后开灯到 19:09。下句可以说「改到 19:06」。</p>
                <p>Keep food cold unless someone is outside after dark.</p>
                <p>Only for the next two nights.</p>
                <p>
                  优先冷藏到 19:04，优先级 10。可选 0 到 10，默认 5。单独改一项可写「优先级改为 8」。
                </p>
                <p>Keep food cold until 19:04, priority 10.</p>
              </details>
              <Button type="submit" wide disabled={!phrase.trim()}>
                预览法则 <ChevronRight size={16} />
              </Button>
            </form>
          ) : (
            <Manual key={edit ?? "add"} edit={edit} world={world} preview={preview} guided={guided} />
          )}
          <div className="desk-row">
            <h3>现有法则 · {list.length}</h3>
            {undo && (
              <Button
                variant="pale"
                onClick={() => {
                  try {
                    undo();
                    reset();
                    say("已撤销上一次修改，时间和已用资源保持不变。");
                  } catch (e) {
                    say(e instanceof Error ? e.message : "无法撤销。");
                  }
                }}
              >
                <Undo2 size={16} />
                撤销上次修改
              </Button>
            )}
          </div>
          {list.map((p) => (
            <div className="desk-row active-relation" key={p.id}>
              <div>
                <b>
                  {p.name} · {p.id}
                </b>
                <small>
                  {p.result ?? (p.on ? "等待下一步" : "已停用")} · {deadline(p.spec)}
                </small>
              </div>
              <div>
                <Button
                  variant="pale"
                  onClick={() => {
                    reset();
                    mode(false);
                    modify(p.id);
                    dialog.current?.scrollTo(0, 0);
                  }}
                >
                  修改
                </Button>
                <Button
                  variant="pale"
                  onClick={() =>
                    preview({ version: 1, op: "patch", id: p.id, patch: { enabled: !p.on } })
                  }
                >
                  {p.on ? "停用" : "启用"}
                </Button>
              </div>
            </div>
          ))}
        </>
      )}
    </dialog>
  );
}
