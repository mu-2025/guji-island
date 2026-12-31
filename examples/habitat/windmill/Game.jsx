import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Fish,
  Footprints,
  MoonStar,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Wind,
  Clock3,
  BookOpen,
  GitBranch,
  ChevronRight,
  Target,
  Trophy,
} from "lucide-react";
import { clock, sky } from "../../../src/engine/types";
import { RelationWorkshop } from "../../../src/ui/RelationWorkshop";
import { adjust, readings, dusk, length, stepNight } from "./scenario";
import { NightScene } from "./Landscape";
import "./game.css";

import { Bill, Switchboard } from "./Switchboard";

import { initial, confirmChange, play } from "./retry";
import { Review, Journal } from "./Review";
import { goals, score } from "./objectives";

export function NightGame({ exit, playtest = false }) {
  const freshRound = () => initial(playtest ? "playtest" : "sandbox");
  const [round, setRound] = useState(freshRound);
  const [choice, choose] = useState(0);
  const { night, records, angle } = round;
  const [editing, edit] = useState(false);
  const [review, show] = useState(null);
  const [journal, manage] = useState(false);
  const [error, report] = useState("");
  const [speed, setSpeed] = useState(1);
  const [running, run] = useState(false);
  const [draft, setDraft] = useState(null);
  const dialog = useRef(null);
  const { arrived, distance, fresh, elapsed } = readings(night);
  const finished = elapsed >= length;
  const w = night.world;
  const target = playtest && score(round, choice);
  const locked = target && target.goal.automatic && elapsed > 0;
  const needsRule = target && !elapsed && !target.ready;
  function step() {
    setRound((current) => {
      if (readings(current.night).elapsed >= length) return current;
      return play(current);
    });
  }
  useEffect(() => {
    if (!running || finished || draft) return;
    const id = setInterval(() => {
      if (!document.hidden) step();
    }, 1100 / speed);
    return () => clearInterval(id);
  }, [running, speed, finished, draft]);
  const propose = (change) => {
    run(false);
    const trial = adjust(night, change);
    const same =
      trial.wind === night.wind && JSON.stringify(trial.world.circuit) === JSON.stringify(w.circuit);
    setDraft(same ? null : change);
  };
  const commit = () => {
    try {
      setRound(confirmChange(round, draft));
      report("");
    } catch (e) {
      report(e.message);
    }
    setDraft(null);
  };
  function inspect(index) {
    run(false);
    show({ index });
  }
  function approve(change) {
    setRound(confirmChange(round, change));
    report("");
  }
  const latest = records.at(-1);
  const wind = sky(w).wind;
  const loss = records.findLastIndex((r) => r.lost > 0);
  return (
    <main className="night">
      <header>
        <div className="night-heading">
          <h1>
            <MoonStar />
            无风之夜
          </h1>
          <p>{playtest ? "电不够时，路灯和冷藏箱只能选一个。" : "风不够用了，你想先保住什么？"}</p>
        </div>
        <div className="buttons">
          <button
            onClick={() => {
              run(false);
              dialog.current.showModal();
            }}
          >
            <RotateCcw />
            重置
          </button>
          <button
            disabled={!!draft}
            onClick={() => {
              run(false);
              manage(true);
            }}
          >
            <BookOpen />
            记录
          </button>
          {exit && (
            <button onClick={exit}>
              <ArrowLeft />
              实验场
            </button>
          )}
        </div>
      </header>
      {target && (
        <div
          className="evening-goal"
          data-result={finished ? (target.passed ? "pass" : "miss") : "playing"}
        >
          <div className="goal-select">
            <label htmlFor="evening-level">{target.passed ? <Trophy /> : <Target />}今晚的目标</label>
            <select
              id="evening-level"
              value={choice}
              aria-label="选择挑战"
              disabled={elapsed > 0 || running || !!draft}
              onChange={(ev) => choose(+ev.target.value)}
            >
              {goals.map((g, i) => (
                <option key={g.name} value={i}>
                  {i + 1} · {g.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <b>
              {finished ? (target.passed ? "挑战成功 · " : "还差一点 · ") : ""}
              {target.target}
            </b>
            <p>
              {target.feedback}
              {target.goal.automatic && !elapsed && target.ready ? " 已准备好，开始后由法则接管。" : ""}
            </p>
          </div>
        </div>
      )}
      <div className="night-layout">
        <section className="night-stage">
          <div className="night-picture">
            <NightScene night={night} angle={angle} />
            <div className="night-clock">
              <Clock3 />
              {clock(w.minute)}
              <span>
                {elapsed} / {length} 分钟
              </span>
            </div>
            <span className="night-wind">
              <Wind />
              {latest ? (wind <= 0 ? "停风" : wind < 2 / 3 ? "微风" : "强风") : "入夜"}
            </span>
          </div>
          <div className="night-stats">
            <div>
              <Footprints />
              <span>小熊</span>
              <b>{arrived ? clock(arrived) + " 到家" : "距家 " + Number(distance.toFixed(1)) + " 格"}</b>
            </div>
            <button
              className="fish-report"
              aria-label="查看鲜度变化"
              disabled={!latest || !!draft}
              onClick={() => inspect(loss >= 0 ? loss : records.length - 1)}
            >
              <Fish />
              <span>鲜鱼</span>
              <b>{fresh ? "鲜度 " + fresh + "%" : "已变质 · 0%"}</b>
              {latest && <ChevronRight />}
            </button>
          </div>
          <progress aria-label="夜晚进度" max={length} value={elapsed} />
          <div className="night-tools">
            <button
              className="primary"
              disabled={finished || !!draft || needsRule}
              onClick={() => run(!running)}
            >
              {running && !finished ? <Pause /> : <Play />}
              {finished ? "这一晚结束了" : running ? "暂停" : !elapsed ? "开始这一晚" : "继续"}
            </button>
            <button
              disabled={finished || !!draft || needsRule}
              onClick={() => {
                run(false);
                step();
              }}
            >
              <StepForward />走 1 分钟
            </button>
            <select
              aria-label="播放速度"
              disabled={finished}
              value={speed}
              onChange={(e) => setSpeed(+e.target.value)}
            >
              {[1, 2, 4, 8].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </div>
        </section>
        <Switchboard
          playtest={playtest}
          locked={locked}
          edit={() => {
            run(false);
            edit(true);
          }}
          {...{ night, finished, draft, propose, commit }}
          cancel={() => setDraft(null)}
        />
        <section className="night-book">
          <h2>
            <Clock3 />
            每分钟的账单
          </h2>
          {error && <p role="alert">{error}</p>}
          {!latest && <p>开始或走 1 分钟，就能在这里看到实际用电和变化。</p>}
          {records
            .slice()
            .reverse()
            .map((r, i) => (
              <details key={r.bill.minute} open={i === 0}>
                <summary>
                  {clock(r.bill.minute)} – {clock(r.bill.minute + 1)}
                  <span>
                    前进 {Number(r.moved.toFixed(1))} 格 · 鲜度 {r.lost ? "−" + r.lost + "%" : "不变"}
                  </span>
                </summary>
                <Bill bill={r.bill} />
                {r.rules.map((p) => (
                  <p key={p.id}>
                    {p.name} · {p.id} · {p.result}
                  </p>
                ))}
                <button
                  className="wind-why"
                  disabled={!!draft}
                  onClick={() => inspect(r.bill.minute - dusk)}
                >
                  <GitBranch />
                  {r.lost ? "为什么鲜度下降？" : "查看原因"} · 从这里重试
                </button>
              </details>
            ))}
        </section>
      </div>
      {editing && (
        <RelationWorkshop
          world={w}
          guided={playtest}
          until={dusk + length}
          close={() => edit(false)}
          commit={(plan) => approve({ op: "relation", request: plan.request })}
          undo={night.undo?.length ? () => approve({ op: "undo" }) : undefined}
          forecast={(plan) => {
            const before = stepNight(night).record;
            const next = stepNight(adjust(night, { op: "relation", request: plan.request })).record;
            const changed = next.lost !== before.lost || next.moved !== before.moved;
            return (
              <>
                <Bill forecast bill={next.bill} />
                {playtest && (
                  <p className="effect-hint">
                    {changed ? "对比原设置，下一分钟" : "下一分钟和原设置相同。"}
                    小熊
                    {arrived
                      ? "已到家"
                      : changed && next.moved !== before.moved
                        ? "从走 " +
                          Number(before.moved.toFixed(1)) +
                          " 格改为走 " +
                          Number(next.moved.toFixed(1)) +
                          " 格"
                        : "预计走 " + Number(next.moved.toFixed(1)) + " 格"}
                    ， 鲜度
                    {next.lost ? "从 " + fresh + "% 降到 " + next.fresh + "%" : "保持 " + fresh + "%"}
                    。预演不会推进时间或用电。
                  </p>
                )}
              </>
            );
          }}
        />
      )}
      {review && <Review round={round} {...review} close={() => show(null)} />}
      {journal && (
        <Journal
          round={round}
          close={() => manage(false)}
          restore={({ round: prior, comparison }) => {
            manage(false);
            report("");
            setRound(prior);
            if (comparison) show({ index: comparison.left.start - dusk, restored: comparison });
          }}
        />
      )}
      <dialog ref={dialog} aria-label="重置这一晚">
        <h2>从 {clock(dusk)} 重新开始？</h2>
        <p>本轮的接线、法则和账单将重置，手动保存的记录保留。</p>
        <div className="buttons">
          <button autoFocus onClick={() => dialog.current.close()}>
            取消
          </button>
          <button
            className="primary"
            onClick={() => {
              setRound(freshRound());
              report("");
              setDraft(null);
              dialog.current.close();
            }}
          >
            确认重置
          </button>
        </div>
      </dialog>
    </main>
  );
}
