import { type Book, type Meta, type Recipe, type Snapshot, type Species } from "./types";
import { checkedNotes, noteKey, type Contents } from "./notebook";
import { scanProfile, type Scan, type Usage } from "./maintenance";
import { profileId } from "./settings";
const handle = "genesis-v1-" + profileId;
let db: IDBDatabase;
export const uuid = () => crypto.randomUUID();
const reading = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
const finish = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error || Error("存档没有写入"));
  });
function shelf(name: string) {
  return db.transaction(name, "readonly").objectStore(name);
}
async function connect() {
  const req = indexedDB.open(handle, 2);
  req.onupgradeneeded = () => {
    const d = req.result;
    if (!d.objectStoreNames.contains("recipes")) d.createObjectStore("recipes", { keyPath: "key" });
    if (d.objectStoreNames.contains("worlds")) return;
    d.createObjectStore("worlds", { keyPath: "id" });
    d.createObjectStore("summaries", { keyPath: "id" });
    d.createObjectStore("library", { keyPath: "kind" });
    d.createObjectStore("states", { keyPath: "key" }).createIndex("world", "id");
    d.createObjectStore("active");
  };
  const connection = await reading(req);
  connection.onversionchange = connection.onclose = () => {
    connection.close();
    opening = undefined;
  };
  return connection;
}
let opening: Promise<IDBDatabase> | undefined;
function database() {
  return (opening ??= connect().catch((error) => {
    opening = undefined;
    throw error;
  }));
}
export async function open() {
  db = await database();
  return await Promise.all([
    reading<string | undefined>(shelf("active").get("book")),
    reading<Meta[]>(shelf("summaries").getAll()),
    reading<Species[]>(shelf("library").getAll()),
    reading<Recipe[]>(shelf("recipes").getAll()),
  ]);
}
export function getWorld(id: string) {
  return reading<Book | undefined>(shelf("worlds").get(id));
}
export function getSnapshots(id: string) {
  return reading<Snapshot[]>(shelf("states").index("world").getAll(id)).then((a) =>
    a.sort((a, b) => b.saved - a.saved),
  );
}
export function summary(book: Book): Meta {
  const { world: w, id, from } = book;
  return {
    id,
    title: w.name,
    count: w.entities.length,
    time: w.minute,
    seed: w.seed,
    saved: Date.now(),
    from,
    mode: w.mode,
  };
}
export function getTake(key: string) {
  return reading<import("../cinema/memory").Take | undefined>(shelf("active").get("take/" + key));
}
export type Recording = { key: string; blob: Blob };
const voiceId = (key: string, dub = false) => "sound/" + (dub ? "dub/" : "mic/") + key;
export async function hasOriginal(key: string) {
  return (await reading(shelf("active").getKey(voiceId(key)))) !== undefined;
}
export async function getVoice(key?: string, dub = false) {
  if (!key) return;
  return reading<Blob | undefined>(shelf("active").get(voiceId(key, dub)));
}
export async function getDubText(key: string) {
  return reading<string | undefined>(shelf("active").get("sound/quote/" + key));
}
export async function setVoice(key: string, dub: boolean, blob?: Blob, caption?: string) {
  const tx = db.transaction("active", "readwrite"),
    done = finish(tx),
    s = tx.objectStore("active");
  if (blob) s.put(blob, voiceId(key, dub));
  else s.delete(voiceId(key, dub));
  if (dub) {
    if (blob && caption) s.put(caption, "sound/quote/" + key);
    else s.delete("sound/quote/" + key);
  }
  return done;
}
export async function removeVoices() {
  const tx = db.transaction("active", "readwrite"),
    done = finish(tx),
    s = tx.objectStore("active");
  const request = s.openKeyCursor(IDBKeyRange.bound("sound/", "sound/\uffff"));
  request.onsuccess = () => {
    const key = request.result;
    if (key) {
      s.delete(key.primaryKey);
      key.continue();
    }
  };
  return done;
}
export interface Commit {
  recording?: Recording;
  take?: import("../cinema/memory").Take;
  imported?: import("../cinema/memory").Take[];
  recipes?: Recipe[];
  assets?: Species[];
  pin?: Snapshot;
  prune?: string[];
  extra?: Snapshot;
}
export function write(book: Book, part: Commit = {}) {
  const tx = db.transaction(
    ["worlds", "summaries", "library", "states", "active", "recipes"],
    "readwrite",
  );
  const promise = finish(tx);
  tx.objectStore("worlds").put(book);
  tx.objectStore("summaries").put(summary(book));
  tx.objectStore("active").put(book.id, "book");
  for (const r of part.recipes || []) tx.objectStore("recipes").put(r);
  for (const s of part.assets || []) tx.objectStore("library").put(s);
  if (part.pin) tx.objectStore("states").put(part.pin);
  if (part.recording) tx.objectStore("active").put(part.recording.blob, voiceId(part.recording.key));
  if (part.take) tx.objectStore("active").put(part.take, "take/" + part.take.key);
  for (const item of part.imported || []) tx.objectStore("active").put(item, "take/" + item.key);
  if (part.extra) tx.objectStore("states").put(part.extra);
  for (const key of part.prune || []) tx.objectStore("states").delete(key);
  // All writes are queued synchronously. Start committing before a reload can
  // discard the last confirmed edit. Completion still depends on the transaction.
  tx.commit?.();
  return promise;
}
// Delete one world's records and snapshots. Media cleanup is best-effort: replays and
// recordings still reachable from remaining worlds, snapshots or live roots are kept.
export async function removeWorld(id: string, live: (Book | Snapshot)[] = []) {
  const tx = db.transaction(["worlds", "summaries", "states", "active"], "readwrite");
  const done = finish(tx);
  tx.objectStore("worlds").delete(id);
  tx.objectStore("summaries").delete(id);
  const states = tx.objectStore("states");
  const cursorReq = states.index("world").openKeyCursor();
  cursorReq.onsuccess = () => {
    const cursor = cursorReq.result;
    if (!cursor) return;
    if (cursor.key === id) states.delete(cursor.primaryKey);
    cursor.continue();
  };
  const active = tx.objectStore("active");
  active.delete(noteKey(id));
  const pointer = active.get("book");
  pointer.onsuccess = () => {
    if (pointer.result === id) active.delete("book");
  };
  await done;
  await scanProfile(db, "clean", live).catch(() => {});
}
export { capture } from "./snapshots";
let homeCleanup: Promise<Usage> | undefined;
let ownsLock = false;
export const canWriteNotes = () => ownsLock;
export function readNotes(id:string) {
  return reading(shelf("active").get(noteKey(id))).then(checkedNotes);
}

