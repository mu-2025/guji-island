import { type World, type Work, type Snapshot, one, visual } from "../engine/types";
import { getTake, uuid } from "../engine/storage";
export type Line = World["archive"][number];
export type Take = {
  key: string;
  before: World;
  after: World;
  targets: string[];
  rules: string[];
  progress: [number, number][];
  legacy?: boolean;
  // Local receipt provenance only. Never exported or reconstructed on import.
  roofOn?: string;
};
// The database clones this payload atomically with the existing undo checkpoint.
// Neither conversation history nor microphone samples are copied into a take.
const scene = (w: World): World => ({ ...w, name: "", history: [], archive: [], operations: undefined });
export function remember(before: World, after: World, work: Work, targets: string[], book?: string): Take | undefined {
  const line = after.archive.at(-1);
  if (!line || work.origin === "control" || !work.origin || (!work.ops.length && !work.laws.length))
    return;
  const key = uuid();
  line.take = key;
  const rules = [
    ...work.laws.map((x) => x.id),
    ...work.ops.flatMap((o) => (o.op === "signal" && o.id ? [o.id] : [])),
  ];
  return {
    key,
    ...(book && work.paint === true && work.origin === "typed" && !work.laws.length &&
       work.ops.length === 1 && line.status === "completed" ? { roofOn: book } : {}),
    before: scene(before),
    after: scene(after),
    targets,
    rules: [...new Set(rules)],
    progress: work.progress || [],
  };
}
function record(w: World, line: Line) {
  return w.history.findLast(
    (t) =>
      t.source === "player" &&
      !t.operation &&
      t.time === line.time &&
      t.why &&
      line.request.startsWith(t.why),
  );
}
const label = (line: Line) => "之前 · " + line.request.slice(0, 70);
export function available(w: World, pins: Snapshot[], line: Line) {
  if (line.replyOnly || line.origin === "control") return false;
  if (line.take) return true;
  const t = record(w, line);
  if (t?.rule && w.laws.some((l) => l.id === t.rule && l.created === line.time)) return true;
  if (t?.actors.some((id) => id !== "guji" && one(w, id)?.born === line.time)) return true;
  return pins.some((p) => p.label === label(line) && p.time <= line.time);
}
export async function recall(w: World, pins: Snapshot[], line: Line): Promise<Take> {
  if (line.take) {
    const saved = await getTake(line.take);
    if (saved) return saved;
  }
  // Older versions only had checkpoints. Match the turn to the closest following
  // checkpoint, never replay an old request against a model or apply it to live state.
  const order = [...pins].sort((a, b) => a.saved - b.saved);
  const pin = order.findLast((p) => p.label === label(line) && p.time <= line.time);
  const t = record(w, line);
  const end = order.find(
    (p) =>
      (!pin || p.saved > pin.saved) &&
      p.world.archive.some(
        (a) => a.time === line.time && a.request === line.request && a.answer === line.answer,
      ),
  );
  const result = end?.world ?? w;
  const event = record(result, line) || t;
  let after = structuredClone(scene(result));
  const before = structuredClone(scene(pin?.world || result));
  const targets = event?.actors.slice() || [];
  const rules = after.laws
    .filter(
      (l) => l.created === line.time && (l.id === event?.rule || line.request.startsWith(l.request)),
    )
    .map((l) => l.id);
  if (!targets.length && pin)
    for (const e of after.entities) {
      const old = one(before, e.id);
      if ((!old && e.born === line.time) || (old && visual(old) !== visual(e))) targets.push(e.id);
    }
  if (!pin) {
    if (!rules.length && !targets.some((id) => id !== "guji" && one(after, id)?.born === line.time))
      throw Error("这次对话的早期存档不足，无法还原创作前的画面。");
    after.entities = after.entities.filter((e) => e.id === "guji" || e.born <= line.time);
    after.laws = after.laws.filter((l) => l.created <= line.time);
    before.entities = after.entities.filter(
      (e) => e.id === "guji" || !targets.includes(e.id) || e.born !== line.time,
    );
    before.laws = after.laws.filter((l) => !rules.includes(l.id));
  } else {
    // Keep actions which happened afterwards out of the reconstructed scene.
    if (!event && !end) throw Error("缺少创作完成时的存档。");
    after.entities = after.entities.filter((e) => one(before, e.id) || targets.includes(e.id));
    after.laws = after.laws.filter(
      (l) => before.laws.some((p) => p.id === l.id) || rules.includes(l.id),
    );
  }
  after.minute = line.time;
  if (!pin) before.minute = line.time;
  if (event?.actors.some((id) => !one(after, id) && !one(before, id)))
    throw Error("部分造物已没有对应存档，无法完整还原。");
  return { key: "legacy", legacy: true, before, after, targets, rules, progress: [] };
}
