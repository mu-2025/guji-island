import type { Book, Snapshot } from "./types";

export type Scan = "inspect" | "clean" | "auto";
export type Usage = {
  worlds: number;
  snapshots: number;
  creations: number;
  replays: number;
  voices: number;
  notes?: number;
  unused: number;
  count: number;
};
export async function siteSpace() {
  try {
    const { usage, quota } = await navigator.storage.estimate();
    if (usage != null && quota && quota > 0) return { usage, quota, high: usage >= quota * 0.8 };
  } catch {
    // The profile breakdown works independently of the browser's quota API.
  }
}

const encoder = new TextEncoder();
function size(value: unknown) {
  return value instanceof Blob ? value.size : encoder.encode(JSON.stringify(value)).byteLength;
}

// Mark both IDs: the film editor uses the recording ID, falling back to the
// replay ID for a dub. Failed creations can also own a recording.
function mark(live: Set<string>, source: Book | Snapshot) {
  if (source.world.version !== 1 || !Array.isArray(source.world.archive))
    throw Error("无法识别存档版本，已停止清理。");
  function keep(id?: string) {
    if (id == null) return;
    if (typeof id !== "string") throw Error("媒体引用异常，已停止清理。");
    live.add(id);
  }
  for (const line of source.world.archive) {
    keep(line.take);
    keep(line.recording);
  }
  if ("unfinished" in source) {
    for (const draft of source.unfinished ?? []) keep(draft.recording);
  }
}

// Only the UUIDs written by this version and its compatible predecessors
// are candidates. An unknown key may belong to another feature or version.
const generatedId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Scan one record at a time. Only generated media keys are eligible. Never use
// an earlier preview as deletion authority: read all roots and sweep in one
// transaction, so another save cannot interleave with the reachability check.
export function scanProfile(db: IDBDatabase, mode: Scan, roots: (Book | Snapshot)[]) {
  const usage: Usage = {
    worlds: 0,
    snapshots: 0,
    creations: 0,
    replays: 0,
    voices: 0,
    unused: 0,
    count: 0,
  };
  const live = new Set<string>();
  const worlds = new Set<string>();
  const detailed = mode !== "auto";
  const stores = ["worlds", "states", ...(detailed ? ["library", "recipes"] : []), "active"];
  return new Promise<Usage>((resolve, reject) => {
    for (const root of roots) mark(live, root);
    const tx = db.transaction(stores, mode === "inspect" ? "readonly" : "readwrite");
    tx.oncomplete = () => resolve(usage);
    tx.onabort = () => reject(tx.error ?? Error("存储检查中断，未清理数据。"));
    function visit(index: number) {
      const name = stores[index];
      if (!name) return;
      const store = tx.objectStore(name);
      const request = !detailed && name === "active" ? store.openKeyCursor() : store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return visit(index + 1);
        try {
          if (name === "active") {
            const key = cursor.primaryKey;
            if (typeof key==="string" && key.startsWith("memory/v1/")) {
              const id=key.slice("memory/v1/".length);
              const bytes=detailed ? size((cursor as IDBCursorWithValue).value) : 0;
              usage.notes=(usage.notes ?? 0)+bytes;
              if (generatedId.test(id) && !worlds.has(id)) {
                usage.unused+=bytes;
                usage.count++;
                if(mode!=="inspect") store.delete(key);
              }
            }
            const media =
              typeof key === "string" && /^(take|sound\/(?:mic|dub|quote))\/([^/]+)$/.exec(key);
            if (media) {
              const bytes = detailed ? size((cursor as IDBCursorWithValue).value) : 0;
              usage[media[1] === "take" ? "replays" : "voices"] += bytes;
              if (generatedId.test(media[2]) && !live.has(media[2])) {
                usage.unused += bytes;
                usage.count++;
                if (mode !== "inspect") store.delete(key);
              }
            }
          } else {
            const value = (cursor as IDBCursorWithValue).value;
            if (name === "worlds") worlds.add(value.id);
            if (name === "worlds" || name === "states") mark(live, value);
            if (detailed)
              usage[name === "worlds" ? "worlds" : name === "states" ? "snapshots" : "creations"] +=
                size(value);
          }
          cursor.continue();
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
    }
    visit(0);
  });
}
