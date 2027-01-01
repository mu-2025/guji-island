import type { Provider } from "./aiProviders";

export type Catalog = Map<string, number>;

export function newest(models: Catalog) {
  return [...models.keys()].sort((a, b) => models.get(b)! - models.get(a)! || a.localeCompare(b));
}

// Only the public directory is fetched on entry. No credentials or player data.
export async function readCatalog(name: Provider["name"], signal: AbortSignal): Promise<Catalog> {
  const response = await fetch("/ai-models.json", {
    mode: "same-origin",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    cache: "no-cache",
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (!response.ok) throw Error("模型目录暂不可用");
  const data = (await response.json())?.[name];
  const catalog: Catalog = new Map();
  for (const [id, date] of Object.entries(data ?? {})) {
    if (/^[a-z0-9.-]{1,100}$/.test(id) && typeof date === "string" && Number.isFinite(Date.parse(date)))
      catalog.set(id, Date.parse(date));
  }
  if (!catalog.size) throw Error("模型目录为空");
  return catalog;
}
