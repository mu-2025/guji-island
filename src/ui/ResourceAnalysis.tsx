import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Boxes,
  ChartLine,
  ChevronDown,
  Cherry,
  ShieldCheck,
  Check,
  Snowflake,
  Utensils,
} from "lucide-react";
import { visibleTrace } from "./law-text";
import { CoolingPreview } from "./CoolingPreview";
import type { ResourceEditor } from "./RelationEditor";
import { windowMinutes } from "../engine/edit-forecast";
import type { Game } from "../engine/game";
import { clock, dayNo, stamp, type Entity } from "../engine/types";
import {
  goalResource,
  goalRows,
  tracking,
  expectation,
  shortfall,
  readValue,
  type IslandGoal,
} from "../engine/island-goals";
import { resourceName } from "../engine/living/equipment";
import { resourceChoices } from "../engine/resource-window";
import { analysisEnabled, analyzeOnce } from "../bridge/resource-analysis";
import type { ResourceAnalysis as Report } from "../contracts/resource-analysis";
import type { ResourceSelection, ResourceWindow } from "../contracts/resource-window";
import { Button } from "./primitives/functional";
import { Sheet } from "./Sheet";
import "./resource-analysis.css";

type Watch = ReturnType<Game["watchResource"]>;
type Choice = {
  subject: ResourceSelection;
  label: string;
  unit: string;
  goal?: { due: number; label: string; origin: string; item: IslandGoal["criteria"][number] };
};
const icons = { freshness: Snowflake, fruit: Cherry, servings: Utensils, stock: Boxes };
const when = (start: number, minute: number) =>
  dayNo(start) === dayNo(minute) ? clock(minute) : stamp(minute);
const number = (value: number) => String(Math.floor(value * 100 + 1e-8) / 100);
const amount = (value: number, unit: string) => number(value) + (unit === "%" ? "%" : " " + unit);
function goalChoices(g: Game, goal?: IslandGoal): Choice[] {
  if (!goal || !tracking(goal)) return [];
  return goalRows(g.w, goal).flatMap(({ item, value }) => {
    const subject = typeof value === "number" && goalResource(g.w, item);
    if (!subject) return [];
    return [
      {
        subject,
        label: item.label,
        unit: item.unit,
        goal: { due: goal.due, label: expectation(item), origin: goal.origin, item },
      },
    ];
  });
}
function objectChoices(g: Game, e: Entity): Choice[] {
  const goals = goalChoices(g, g.book.goal);
  return resourceChoices(e).map((subject) => {
    const { metric } = subject;
    const related = goals.find(
      ({ subject: s }) =>
        s.id === e.id &&
        s.metric === metric &&
        (subject.metric !== "stock" || (s.metric === "stock" && s.key === subject.key)),
    );
    if (related) return related;
    const slot =
      subject.metric === "stock" ? e.port?.profile.stock.find((s) => s.key === subject.key) : undefined;
    const [name, unit] = slot
      ? [
          resourceName(slot.key),
          slot.unit === "bucket"
            ? "桶"
            : slot.unit === "pulse" || slot.unit === "piece"
              ? "份"
              : slot.unit,
        ]
      : metric === "freshness"
        ? ["鲜度", "%"]
        : metric === "fruit"
          ? ["果实", "颗"]
          : ["食物", "份"];
    return { subject, label: e.name + " · " + name, unit };
  });
}

export function ResourceEntry({
  g,
  entity,
  goal,
  edit,
}: {
  g: Game;
  entity?: Entity;
  goal?: IslandGoal;
  edit?: ResourceEditor;
}) {
  const [open, show] = useState<Choice[]>();
  const choices = entity ? objectChoices(g, entity) : goalChoices(g, goal);
  if (!open && !choices.length) return null;
  return (
    <>
      <Button
        variant="pale"
        className="resource-trigger"
        wide
        disabled={!choices.length || g.switching || g.startingBranch}
        onClick={() => {
          if (g.speed) g.pause();
          show(choices);
        }}
      >
        <ChartLine size={16} />
        资源分析
      </Button>
      {open &&
        createPortal(
          <AnalysisSheet g={g} choices={open} edit={edit} close={() => show(undefined)} />,
          document.body,
        )}
    </>
  );
}

