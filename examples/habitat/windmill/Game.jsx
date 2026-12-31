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
} from "lucide-react";
import { clock, num, one } from "../../../src/engine/types";
import { startNight, adjust, stepNight, readings, dusk, length } from "./scenario";
import { NightScene } from "./Landscape";
import "./game.css";

import { Bill, Switchboard } from "./Switchboard";

function initial() {
  return { night: startNight(), records: [], angle: 0 };
}

export function NightGame({ exit }) {
  const [{ night, records, angle }, setRound] = useState(initial);
  const [speed, setSpeed] = useState(1);
  const [running, run] = useState(false);
  const [draft, setDraft] = useState(null);
  const dialog = useRef(null);
  const { arrived, distance, fresh, elapsed } = readings(night);
  const finished = elapsed >= length;
  const w = night.world;
  function step() {
    setRound((current) => {
      if (readings(current.night).elapsed >= length) return current;
      const { next, record } = stepNight(current.night);
      return {
        night: next,
        records: [...current.records, record],
        angle: current.angle + num(one(next.world, "mill"), "rotorSpeed") * 120,
      };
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
    setRound((current) => ({ ...current, night: adjust(current.night, draft) }));
    setDraft(null);
  };
  const latest = records.at(-1);
  return (
    <main className="night">
      <header>
        <div className="night-heading">
          <h1>
            <MoonStar />
            无风之夜
          </h1>
          <p>风不够用了，你想先保住什么？</p>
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
          <button onClick={exit}>
            <ArrowLeft />
            实验场
          </button>
        </div>
      </header>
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
              {latest ? ["停风", "微风", "强风"][latest.bill.supply] : "入夜"}
            </span>
          </div>
          <div className="night-stats">
            <div>
              <Footprints />
              <span>小熊</span>
              <b>{arrived ? clock(arrived) + " 到家" : "距家 " + Number(distance.toFixed(1)) + " 格"}</b>
            </div>
            <div>
              <Fish />
              <span>鲜鱼</span>
              <b>{fresh ? "鲜度 " + fresh + "%" : "已变质 · 0%"}</b>
            </div>
          </div>
          <progress aria-label="夜晚进度" max={length} value={elapsed} />
          <div className="night-tools">
            <button className="primary" disabled={finished || !!draft} onClick={() => run(!running)}>
              {running && !finished ? <Pause /> : <Play />}
              {finished ? "这一晚结束了" : running ? "暂停" : !elapsed ? "开始这一晚" : "继续"}
            </button>
            <button
              disabled={finished || !!draft}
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
        <Switchboard {...{ night, finished, draft, propose, commit }} cancel={() => setDraft(null)} />
        <section className="night-book">
          <h2>
            <Clock3 />
            每分钟的账单
          </h2>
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
              </details>
            ))}
        </section>
      </div>
      <dialog ref={dialog} aria-label="重置这一晚">
        <h2>从 {clock(dusk)} 重新开始？</h2>
        <p>本轮的接线、优先级和账单将清空。</p>
        <div className="buttons">
          <button autoFocus onClick={() => dialog.current.close()}>
            取消
          </button>
          <button
            className="primary"
            onClick={() => {
              setRound(initial());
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
