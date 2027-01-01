import entries from "./catalog";
import { spot } from "../engine/library";
import type { Species, Work, World, Library } from "../engine/types";

const previews = import.meta.glob<string>("./images/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
export function picture(slug: string) {
  return previews["./images/" + slug + ".webp"];
}

// A public design is instantiated only on demand. Keep the original personal keys independent.
export const collection = entries.map((item) => ({
  ...item,
  kind: "island_" + item.slug + "_v1",
  desc: item.en + " · " + item.title,
}));
export type Design = (typeof collection)[number];
export const designs = new Map(collection.map((item) => [item.kind, item]));
export function design(slug: string) {
  const found = collection.find((item) => item.slug === slug);
  if (!found) throw Error("找不到内置造型。");
  return found;
}

export async function loadDesigns(items: Design[]): Promise<Species[]> {
  const { models } = await import("./sources").catch(() => {
    throw Error("造物库资源未加载。请检查网络，刷新页面后再试。");
  });
  return items.map(({ slug, group, ...spec }) => {
    const source = models["./models/" + slug + ".js"];
    if (!source) throw Error("内置造型缺失，请重新构建游戏。");
    return { ...spec, source };
  });
}

// Never persist unused designs or include them in a player's export / model context.
export async function installDesigns(work: Work, library: Library, world: World) {
  const pending = new Set<Design>();
  for (const op of work.ops) {
    if (op.op !== "create" || !op.kind) continue;
    const item = designs.get(op.kind);
    if (!item) continue;
    pending.add(item);
    if (
      op.x == null &&
      op.z == null &&
      world.mode === "island" &&
      ["swimmer", "crocodile", "shark", "splash", "falls"].includes(item.slug)
    ) {
      const point = spot(world, library, item.radius, undefined, true);
      Object.assign(op, point);
    }
  }
  if (!pending.size) return;
  const loaded = await loadDesigns([...pending]);
  for (const item of loaded) {
    const existing = library[item.kind];
    if (existing && existing.source !== item.source) throw Error("已有同名的不同造型，原作品已保留。");
    if (!existing && !work.species.some((s) => s.kind === item.kind)) work.species.push(item);
  }
}