// A separate key in the existing database. The ordinary save queue never
// writes this key, even during undo, import or restoring an old snapshot.
export async function writeNotes(
  id: string,
  revision: number,
  contents: Contents,
  current: () => boolean,
  visitBook?: Book,
) {
  if (!ownsLock) throw Error("没有本机写入锁，请在拥有小岛的窗口管理记忆。");
  if (visitBook && visitBook.id !== id) throw Error("小岛已切换，请重新打开记忆。");
  const next = checkedNotes({
    version: 1,
    revision: revision + 1,
    paused: contents.paused,
    items: structuredClone(contents.items),
  });
  // Capture before yielding. The simulation can advance while IndexedDB waits.
  // Keep notes in their own store, but commit a new visit and its world together.
  const checkpoint = visitBook && structuredClone(visitBook);
  const stores = ["worlds", "active"];
  if (checkpoint) stores.push("summaries");
  const tx = db.transaction(stores, "readwrite");
  const done = finish(tx);
  const active = tx.objectStore("active");
  const worlds = tx.objectStore("worlds");
  const exists = worlds.getKey(id);
  const prior = active.get(noteKey(id));
  let failure: unknown;
  prior.onsuccess = () => {
    try {
      if (!ownsLock || !current()) throw Error("小岛已切换，请重新打开记忆。");
      if (exists.result !== id) throw Error("这座岛已不存在。");
      if (checkedNotes(prior.result).revision !== revision)
        throw Error("记忆已更新。请重新查看再操作。");
      if (checkpoint) {
        worlds.put(checkpoint);
        tx.objectStore("summaries").put(summary(checkpoint));
      }
      // Keep only a revision when clearing the last entry. An older editor
      // cannot recreate forgotten items by replaying a stale write.
      active.put(next, noteKey(id));
    } catch (error) {
      failure = error;
      tx.abort();
    }
  };
  try {
    await done;
  } catch (error) {
    throw failure ?? error;
  }
  return next;
}

export async function lock(onState: (locked: boolean) => void) {
  if (!navigator.locks) return onState(true);
  // Don't mistake our own in-progress home cleanup for another game tab.
  if (homeCleanup) await homeCleanup.catch(() => {});
  await navigator.locks.request(handle, { ifAvailable: true }, async (permission) => {
    ownsLock = !!permission;
    onState(ownsLock);
    if (permission)
      await new Promise<void>((resolve) =>
        window.addEventListener("pagehide", () => resolve(), { once: true }),
      );
    ownsLock = false;
  });
}

// The home screen can inspect storage before opening the game. Without
// ownership of the game lock it must not delete another tab's undo media.
export async function storageUsage(mode: Scan, live?: (Book | Snapshot)[]) {
  const connection = await database();
  if (mode === "inspect") return scanProfile(connection, mode, live ?? []);
  if (!navigator.locks) throw Error("浏览器不支持安全清理，请使用支持网页锁的浏览器。");
  if (live && ownsLock) return scanProfile(connection, mode, live);
  if (homeCleanup) return homeCleanup;
  homeCleanup = Promise.resolve(
    navigator.locks.request(handle, { ifAvailable: true }, (permission) => {
      if (!permission) throw Error("请在正在运行小岛的标签页中清理。");
      return scanProfile(connection, mode, live ?? []);
    }),
  );
  try {
    return await homeCleanup;
  } finally {
    homeCleanup = undefined;
  }
}
