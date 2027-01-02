import type { AnalysisRequest, ResourceAnalysis } from "../contracts/resource-analysis";
import type { ResourceWindow } from "../contracts/resource-window";

// Builds opt in explicitly. A location parameter or link cannot enable a service.
export const analysisEnabled = import.meta.env.VITE_RESOURCE_ANALYSIS === "v1";

// Keep the wire allowlist separate from the evolving local record.
const requestFields = [
  "version",
  "requestId",
  "observation",
  "horizon",
  "deadline",
  "worldRef",
  "branchRef",
  "revision",
  "serial",
  "minute",
  "metric",
  "unit",
  "validThrough",
  "samples",
  "value",
  "evidence",
  "through",
  "root",
  "complete",
  "events",
  "no",
  "actor",
  "source",
  "basis",
  "parents",
  "change",
  "before",
  "after",
  "allocation",
  "channel",
  "reason",
  "requested",
  "received",
  "supply",
  "priority",
];

const fields = (value: unknown, keys: string): value is Record<string, unknown> => {
  const names = keys.split(" ");
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((k) => Object.hasOwn(value, k))
  );
};
const same = (value: unknown, expected: Record<string, unknown>) =>
  fields(value, Object.keys(expected).join(" ")) &&
  Object.entries(expected).every(([k, v]) => value[k] === v);
function reason(value: unknown): value is { kind: unknown; code: string; evidence: unknown[] } {
  return (
    fields(value, "kind code evidence") &&
    typeof value.code === "string" &&
    /^[a-z][a-z-]{0,47}$/.test(value.code) &&
    Array.isArray(value.evidence)
  );
}
function gap(value: unknown) {
  return reason(value) && value.kind === "insufficient" && value.evidence.length === 0;
}

export function checkedAnalysis(data: unknown, q: AnalysisRequest): ResourceAnalysis | undefined {
  const { observation: w, deadline, horizon } = q;
  const { worldRef, branchRef, revision, serial, minute, metric, unit, evidence, samples } = w;
  const first = samples[0],
    last = samples.at(-1)!;
  if (
    !fields(data, "version kind requestId asOf facts explanation prediction suggestion") ||
    data.version !== 1 ||
    data.kind !== "analysis" ||
    data.requestId !== q.requestId ||
    !same(data.asOf, {
      worldRef,
      branchRef,
      revision,
      serial,
      minute,
      through: evidence.through,
      deadline,
      horizon,
    }) ||
    !same(data.facts, {
      kind: "observation",
      metric,
      unit,
      from: first.minute,
      before: first.value,
      value: last.value,
    })
  )
    return;
  const { explanation: x, prediction: p, suggestion: s } = data;
  if (!gap(x)) {
    if (
      !reason(x) ||
      x.kind !== "inference" ||
      !evidence.complete ||
      !evidence.root ||
      !x.evidence.includes(evidence.root) ||
      x.evidence.length > evidence.events.length ||
      new Set(x.evidence).size !== x.evidence.length ||
      !x.evidence.every((n: unknown) =>
        evidence.events.some((e) => e.no === n && e.no <= evidence.through),
      )
    )
      return;
  }
  if (!gap(p)) {
    if (
      !fields(p, "kind condition from until estimate risk") ||
      p.kind !== "forecast" ||
      p.condition !== "recent-net-rate-continues" ||
      p.from !== minute ||
      typeof p.until !== "number" ||
      !Number.isSafeInteger(p.until) ||
      p.until <= minute ||
      p.until > Math.min(deadline, minute + horizon, w.validThrough ?? deadline) ||
      typeof p.estimate !== "number" ||
      !Number.isFinite(p.estimate) ||
      p.estimate < 0 ||
      p.estimate > (metric === "freshness" ? 100 : Number.MAX_SAFE_INTEGER) ||
      !["settings-changing", "deadline-outside-window", "empty", "no-threshold"].some(
        (reason) => reason === p.risk,
      )
    )
      return;
  }
  if (
    !fields(s, "kind text") ||
    s.kind !== "suggestion" ||
    typeof s.text !== "string" ||
    !s.text.trim() ||
    s.text.length > 280 ||
    /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(s.text)
  )
    return;
  return data as ResourceAnalysis;
}

async function read(r: Response, signal: AbortSignal) {
  if (
    !r.ok ||
    !r.body ||
    r.redirected ||
    !/^application\/json(?:;|$)/i.test(r.headers.get("content-type") ?? "")
  ) {
    void r.body?.cancel().catch(() => {});
    throw Error("分析服务暂不可用，本机记录仍可查看。");
  }
  const reader = r.body.getReader(),
    decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "",
    bytes = 0;
  const stop = () => void reader.cancel().catch(() => {});
  signal.addEventListener("abort", stop, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 16384) throw Error("分析结果过长。");
      text += decoder.decode(value, { stream: true });
    }
    signal.throwIfAborted();
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
  }
}

// Only a positive action in the observation sheet may call this operation.
// Pass a fresh engine snapshot, never a goal or a caller-provided world.
export async function analyzeOnce(w: ResourceWindow, deadline: number, cancel: AbortSignal) {
  if (
    !analysisEnabled ||
    !globalThis.isSecureContext ||
    cancel.aborted ||
    !Number.isSafeInteger(deadline) ||
    deadline <= w.minute ||
    deadline - w.minute > 2880 ||
    w.samples.length < 3
  )
    throw Error("当前不可分析。");
  const q: AnalysisRequest = {
    version: 1,
    requestId: crypto.randomUUID(),
    observation: w,
    deadline,
    horizon: Math.min(30, deadline - w.minute),
  };
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(5000)]);
  const response = await fetch("/api/world-insights/v1", {
    method: "POST",
    mode: "same-origin",
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json", "X-Island-Insights": "once" },
    signal,
    body: JSON.stringify(q, requestFields),
  });
  const data = checkedAnalysis(await read(response, signal), q);
  signal.throwIfAborted();
  if (!data) throw Error("分析结果与本机读数不符。");
  return data;
}
