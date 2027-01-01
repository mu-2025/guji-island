import type { Provider } from "./aiProviders";

export type Catalog = Map<string, number>;

export function newest(models: Catalog) {
  return [...models.keys()].sort((a, b) => models.get(b)! - models.get(a)! || a.localeCompare(b));
}

// Refresh only the public data block. Never load markup or scripts from the response.
export async function readCatalog(name: Provider["name"], signal: AbortSignal, refresh = false): Promise<Catalog> {
  let source = document.getElementById("ai-models")?.textContent;
  if (refresh) {
    const response = await fetch("/", {
      mode: "same-origin", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      cache: "no-cache", signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    });
    if (!response.ok) throw Error("模型目录暂不可用");
    const html = await response.text();
    source = html.match(/<script id="ai-models" type="application\/json">([^<]+)<\/script>/)?.[1];
  }
  if (!source) throw Error("模型目录为空");
  const data = JSON.parse(source)?.[name];
  const catalog: Catalog = new Map();
  for (const [id, date] of Object.entries(data ?? {})) {
    if (/^[a-z0-9.-]{1,100}$/.test(id) && typeof date === "string" && Number.isFinite(Date.parse(date)))
      catalog.set(id, Date.parse(date));
  }
  if (!catalog.size) throw Error("模型目录为空");
  return catalog;
}