function AnalysisSheet({
  g,
  choices,
  close,
  edit,
}: {
  g: Game;
  choices: Choice[];
  close: () => void;
  edit?: ResourceEditor;
}) {
  const [index, select] = useState(0);
  const choice = choices[index],
    Icon = icons[choice.subject.metric];
  return (
    <Sheet title="资源分析" close={close}>
      <div className="resource-sheet">
        <div className="resource-subject">
          <span>
            <Icon size={19} />
          </span>
          {choices.length === 1 ? (
            <b>{choice.label}</b>
          ) : (
            <div className="resource-pick">
              <select
                value={index}
                aria-label="观察哪项资源"
                onChange={(event) => select(Number(event.target.value))}
              >
                {choices.map((c, i) => (
                  <option key={i} value={i}>
                    {c.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={18} aria-hidden="true" />
            </div>
          )}
        </div>
        <Reading key={index} g={g} choice={choice} close={close} edit={edit} />
      </div>
    </Sheet>
  );
}

function Graph({ window: w, unit, report }: { window: ResourceWindow; unit: string; report?: Report }) {
  const gradient = useId().replace(/:/g, "");
  const { samples } = w,
    first = samples[0],
    last = samples.at(-1)!;
  const forecast = report?.prediction.kind === "forecast" ? report.prediction : undefined;
  const delta = Number((last.value - first.value).toFixed(2));
  const values = samples.map((p) => p.value);
  if (forecast) values.push(forecast.estimate);
  const max = Math.max(...values),
    min = Math.min(...values);
  const end = forecast?.until ?? last.minute;
  const x = (t: number) => 12 + (336 * (t - first.minute)) / Math.max(1, end - first.minute);
  const y = (v: number) => (min === max ? 40 : 10 + (56 * (max - v)) / (max - min));
  const path = samples.map((p) => x(p.minute) + "," + y(p.value)).join(" ");
  const change =
    delta === 0
      ? "没有变化"
      : (delta < 0 ? "下降 " : "增加 ") + amount(Math.abs(delta), unit === "%" ? "个百分点" : unit);
  const lastLabel = when(first.minute, last.minute);
  return (
    <div className="resource-chart">
      {samples.length > 1 && (
        <>
          <svg
            viewBox="0 0 360 78"
            role="img"
            aria-label={when(first.minute, first.minute) + " 至 " + lastLabel + "，" + change}
          >
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#66c89a" stopOpacity="0.38" />
                <stop offset="1" stopColor="#66c89a" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {[10, 38, 66].map((h) => (
              <line key={h} x1={12} y1={h} x2={348} y2={h} stroke="#bbd8cb" strokeDasharray="3 5" />
            ))}
            <polygon
              points={"12,76 " + path + " " + x(last.minute) + ",76"}
              fill={"url(#" + gradient + ")"}
            />
            <polyline
              fill="none"
              points={path}
              stroke="#117466"
              strokeWidth={3.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {forecast && (
              <>
                <line
                  x1={x(last.minute)}
                  y1={y(last.value)}
                  x2={x(end)}
                  y2={y(forecast.estimate)}
                  stroke="#b05d1e"
                  strokeWidth={3}
                  strokeDasharray="5 5"
                />
                <circle
                  cx={x(end)}
                  cy={y(forecast.estimate)}
                  r={5}
                  stroke="#ae5b1e"
                  strokeWidth={3}
                  fill="#fff9de"
                />
              </>
            )}
            {[first, last].map((p) => (
              <circle
                key={p.minute}
                cx={x(p.minute)}
                cy={y(p.value)}
                r={5}
                stroke="#fff"
                strokeWidth={2}
                fill="#137567"
              />
            ))}
          </svg>
          <div className="resource-caption">
            <span>
              {clock(first.minute)} · {amount(first.value, unit)}
            </span>
            <span>{forecast ? "虚线为推测" : change}</span>
          </div>
        </>
      )}
    </div>
  );
}

function records(g: Game, reading: ResourceWindow, report?: Report) {
  const { evidence, samples } = reading;
  if (samples.length < 2) return {};
  const entries = evidence.events.flatMap((event) => {
    const found = g.w.history.filter((t) => t.no === event.no && t.time === event.minute);
    if (found.length !== 1) return [];
    const trace = visibleTrace(g.w, found[0]);
    const rule =
      trace.source === "law"
        ? g.w.programs?.find((p) => p.event === trace.no && p.id === trace.rule)
        : undefined;
    return [{ event, trace, title: rule ? "法则 · " + rule.name : trace.title }];
  });
  const primary =
    entries.find((x) => x.event.actor === 1 && x.event.allocation) ??
    entries.find((x) => x.event.no === evidence.root);
  const changed = samples.at(-1)!.value !== samples.at(-2)!.value;
  const complete = changed && primary && evidence.complete && entries.length === evidence.events.length;
  const refs = report?.explanation.evidence ?? [];
  const cause =
    complete && primary
      ? primary.trace.title
      : changed
        ? "记录不足，暂时无法确认原因。"
        : "最近一分钟没有变化。";
  const reason =
    complete &&
    primary &&
    primary.event.allocation?.channel === "chilled" &&
    primary.event.allocation.reason === "yielded" &&
    primary.event.allocation.received === 0
      ? "冷藏没分到电"
      : undefined;
  return {
    cause,
    reason,
    detail: (
      <div className="resource-record">
        {complete && primary && <p>{primary.trace.why}</p>}
        {entries.length > 0 && (
          <ol>
            {entries.map(({ event, title }) => (
              <li key={event.no}>
                <span>
                  #{event.no} · {clock(event.minute)}
                  {refs.includes(event.no) ? " · 已引用" : ""}
                </span>
                <div>{title}</div>
              </li>
            ))}
          </ol>
        )}
      </div>
    ),
  };
}

function Saved({
  g,
  origin,
  edit,
  close,
}: {
  g: Game;
  origin: string;
  edit: ResourceEditor;
  close: () => void;
}) {
  const goal = g.book.goal;
  const [failure, warn] = useState("");
  useLayoutEffect(
    () => () => {
      if (g.speed && g.book.goal?.origin === origin) g.pause();
    },
    [g, origin],
  );
  if (!goal || goal.stopped || origin !== goal.origin)
    return <p role="alert">本岛目标已变，请关闭后重新查看。</p>;
  const due = when(goal.start, goal.due);
  const rows = goalRows(g.w, goal);
  const outcome =
    rows.length === 1
      ? rows[0].met
        ? "已达标"
        : (shortfall(rows[0].item, rows[0].value) ?? "未达标")
      : rows.every((row) => row.met)
        ? "全部达标"
        : "达成 " + rows.filter((row) => row.met).length + "/" + rows.length;
  return (
    <div className="resource-layout">
      <div className="resource-comparison" role="status">
        <b>
          {goal.result
            ? due + " 实测 · " + outcome
            : g.speed
              ? "正在观察 · " + clock(g.w.minute)
              : "已保存冷藏法则"}
        </b>
        {rows.map(({ item, value, met }) => (
          <div key={item.key}>
            <span>
              {item.label}
              <small>{expectation(item)}</small>
            </span>
            <strong>
              <span data-pass={met}>
                {met && <Check size={15} aria-label="达标" />}
                {readValue(item, value, goal.start)}
              </span>
            </strong>
          </div>
        ))}
      </div>
      {failure && <p role="alert">{failure}</p>}
      {goal.result ? (
        <Button wide onClick={close}>
          查看目标详情
        </Button>
      ) : (
        <Button wide onClick={() => g.watchIslandGoal(goal)}>
          {g.speed ? "暂停观察" : "观察到 " + due}
        </Button>
      )}
      {!goal.result && !g.speed && edit.undo && (
        <Button
          variant="pale"
          className="resource-link"
          onClick={() => {
            try {
              edit.undo?.();
              close();
            } catch {
              warn("法则已变化，无法撤销。");
            }
          }}
        >
          撤销这次修改
        </Button>
      )}
    </div>
  );
}

function Reading({
  g,
  choice,
  close,
  edit,
}: {
  g: Game;
  choice: Choice;
  close: () => void;
  edit?: ResourceEditor;
}) {
  const active = useRef<Watch | undefined>(undefined);
  const pending = useRef<AbortController | undefined>(undefined);
  const [mode, change] = useState<"read" | "permission" | "trial" | "saved">("read");
  const main = useRef<HTMLDivElement>(null);
  const [snapshot, setSnapshot] = useState<ResourceWindow>();
  const [report, publish] = useState<Report>();
  const [waiting, wait] = useState(false),
    [stepping, step] = useState(false);
  const [note, notify] = useState("");
  const [error, warn] = useState("");
  const { subject, unit, goal } = choice;
  const live =
    !!snapshot && !!active.current?.current(snapshot) && (!goal || g.book.goal?.origin === goal.origin);
  useLayoutEffect(() => {
    try {
      const handle = g.watchResource(subject);
      active.current = handle;
      setSnapshot(handle.snapshot());
      return () => {
        active.current = undefined;
        pending.current?.abort();
        handle.stop();
      };
    } catch {
      warn("暂时无法读取这项资源。请先核对对象和库存。");
    }
  }, [g, subject]);
  useLayoutEffect(() => {
    if (!live) pending.current?.abort();
  }, [live]);
  useLayoutEffect(() => {
    if (main.current) {
      main.current.closest(".island-sheet")?.scrollTo(0, 0);
      main.current.focus({ preventScroll: true });
    }
  }, [mode, snapshot]);
  if (mode === "saved" && goal && edit)
    return <Saved g={g} origin={goal.origin} edit={edit} close={close} />;
  if (!snapshot || (!live && !stepping))
    return (
      <p role="status" className="resource-alert">
        {error || "这份记录已过期。请关闭后重新选择资源。"}
      </p>
    );
  const reading = snapshot;
  const ready = reading.samples.length >= 3;
  const deadline = goal?.due ?? reading.minute + 10;
  const left = deadline - reading.minute;
  const span = Math.min(3, goal ? left : 3);
  const arrived = goal && left <= 0;
  const remote = analysisEnabled && globalThis.isSecureContext;
  const enough = ready && left > 0;
  async function advance(minutes: number) {
    const handle = active.current;
    if (!handle || !handle.current(reading) || pending.current || stepping) return;
    step(true);
    warn("");
    notify("");
    try {
      await g.stepForReading(reading, minutes);
      if (active.current !== handle) return;
      const next = handle.snapshot();
      if (next.minute === reading.minute) {
        warn("小岛暂时无法推进，请稍后再试。");
        return;
      }
      change("read");
      if (report) notify("读数已更新，上次分析已过期。");
      publish(undefined);
      setSnapshot(next);
    } catch {
      warn("观察已中断，请关闭后重新选择。");
    } finally {
      step(false);
    }
  }
  async function request() {
    const handle = active.current;
    if (!remote || !enough || !handle?.current(reading) || pending.current || stepping) return;
    const task = new AbortController();
    pending.current = task;
    wait(true);
    warn("");
    notify("");
    try {
      const answer = await analyzeOnce(handle.snapshot(), deadline, task.signal);
      if (
        pending.current === task &&
        active.current === handle &&
        handle.current(answer.asOf) &&
        !task.signal.aborted
      ) {
        change("read");
        publish(answer);
      }
    } catch {
      if (pending.current === task && !task.signal.aborted)
        warn("未能核对分析结果。本机记录仍在，可以重试。");
    } finally {
      if (pending.current === task) {
        pending.current = undefined;
        wait(false);
      }
    }
  }
  function cancel() {
    pending.current?.abort();
    pending.current = undefined;
    wait(false);
    notify("已停止等待，不会再显示这次回复。");
  }
  const forecast = report?.prediction.kind === "forecast" ? report.prediction : undefined;
  const gap = goal && forecast?.until === goal.due ? shortfall(goal.item, forecast.estimate) : undefined;
  const value = reading.samples.at(-1)!.value;
  const { cause, reason, detail } = records(g, reading, report);
  const cooling =
    !!edit &&
    ready &&
    !arrived &&
    subject.metric === "freshness" &&
    g.w.circuit?.loads.some((l) => l.target === subject.id && l.field === "chilled");
  const quick = cooling && goal && left <= windowMinutes && !g.w.laws.some((l) => l.on);
  const estimate = remote && enough && !report;
  const until = when(reading.minute, Math.min(reading.minute + 30, deadline));
  const customize = () => {
    close();
    edit?.open();
  };
  if (mode === "trial" && quick && goal && edit)
    return (
      <div ref={main} tabIndex={-1} className="resource-stage">
        <CoolingPreview
          g={g}
          target={subject.id}
          due={goal.due}
          customize={customize}
          back={() => change("read")}
          commit={(plan) => {
            edit.commit(plan);
            change("saved");
          }}
        />
      </div>
    );
  if (mode === "permission" && estimate)
    return (
      <div ref={main} tabIndex={-1} className="resource-layout resource-stage">
        <strong className="resource-head">
          <ShieldCheck size={19} /> 仅分析这一次
        </strong>
        <p>向本站发送这项资源的读数、时间、临时编号和相关回执，估计到 {until} 的变化。</p>
        <p>不发送目标值、名称、对话或录音。</p>
        {error && <p role="alert">{error}</p>}
        {note && <p role="status">{note}</p>}
        {waiting ? (
          <Button wide onClick={cancel}>
            停止等待
          </Button>
        ) : (
          <>
            <Button wide onClick={() => void request()}>
              {error ? "同意并重新分析" : "同意并分析一次"}
            </Button>
            <Button
              variant="pale"
              className="resource-link"
              onClick={() => {
                change("read");
                warn("");
                notify("");
              }}
            >
              返回观察
            </Button>
          </>
        )}
      </div>
    );
  const advanceButton = (n: number, primary: boolean) => (
    <Button
      wide={primary}
      className={primary ? "" : "resource-link"}
      variant={primary ? "primary" : "pale"}
      disabled={stepping || waiting}
      onClick={() => void advance(n)}
    >
      {stepping && primary ? "正在观察…" : (primary ? "观察 " : "走 ") + n + " 分钟"}
    </Button>
  );
  return (
    <div ref={main} tabIndex={-1} className="resource-layout resource-stage">
      <div className="resource-reading">
        <div className="resource-values" aria-live="polite">
          <div>
            <span>{clock(reading.minute)} · 实测</span>
            <b>{amount(value, unit)}</b>
          </div>
          {forecast && (
            <div className="resource-forecast">
              <span>{when(reading.minute, forecast.until)} · 预计</span>
              <b>{amount(forecast.estimate, unit)}</b>
            </div>
          )}
        </div>
        {goal && (
          <div className="resource-goal">
            <span>
              {when(reading.minute, goal.due)} 目标 {goal.label}
            </span>
            {gap && <strong>预计{gap}</strong>}
            {forecast?.until === goal.due && !gap && (
              <strong data-met="true">
                <Check size={15} />
                预计符合
              </strong>
            )}
          </div>
        )}
      </div>
      {cause && (
        <div className="resource-cause">
          {reason && <strong>{reason}</strong>}
          <span>{cause}</span>
        </div>
      )}
      {report && (
        <div className="resource-answer" role="status">
          {!forecast && <p>暂时无法估算走势。</p>}
          {forecast && forecast.until < deadline && (
            <p>只能估计到 {when(reading.minute, forecast.until)}。</p>
          )}
          {report.explanation.kind === "insufficient" && cause !== "记录不足，暂时无法确认原因。" && (
            <p>记录不足，暂时无法确认原因。</p>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      <div className="resource-actions">
        {arrived ? (
          <Button wide onClick={close}>
            已到目标时刻，查看结果
          </Button>
        ) : cooling ? (
          <Button wide disabled={stepping} onClick={quick ? () => change("trial") : customize}>
            {quick ? "试试优先冷藏" : "预演照明和冷藏法则"} <ArrowRight size={16} />
          </Button>
        ) : (
          <>
            <small>推进岛上时间，观察后自动暂停。</small>
            {advanceButton(span, true)}
          </>
        )}
        {estimate && (
          <Button
            variant="pale"
            className="resource-link"
            disabled={stepping}
            onClick={() => {
              warn("");
              notify("");
              change("permission");
            }}
          >
            预测 {until} 的变化
          </Button>
        )}
      </div>
      {!arrived && !cooling && span > 1 && !ready && (
        <div className="resource-links">{advanceButton(1, false)}</div>
      )}
      {detail && (
        <details key={reading.minute} className="resource-more">
          <summary>{cooling ? "更多操作与记录" : "查看走势与记录"}</summary>
          {!arrived && ready && (cooling || span > 1) && (
            <div className="resource-links">
              {cooling && advanceButton(span, false)}
              {span > 1 && advanceButton(1, false)}
            </div>
          )}
          {quick && (
            <Button className="resource-link" variant="pale" disabled={stepping} onClick={customize}>
              去预演照明和冷藏法则
            </Button>
          )}
          <Graph window={reading} unit={unit} report={report} />
          {report && forecast && <p>按这段时间的变化速度估算，实际结果可能不同。</p>}
          {report && report.explanation.kind !== "insufficient" && <p>{report.suggestion.text}</p>}
          {detail}
        </details>
      )}
    </div>
  );
}
