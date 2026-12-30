import { blueprint, type Blueprint } from "./blueprint";
import type { Change, Data, Species } from "../types";
import { clean } from "../properties";
import partsFactory from "./parts.js?raw";

export type Plan = "fins" | "wings";
export function mobileDesign(plan: Plan): Species {
  const swim = plan === "fins";
  return blueprint({
    kind: swim ? "island_shoal_v1" : "island_flock_v1",
    en: swim ? "Sunlit minnow" : "Sky swallow",
    title: swim ? "金鳍小鱼" : "蓝翼飞燕",
    aliases: swim
      ? ["fish", "minnow", "little fish", "small fish"]
      : ["bird", "swallow", "little bird", "small bird"],
    template: "animal",
    anatomy: { plan },
  });
}

// Narrow compatibility for older replies that omit the body plan. A habitat
// alone doesn't imply a silhouette (a turtle and a fish share the same sea).
export function familiarPlan(en: string, title: string): Plan | undefined {
  const name = clean(en, 64).toLowerCase().replaceAll("-", " ");
  if (
    /^(?:a |small |little |tiny |tropical |reef |colorful |golden |silver |school of |shoal of )*(?:fish|minnows?)(?: school| shoal)?$/.test(
      name,
    ) ||
    /^(?:小|热带|彩色|金鳍|银色)?鱼群?$/.test(title)
  )
    return "fins";
  if (
    /^(?:a |small |little |tiny |colorful |flock of )*(?:birds?|swallows?)(?: flock)?$/.test(name) ||
    /^(?:小|飞|蓝色)?鸟群?$/.test(title)
  )
    return "wings";
}

export function compileBlueprint(b: Blueprint, ops: Change[]): Species {
  if (b?.template !== "animal") return blueprint(b);
  const creates = ops.filter((op) => op?.op === "create" && op.kind === b.kind);
  const plan = b.anatomy?.plan ?? (!b.parts?.length ? familiarPlan(b.en, b.title) : undefined);
  const spec = blueprint(plan ? { ...b, anatomy: { ...b.anatomy, plan } } : b);
  for (const op of creates) {
    const d = { ...spec.defaults, ...op.data };
    if (plan === "fins" || plan === "wings") {
      if (d.habitat !== spec.defaults.habitat || d.locomotion !== spec.defaults.locomotion)
        throw Error("造型和移动方式不匹配，请说明它在哪里、怎样活动。");
      op.role = "object";
      if (op.data?.autonomy) op.data.autonomy = false;
    } else if (!b.parts?.length && (d.habitat === "water" || d.habitat === "air")) {
      // Do not give a creature outside the walking grid a land brain. The
      // independent probe will request bespoke geometry for the missing rig.
      op.role = "object";
      op.data = { ...op.data, autonomy: false, locomotion: d.habitat === "water" ? "swim" : "fly" };
      if (d.habitat === "air" && d.y == null) op.data.y = 3.2;
    }
  }
  return spec;
}

export function misplacedBody(spec: Species, d: Data) {
  if (!spec.desc?.startsWith("Blueprint v1 · animal ·") || !spec.source?.endsWith(partsFactory)) return;
  if (d.habitat === "water") return "water";
  if (d.habitat === "air") return "air";
}
