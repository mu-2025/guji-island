import { restoreCopy } from "../engine/backup";
import { recipe } from "../engine/recipes";
import { native } from "../engine/library";
import type { Book, Library, Species } from "../engine/types";
import { session, returnToWorlds } from "./save-session";

const api = "/api/saas/v1";
const digest = async (file: Blob) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer())), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
type Cursor = { revision: number; digest: string; dirty: boolean; sending?: string };
const expired = () => {
  returnToWorlds();
  throw Error("账号已变化");
};
class ServiceUnavailable extends Error {}
async function request(url: string, init: RequestInit = {}) {
  const r = await fetch(api + url, {
    cache: "no-store",
    credentials: "same-origin",
    signal: AbortSignal.timeout(12000),
    ...init,
  }).catch(() => {
    throw new ServiceUnavailable("连接云端失败");
  });
  if (r.status === 401 || r.status === 403) expired();
  if (r.status >= 500 || r.status === 408) throw new ServiceUnavailable("云端暂不可用");
  return r;
}
function project(book: Book, lib: Library, copy = false) {
  const world = {
    ...book.world,
    archive: book.world.archive.map(({ recording, take, ...entry }) => entry),
  };
  const kinds = new Set<string>();
  const include = (kind: string) => {
    if (kinds.has(kind) || !lib[kind]?.source) return;
    kinds.add(kind);
    const family = lib[kind].family;
    if (family) include(family);
  };
  for (const e of world.entities) {
    include(e.kind);
    if (e.visual) include(e.visual);
  }
  // Keep quoted species dependencies even when the last instance has disappeared.
  for (const law of world.laws) {
    for (const kind of recipe(world, law, lib).needs) include(kind);
    for (const match of law.code.matchAll(/`([A-Za-z][\w-]{0,56})`/g)) include(match[1]);
  }
  if (
    copy &&
    (world.laws.length || world.programs?.length || world.orders?.length) &&
    Object.values(lib).some((s) => s.source && !kinds.has(s.kind))
  ) {
    throw Error("这座岛有动态规则，暂时无法确认要复制哪些造物。请先导出本机备份。");
  }
  // A cloud profile holds only this island's dependencies. Never attach a
  // different local book, its timeline, notes, voice blobs or preferences.
  const library = [...kinds].map((k) => lib[k]);
  return new Blob(
    [
      JSON.stringify({
        app: "guji-island",
        version: 2,
        book: { id: book.id, world, paused: !!book.paused },
        library,
        replays: [],
      }),
    ],
    { type: "application/json" },
  );
}

// Create a separate slot, never overwrite the local book or an existing remote revision.
export function copyForCloud(book: Book, lib: Library) {
  const id = crypto.randomUUID();
  const body = project({ ...book, id }, lib, true);
  if (body.size > 4194304) throw Error("这座岛超过 4 MiB，请先导出本机备份。");
  return { id, body };
}

