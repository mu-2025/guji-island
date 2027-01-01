import { huntLimit } from "../engine/living/hunt";
import { lawVM } from "../bridge/law-vm";
import { boot } from "../bridge/quick";
import { advance, jobs } from "../engine/rules";
import { distance, type Library, one, size, sky } from "../engine/types";
import type { Take } from "./memory";
import type { Frame, Path } from "./path";
// Each replay uses a fresh worker. Observe a failed boot even before the first message.
const ready = boot.then(lawVM).catch(() => undefined);
self.onmessage = async ({ data }: { data: { take: Take; lib: Library } }) => {
  const { take, lib } = data;
  const vm = await ready;
  if (!vm) {
    self.postMessage({ unavailable: true });
    return;
  }
  try {
    const w = take.after;
    const travel: Record<string, number> = {};
    const sample = (): Frame => ({
      minute: w.minute,
      entities: structuredClone(w.entities),
      env: sky(w),
      travel: { ...travel },
    });
    let first = -1;
    const frames: Frame[] = [sample()],
      pending: Frame[] = [];
    const touched = new Set<string>();
    const affects = take.rules.length > 0;
    const hunting = take.targets.filter((id) => one(w, id)?.hunt);
    const max = affects ? 1440 : hunting.length ? huntLimit + 2 : 24;
    let fault: string | undefined;
    for (let step = 0; step < max; step++) {
      const origin = new Map(w.entities.map((e) => [e.id, { x: e.x, z: e.z }]));
      const reports = vm.run(jobs(w));
      const events = reports.filter((r) => take.rules.includes(r.id));
      advance(w, lib, reports);
      const broken = w.laws.find((l) => l.warning && take.rules.includes(l.id));
      if (broken) {
        fault = broken.warning;
        break;
      }
      for (const e of w.entities) {
        const p = origin.get(e.id);
        if (!p) continue;
        const d = distance(p, e);
        if (d > 0 && d < 2.5) travel[e.id] = (travel[e.id] || 0) + d / size(e);
      }
      const effects = events.flatMap((r) => r.effects);
      for (const eff of effects) if (eff.id && one(w, eff.id)) touched.add(eff.id);
      if (effects.some((e) => e.op === "spawn"))
        for (const e of w.entities) if (!origin.has(e.id)) touched.add(e.id);
      if (first < 0 && effects.length) first = step;
      if (affects && first < 0) {
        pending.push(sample());
        if (pending.length > 7) pending.shift();
        if (step < 23) frames.push(pending.at(-1)!);
        continue;
      }
      if (first === step && step > 23) frames.splice(0, frames.length, ...pending);
      frames.push(sample());
      if (hunting.length && !affects && step >= 23 && hunting.every((id) => !one(w, id)?.hunt)) break;
      if (first >= 0 && step - first >= 95) break;
    }
    const result: Path = {
      frames,
      targets: [...touched],
      start: frames[0].minute - take.after.minute,
      fired: first >= 0,
      fault,
    };
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : "无法读取这段法则。" });
  } finally {
    vm.close();
  }
};
