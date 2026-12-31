import { attr, cap, num, visible, type Entity } from "../types";

// Canonicalise both the producer and the consumer. Unknown labels remain
// valid, including compound names. Never infer an ability from a display name.
const aliases = new Map(
  Object.entries({
    fruits: "fruit",
    berries: "berry",
    vegetables: "vegetable",
    veggies: "vegetable",
    greens: "leaf",
    leaves: "leaf",
    fishes: "fish",
    nuts: "nut",
    seeds: "seed",
    drinking_water: "water",
    drink: "water",
    warmth: "heat",
    home: "shelter",
    水果: "fruit",
    果实: "fruit",
    浆果: "berry",
    坚果: "nut",
    种子: "seed",
    水: "water",
    庇护: "shelter",
    热源: "heat",
  }),
);
const parents = new Map(
  Object.entries({
    apple: "fruit",
    berry: "fruit",
    pear: "fruit",
    peach: "fruit",
    melon: "fruit",
    leaf: "vegetable",
    root: "vegetable",
    carrot: "root",
    nut: "seed",
    grain: "seed",
    fruit: "plant",
    vegetable: "plant",
    seed: "plant",
    nectar: "plant",
    fish: "seafood",
    seafood: "meat",
    meat: "animal",
  }),
);
export function term(raw: string) {
  const name = raw
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (aliases.has(name)) return aliases.get(name)!;
  if (name.endsWith("ies") && name.length > 4) return name.slice(0, -3) + "y";
  if (name.length > 3 && /[^sui]s$/.test(name)) return name.slice(0, -1);
  return name;
}
export function terms(raw: unknown): string[] {
  return typeof raw === "string"
    ? [
        ...new Set(
          raw
            .split(/[,，;|、]/)
            .map(term)
            .filter(Boolean),
        ),
      ].slice(0, 16)
    : [];
}
function categories(specific: string[]) {
  const result = new Set(specific);
  for (const label of result) {
    const parent = parents.get(label);
    if (parent) result.add(parent);
  }
  return [...result].slice(0, 32);
}
// A future crop has the same food labels as the ripe fruit but is not
// spendable yet. Use the same categories for planning and ordinary meals.
export function foodLabels(q: Entity, stock?: "fruit" | "servings") {
  const primary = terms(attr(q, "food"));
  const groups = terms(attr(q, "foodGroups"));
  return categories([
    ...primary,
    term(q.kind),
    ...groups,
    ...(stock === "fruit" && (!primary.length || q.role === "plant") ? ["fruit"] : []),
  ]);
}
export function semanticView(q: Entity) {
  const offered = new Set(terms(attr(q, "provides")));
  for (const capability of q.port?.profile.provides ?? []) offered.add(term(capability));
  // A resource must have real, spendable stock. A descriptive tag is not stock.
  const stock = num(q, "servings") >= 1 ? "servings" : num(q, "fruit") >= 1 ? "fruit" : undefined;
  const edible = !!stock && num(q, "fresh", 100) > 0 && attr(q, "edible") !== false;
  const labels = foodLabels(q, stock);
  if (edible) {
    offered.add("food");
    for (const t of labels) offered.add("food_" + t);
  } else for (const t of offered) if (t === "food" || t.startsWith("food_")) offered.delete(t);
  if (q.kind === "pool" || attr(q, "water")) offered.add("water");
  if (q.role === "shelter") offered.add("shelter");
  if (offered.has("shelter")) offered.add("rest");
  if (attr(q, "heat")) offered.add("heat");
  if (q.role === "walker" || q.role === "companion") offered.add("social");
  if (num(q, "danger") > 0) offered.add("danger");
  if (num(q, "power") > 0) offered.add("power");
  if (!visible(q)) offered.clear();
  return { labels, stock, edible: edible && visible(q), offered };
}
export function offers(e: Entity, capability: string) {
  const k = capability.startsWith("food_") ? "food_" + term(capability.slice(5)) : term(capability);
  return semanticView(e).offered.has(k);
}
export function appetite(e: Entity) {
  const diet = terms(attr(e, "diet")),
    avoid = terms(attr(e, "avoid"));
  const likes = new Map<string, number>();
  for (const [k, value] of Object.entries({ ...e.data, ...e.fx })) {
    if (!k.startsWith("likes_") || !Number.isFinite(+value)) continue;
    const label = term(k.slice(6).replace(/^food_/, ""));
    if (!likes.has(label) || k === "likes_" + label) likes.set(label, cap(+value, 0, 100));
  }
  for (const tag of terms(attr(e, "favorite"))) if (!likes.has(tag)) likes.set(tag, 90);
  return (labels: string[]) => {
    const allowed =
      (!diet.length || diet.includes("*") || labels.some((t) => diet.includes(t))) &&
      !labels.some((t) => avoid.includes(t));
    const preferred = labels.find((t) => likes.has(t));
    return { allowed, preference: preferred ? likes.get(preferred)! : 60, preferred };
  };
}