export function cloudSaves(notify: () => void) {
  if (!session) return;
  const { owner, id, name } = session;
  const url = "/saves/" + id,
    key = "guji-save-cursor-v1:" + owner + ":" + id;
  const headers = { "x-guji-bind-account": owner };
  let cursor: Cursor = { revision: 0, digest: "", dirty: false };
  let status = "正在连接云端",
    conflict = false,
    recovering = false,
    pending: Blob | undefined,
    unconfirmed: Blob | undefined,
    running: Promise<void> | undefined;
  let timer: number | undefined;
  const set = (text: string) => {
    status = text;
    notify();
  };
  const remember = () => localStorage.setItem(key, JSON.stringify(cursor));
  const check = async () => {
    const r = await request("/me");
    if (!r.ok) throw Error("无法验证账号");
    if ((await r.json()).userId !== owner) expired();
  };
  async function open(
    local: Book | undefined,
    lib: Library,
    fresh: () => Book,
  ): Promise<{ book: Book; assets?: Species[] }> {
    const prior = JSON.parse(localStorage.getItem(key) ?? "null") as Cursor | null;
    try {
      return await connected(local, lib, fresh, prior);
    } catch (error) {
      // Never substitute cached data for rejected credentials, a missing slot or corrupt cloud data.
      if (!(error instanceof ServiceUnavailable) || !local || local.id !== id || !prior) throw error;
      cursor = prior;
      recovering = true;
      set("连接中断，改动仅保存在本机");
      return { book: local };
    }
  }
  async function connected(
    local: Book | undefined,
    lib: Library,
    fresh: () => Book,
    prior: Cursor | null,
  ) {
    await check();
    const r = await request(url, { headers });
    if (r.status === 404 && name && !prior?.revision) {
      const book = local ?? fresh();
      if (!local) book.world.name = name;
      book.id = id;
      return { book };
    }
    if (!r.ok) throw Error("无法读取云存档，请返回列表重试。");
    const revision = Number(r.headers.get("x-save-revision"));
    const file = await r.blob();
    const sha = await digest(file);
    if (
      !Number.isSafeInteger(revision) ||
      revision < 1 ||
      file.size > 4194304 ||
      sha !== r.headers.get("x-save-digest")
    )
      throw Error("云存档校验失败");
    const data = JSON.parse(await file.text());
    if (data.book?.id !== id) throw Error("云存档归属不匹配");
    if (local && prior?.dirty && (await digest(project(local, lib))) !== prior.digest) {
      cursor = prior;
      if (prior.revision !== revision) {
        if ((await digest(project(local, lib))) === sha) {
          cursor = { revision, digest: sha, dirty: false };
          remember();
          set("已同步 · 版本 " + revision);
          return { book: local };
        }
        if (prior.sending === sha && revision === prior.revision + 1) {
          cursor = { revision, digest: sha, dirty: true };
          remember();
          return { book: local };
        }
        conflict = true;
        set("另一台设备已保存，本机改动尚未上传");
      }
      return { book: local };
    }
    if (local && prior?.revision === revision && prior.digest === sha) {
      cursor = prior;
      set("已同步 · 版本 " + revision);
      return { book: local };
    }
    const { world, assets } = await restoreCopy(
      new File([file], "save.json"),
      native,
      new AbortController().signal,
    );
    world.name = data.book.world.name;
    await check();
    cursor = { revision, digest: sha, dirty: false };
    set("已同步 · 版本 " + revision);
    return { book: { id, world, paused: data.book.paused }, assets };
  }
  async function drain() {
    if (recovering && pending && !conflict) {
      await check();
      const r = await request(url, { headers });
      const rev = Number(r.headers.get("x-save-revision"));
      const sha = r.headers.get("x-save-digest");
      await r.body?.cancel();
      if (r.status === 404 && name && !cursor.revision) {
        // First upload was interrupted before creation.
      } else if (!r.ok || !Number.isSafeInteger(rev) || rev < 1 || !sha) {
        set("无法核对云端版本，改动仅保存在本机");
        return;
      } else if (rev === cursor.revision + 1 && sha === cursor.sending) {
        cursor = { revision: rev, digest: sha, dirty: true };
      } else if (rev !== cursor.revision || sha !== cursor.digest) {
        conflict = true;
        set("云端有新进度，本机未覆盖");
        return;
      }
      recovering = false;
    }
    while (pending && !conflict) {
      // Resolve a dropped acknowledgement with the original payload before
      // sending a more recent edit against the next revision.
      const file: Blob = unconfirmed ?? pending;
      if (file.size > 4194304) {
        set("云存档超过 4 MiB，请导出保留");
        return;
      }
      const sha = await digest(file);
      if (cursor.digest !== sha) {
        unconfirmed = file;
        cursor.sending = sha;
        remember();
        set("正在同步…");
        const r = await request(url, {
          method: "POST",
          headers: { ...headers, "x-guji-sync": "save-v1", "x-save-revision": String(cursor.revision) },
          body: file,
        });
        if (r.status === 400 || r.status === 409) {
          unconfirmed = undefined;
          delete cursor.sending;
          remember();
        }
        if (r.status === 409) {
          if (!cursor.revision) {
            set("云存档数量已达上限，请导出或清理后重试");
            return;
          }
          conflict = true;
          set("云端有新进度，本机未覆盖");
          return;
        }
        if (!r.ok) {
          set(r.status === 400 ? "存档校验未通过，请在本机导出" : "未同步，请重试");
          return;
        }
        const head = await r.json();
        if (head.digest !== sha || head.id !== id || head.revision !== cursor.revision + 1)
          throw Error("Invalid receipt");
        unconfirmed = undefined;
        cursor = { revision: head.revision, digest: sha, dirty: true };
        if (name) sessionStorage.setItem("guji-save-v1", JSON.stringify({ owner, id }));
      }
      if (file === pending) {
        pending = undefined;
        cursor.dirty = false;
      }
      remember();
      if (!pending) set("已同步 · 版本 " + cursor.revision);
    }
  }
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!navigator.onLine) {
      set("离线中，改动暂存在本机");
      return Promise.resolve();
    }
    if (!running)
      running = drain()
        .catch(() => set("连接中断，改动仅保存在本机"))
        .finally(() => {
          running = undefined;
        });
    return running;
  }
  window.addEventListener("online", () => void flush());
  window.addEventListener("offline", () => set("离线中，改动暂存在本机"));
  window.addEventListener("focus", () => {
    if (navigator.onLine) void check().catch(() => set("暂时无法验证账号"));
  });
  if (typeof BroadcastChannel === "function")
    new BroadcastChannel("island-session").onmessage = returnToWorlds;
  return {
    id,
    open,
    flush,
    get status() {
      return status;
    },
    get conflict() {
      return conflict;
    },
    get saved() {
      return !recovering && !conflict && !cursor.dirty && cursor.revision > 0;
    },
    prepare(book: Book, lib: Library) {
      if (book.id !== id || conflict) return;
      const file = project(book, lib);
      cursor.dirty = true;
      try {
        remember();
      } catch {
        set("无法记录同步进度，请先导出副本");
        return;
      }
      return () => {
        pending = file;
        if (!running) set(navigator.onLine ? "等待同步" : "离线中，改动暂存在本机");
        cursor.dirty = true;
        if (!running && timer === undefined) timer = window.setTimeout(() => void flush(), 450);
      };
    },
    useLatest() {
      if (!conflict) return;
      localStorage.removeItem(key);
      returnToWorlds();
    },
  };
}
