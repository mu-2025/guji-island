import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, Download, GitBranch, Save, X } from "lucide-react";
import { clock } from "../../../src/engine/types";
import { causes } from "../../../src/engine/causes";
import { currentPriority, encode, replay, retry, journalKey, ManualWind } from "./retry";
import { dusk } from "./scenario";
import { NightScene } from "./Landscape";
import { Bill } from "./Switchboard";
import "./review.css";

const policies = [
  ["post.lit", "照明优先"],
  ["catch.chilled", "冷藏优先"],
  [null, "轮换"],
];
const policy = (id) => policies.find(([k]) => k === id)?.[1];
const status = {
  empty: "没有记录",
  missing: "证据不足，前因记录已缺失",
  unknown: "更早的原因未知",
  limit: "已到追溯上限",
  cycle: "证据引用成环，已停止追溯",
};
const source = { player: "玩家", law: "法则", nature: "自然", system: "系统", guji: "咕叽" };

export function Modal({ label, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const element = ref.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={ref} className="wind-review" aria-label={label} onCancel={close}>
      <div className="review-row">
        <h2>{label}</h2>
        <button aria-label="关闭" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function Trail({ frame }) {
  const trail = causes(frame.after.world.history, frame.cause);
  return (
    <>
      <ol className="wind-trail" aria-label="已记录的前因">
        {trail.map(({ entry, kind, depth, no }, i) =>
          entry ? (
            <li key={entry.no}>
              <div>
                <strong>{entry.title}</strong>
                <small>
                  {clock(entry.time)} · {source[entry.source]} #{entry.no}
                </small>
              </div>
              <span>{entry.why}</span>
              {!!entry.parents.length && (
                <small>前因 {entry.parents.map((p) => "#" + p).join("、")}</small>
              )}
              {!entry.parents.length && entry.basis === "observed" && <small>已知起点</small>}
            </li>
          ) : (
            <li key={kind + i} data-depth={depth}>
              {status[kind]} {no ? "#" + no : ""}
            </li>
          ),
        )}
      </ol>
      {frame.rules.map((p) => (
        <p key={p.id}>
          {p.name} · {p.result}
        </p>
      ))}
    </>
  );
}

function delta(value, early, late, unit) {
  if (value == null) return "暂时无法比较";
  return !value ? "相同" : (value < 0 ? early : late) + Math.abs(value) + " " + unit;
}

function Compare({ round, pair }) {
  const { left, right, delta: diff, previous, choice } = pair;
  const [copy, showCopy] = useState(true);
  const [minute, seek] = useState(left.end);
  const records = (copy ? pair.alternate : round).records;
  const frame = records[minute - dusk - 1];
  const scene = minute === left.start ? records[minute - dusk].before : frame.after;
  if (!diff) return <p>起点或结束时刻不同，不能直接比较。</p>;
  return (
    <>
      <p>
        从 {clock(left.start)} 到 {clock(left.end)}，只把「{policy(previous)}」改为「
        {policy(choice.first)}」，其余操作不变。
      </p>
      <table className="wind-results">
        <thead>
          <tr>
            <th>方案</th>
            <th>小熊到家</th>
            <th>结束鲜度</th>
          </tr>
        </thead>
        <tbody>
          {[left, right].map((s, i) => (
            <tr key={i}>
              <th>{i ? "副本" : "原局"}</th>
              <td>{s.arrived == null ? "尚未到家" : clock(s.arrived)}</td>
              <td>{s.fresh == null ? "未记录" : s.fresh + "%"}</td>
            </tr>
          ))}
          <tr>
            <th>副本变化</th>
            <td>{delta(diff.arrival, "早到 ", "晚到 ", "分钟")}</td>
            <td>{delta(diff.freshness, "少 ", "多 ", "个百分点")}</td>
          </tr>
        </tbody>
      </table>
      <div className="review-row">
        <b>回看 {clock(minute)}</b>
        <div className="buttons">
          <button aria-pressed={!copy} onClick={() => showCopy(false)}>
            原局
          </button>
          <button aria-pressed={copy} onClick={() => showCopy(true)}>
            副本
          </button>
        </div>
      </div>
      <NightScene night={scene} angle={frame?.angle ?? 0} />
      <label className="seek-step">
        {clock(left.start)}
        <input
          type="range"
          aria-label="回看分钟"
          min={left.start}
          max={left.end}
          value={minute}
          onChange={(e) => seek(+e.target.value)}
        />
        {clock(left.end)}
      </label>
      {minute === left.start ? <p>共同起点，尚未结算这一分钟。</p> : <Bill bill={frame.bill} />}
    </>
  );
}

const pairKey = (round) => journalKey(round) + "-comparison";
function download(text) {
  const a = document.createElement("a");
  a.download = "windmill.json";
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Review({ round, index, restored, close }) {
  const [at, setAt] = useState(index);
  const [pair, setPair] = useState(restored);
  const [notice, setNotice] = useState("");
  const frame = round.records[at];
  const first = currentPriority(frame.before);
  const [choice, pick] = useState(policies.find(([p]) => p !== first)[0]);
  const busy = round.records.slice(0, at + 1).filter((r) => r.lost > 0).length;
  const go = (i) => {
    setAt(i);
    const before = round.records[i].before;
    pick(policies.find(([p]) => p !== currentPriority(before))[0]);
    setNotice("");
  };
  function compare() {
    try {
      setPair(retry(round, { minute: dusk + at, first: choice }));
      setNotice("");
    } catch (e) {
      setNotice(e.message);
    }
  }
  return (
    <Modal label={pair ? "同一时刻，两种选择" : "这一分钟发生了什么"} close={close}>
      {pair ? (
        <>
          <Compare round={round} pair={pair} />
          <div className="buttons">
            <button
              onClick={() => {
                setPair(null);
                setNotice("");
              }}
            >
              <ChevronLeft />
              放弃副本
            </button>
            <button onClick={() => download(encode(round, pair.choice))}>
              <Download />
              导出对比
            </button>
            <button
              className="primary"
              onClick={() => {
                try {
                  localStorage.setItem(pairKey(round), encode(round, pair.choice));
                  setNotice("已保存在本机的对比栏，原局存档未变。");
                } catch {
                  setNotice("无法写入本机，请用导出对比。");
                }
              }}
            >
              <Save />
              保存对比
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="review-row">
            <label>
              开始于
              <select aria-label="重试时刻" value={at} onChange={(e) => go(+e.target.value)}>
                {round.records.map((r, j) => (
                  <option key={j} value={j}>
                    {clock(r.bill.minute)}
                  </option>
                ))}
              </select>
            </label>
            <small>截至这一步，已有 {busy} 分钟损失鲜度</small>
          </div>
          <div className="review-actions">
            <label>
              把{policy(first)}改为
              <select
                aria-label="副本优先级"
                value={choice ?? ""}
                onChange={(e) => pick(e.target.value || null)}
              >
                {policies
                  .filter(([id]) => id !== first)
                  .map(([id, label]) => (
                    <option key={label} value={id ?? ""}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            <button className="primary" onClick={compare}>
              <GitBranch />
              副本重试
            </button>
          </div>
          <Trail frame={frame} />
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </Modal>
  );
}

export function Journal({ round, restore, close }) {
  const [notice, say] = useState("");
  const [pending, preview] = useState(null);
  const read = (getText) => {
    preview(null);
    try {
      const text = getText();
      if (!text) return say("这里还没有记录。");
      const result = replay(text, round.mode);
      preview(result);
      say("记录到 " + clock(result.round.night.world.minute) + "，确认后会替换当前短局。");
    } catch (error) {
      say(
        error instanceof ManualWind ? error.message : "记录无效、版本不兼容或不可读取，当前短局未变。",
      );
    }
  };
  return (
    <Modal label="短局记录" close={close}>
      <p>只记录这座合成小岛的操作和时间。每栏保留最近一次手动保存的内容，读取时在本机重新演算。</p>
      <div className="journal-options">
        <button
          onClick={() => {
            preview(null);
            try {
              localStorage.setItem(journalKey(round), encode(round));
              say("本轮已保存在本机。");
            } catch {
              say("无法写入本机，请用导出本轮。");
            }
          }}
        >
          保存本轮
        </button>
        <button onClick={() => read(() => localStorage.getItem(journalKey(round)))}>读取本轮</button>
        <button onClick={() => download(encode(round))}>导出本轮</button>
        <button onClick={() => read(() => localStorage.getItem(pairKey(round)))}>读取对比</button>
      </div>
      <label className="journal-file">
        导入短局记录
        <input
          type="file"
          accept=".json"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            e.target.value = "";
            preview(null);
            if (file.size > 65536) return say("文件过大，当前短局未变。");
            try {
              const text = await file.text();
              read(() => text);
            } catch {
              say("文件无法读取，当前短局未变。");
            }
          }}
        />
      </label>
      {notice && <p role="status">{notice}</p>}
      {pending && (
        <div className="buttons">
          <button onClick={close}>取消</button>
          <button className="primary" onClick={() => restore(pending)}>
            确认读取
          </button>
        </div>
      )}
    </Modal>
  );
}
