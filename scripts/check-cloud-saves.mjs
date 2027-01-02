// Only synthetic accounts and in-memory transport. No network or browser profile.
import assert from "node:assert/strict";
import { createServer } from "vite";
import { createHash } from "node:crypto";
const id = crypto.randomUUID();
const owner = "synthetic";
const storage = () => {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
};
Object.assign(globalThis, {
  location: { search: "?sync=1", replace() {} },
  window: Object.assign(new EventTarget(), { setTimeout }),
  BroadcastChannel: undefined,
  localStorage: storage(),
  sessionStorage: storage(),
});
Object.defineProperty(navigator, "onLine", { value: true, configurable: true, writable: true });
let drop = false;
let failure = "";
let writes = 0;
let calls = 0,
  version = 0,
  saved;
globalThis.fetch = async (url, init) => {
  calls++;
  if (failure === "network") throw new TypeError("offline");
  if (failure === "denied") return new Response(null, { status: 401 });
  if (failure === "other") return Response.json({ userId: "another" });
  if (url === "/api/saas/v1/me") return Response.json({ userId: owner });
  assert.equal(url, "/api/saas/v1/saves/" + id);
  assert.equal(init.headers["x-guji-bind-account"], owner);
  if (!init.method) {
    if (failure === "server") return new Response(null, { status: 503 });
    if (!version) return new Response(null, { status: 404 });
    return new Response(saved, {
      headers: {
        "x-save-revision": String(version),
        "x-save-digest": createHash("sha256").update(saved).digest("hex"),
      },
    });
  }
  writes++;
  assert.equal(init.method, "POST");
  assert.equal(init.headers["x-guji-sync"], "save-v1");
  const next = await init.body.text();
  const base = Number(init.headers["x-save-revision"]);
  if (base === version) {
    saved = next;
    version++;
  } else if (version !== base + 1 || next !== saved) return new Response(null, { status: 409 });
  if (drop) {
    drop = false;
    throw Error("lost reply");
  }
  return Response.json({
    id,
    digest: createHash("sha256").update(saved).digest("hex"),
    revision: version,
  });
};
for (const [target, origin, enabled] of [
  ["0", "https://example.test", false],
  ["example.test", "https://preview.example.test", false],
  ["example.test", "http://example.test", false],
  ["example.test", "https://example.test", true],
  ["1", "http://localhost", true],
]) {
  globalThis.location.origin = origin;
  version = 0;
  calls = 0;
  writes = 0;
  globalThis.localStorage = storage();
  sessionStorage.setItem("guji-save-v1", JSON.stringify({ owner, id, name: "Sample" }));
  const server = await createServer({
    mode: "lite",
    define: { "import.meta.env.VITE_CLOUD_SAVES": JSON.stringify(target) },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { cloudSaves, copyForCloud } = await server.ssrLoadModule("/src/bridge/cloud-saves.ts");
    const { profileId } = await server.ssrLoadModule("/src/engine/settings.ts");
    const cloud = cloudSaves(() => {});
    if (!enabled) {
      assert.equal(cloud, undefined);
      assert.equal(profileId, "player");
      assert.equal(calls, 0);
      continue;
    }
    assert.ok(cloud);
    assert.notEqual(profileId, "player");
    const { start } = await server.ssrLoadModule("/src/engine/library.ts");
    const { book } = await cloud.open(undefined, {}, () => ({ world: start("Example", "blank", 10) }));
    book.world.archive.push({
      time: 540,
      request: "Hello",
      answer: "Hello",
      cn: "你好",
      recording: "private-audio",
      take: "private-replay",
    });
    book.world.entities.push({ kind: "selected" });
    book.world.laws.push({
      title: "Return",
      code: 'return [{op:"spawn",kind:"firefly"}]',
      request: "hidden",
    });
    const lib = {
      firefly: { kind: "firefly", source: "demo", family: "insect" },
      insect: { kind: "insect", source: "demo" },
      selected: { kind: "selected", source: "demo" },
      hidden: { kind: "hidden", source: "unselected" },
    };
    assert.throws(() => copyForCloud(book, lib), /动态规则/);
    const copy = copyForCloud(book, {
      selected: lib.selected, firefly: lib.firefly, insect: lib.insect,
    });
    assert.notEqual(copy.id, id);
    assert.equal(book.id, id);
    assert.equal(JSON.parse(await copy.body.text()).book.id, copy.id);
    assert.doesNotMatch(await copy.body.text(), /private-audio|private-replay|unselected/);
    assert.equal(writes, 0);
    assert.equal(cloud.prepare({ ...book, id: "other" }, lib), undefined);
    const commit = cloud.prepare(book, lib);
    assert.equal(version, 0);
    commit();
    await cloud.flush();
    assert.equal(version, 1);
    assert.doesNotMatch(saved, /private-audio|private-replay|unselected/);
    assert.deepEqual(JSON.parse(saved).library, [lib.selected, lib.firefly, lib.insect]);
    cloud.prepare(book, lib)();
    await cloud.flush();
    assert.equal(version, 1);
    navigator.onLine = false;
    book.world.name = "Edit";
    cloud.prepare(book, lib)();
    await cloud.flush();
    assert.equal(version, 1);
    navigator.onLine = true;
    await cloud.flush();
    assert.equal(version, 2);
    drop = true;
    book.world.name = "Receipt";
    cloud.prepare(book, lib)();
    await cloud.flush();
    assert.equal(version, 3);
    assert.equal(cloud.saved, false);
    book.world.name = "Next";
    cloud.prepare(book, lib)();
    await cloud.flush();
    assert.equal(version, 4);
    assert.equal(cloud.saved, true);
    const resume = (instance) => instance.open(book, lib, () => assert.fail("unexpected new world"));
    const before = writes;
    failure = "network";
    const recovering = cloudSaves(() => {});
    assert.equal((await resume(recovering)).book, book);
    book.world.name = "Recovered";
    recovering.prepare(book, lib)();
    await recovering.flush();
    failure = "server";
    await recovering.flush();
    assert.equal(writes, before);
    failure = "";
    await recovering.flush();
    assert.equal(writes, before + 1);
    assert.equal(JSON.parse(saved).book.world.name, "Recovered");
    failure = "server";
    const stale = cloudSaves(() => {});
    assert.equal((await resume(stale)).book, book);
    version++;
    book.world.name = "Offline edit";
    stale.prepare(book, lib)();
    failure = "";
    await stale.flush();
    assert.ok(stale.conflict);
    assert.equal(writes, before + 1);
    book.world.name = "Stale";
    cloud.prepare(book, lib)();
    await cloud.flush();
    assert.ok(cloud.conflict);
    assert.equal(JSON.parse(saved).book.world.name, "Recovered");
    for (failure of ["denied", "other"]) {
      await assert.rejects(resume(cloudSaves(() => {})), /账号已变化/);
    }
    failure = "";
  } finally {
    await server.close();
  }
}
console.log(
  "Cloud saves: opt-in, scoped projection, deduplication, offline retry and stale writes passed.",
);
