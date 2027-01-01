// Only synthetic IndexedDB records. Never touch a real browser profile.
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { checkNotes } from "./check-notes.mjs";
import { createServer } from "vite";

globalThis.indexedDB = indexedDB;
const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const read = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
try {
  const store = await server.ssrLoadModule("/src/engine/storage.ts");
  const { scanProfile, siteSpace } = await server.ssrLoadModule("/src/engine/maintenance.ts");
  const { start } = await server.ssrLoadModule("/src/engine/library.ts");
  await store.open();
  const db = await read(indexedDB.open("genesis-v1-player"));
  const keys = () => read(db.transaction("active").objectStore("active").getAllKeys());
  const id = () => crypto.randomUUID();
  const world = (archive = []) => ({ ...start("synthetic", "blank", 123), archive });
  await checkNotes({server,store,db,keys,read,id,world,scanProfile});
  const main = { id: id(), world: world() };
  const pins = [];
  const audio = new Blob(["synthetic"]);
  // Simulate sustained creation, a rolling conversation and checkpoint pruning.
  for (let i = 1; i <= 450; i++) {
    const pin = store.capture(main, "before");
    pins.push(pin);
    const key = id();
    main.world.archive.push({ take: key, recording: key });
    main.world.archive = main.world.archive.slice(-30);
    await store.write(main, {
      pin,
      prune: pins.length > 35 ? [pins.shift().key] : [],
      take: { key, before: world(), after: world() },
      recording: { key, blob: audio },
    });
    if (i % 16 === 0) {
      await scanProfile(db, "auto", []);
      assert.equal((await keys()).length, 1 + Math.min(65, i) * 2);
    }
  }
  const branch = { id: id(), world: world([{ take: id() }]), unfinished: [{ recording: id() }] };
  const bookmark = store.capture({ ...branch, world: world([{ take: id() }]) }, "书签");
  const undo = store.capture({ ...main, world: world([{ recording: id() }]) }, "undo");
  const shared = branch.world.archive[0].take;
  const linked = bookmark.world.archive[0].take;
  const draft = branch.unfinished[0].recording;
  const memory = undo.world.archive[0].recording;
  await store.write(branch, {
    pin: bookmark,
    imported: [{ key: shared }, { key: linked }],
    recording: { key: draft, blob: audio },
    recipes: [{ key: "rule" }],
    assets: [{ kind: "creature" }],
  });
  for (const key of [shared, linked, draft, memory]) await store.setVoice(key, true, audio, "caption");
  const old = id();
  const late = id();
  await store.setVoice(old, true, audio, "old");
  await store.setVoice(late, false, audio);
  const active = db.transaction("active", "readwrite").objectStore("active");
  active.put(42, "future/" + old);
  active.put(42, "take/legacy");
  const original = await keys();
  const preview = await scanProfile(db, "inspect", [undo]);
  assert.deepEqual(await keys(), original);
  assert.equal(preview.count, 7);
  for (const bytes of Object.values(preview)) assert(bytes > 0);
  // An object became reachable between inspection and the cleanup transaction.
  branch.world.archive.push({ recording: late });
  await store.write(branch);
  const cleaned = await scanProfile(db, "clean", [undo]);
  assert.equal(cleaned.count, 6);
  const remaining = await keys();
  for (const key of [shared, linked, draft, memory]) {
    assert(remaining.includes("sound/dub/" + key));
    assert(remaining.includes("sound/quote/" + key));
  }
  assert(remaining.includes("sound/mic/" + late));
  assert(remaining.includes("sound/mic/" + draft));
  assert(remaining.includes("future/" + old));
  assert(remaining.includes("take/legacy"));
  assert(!remaining.includes("sound/dub/" + old));
  assert(!remaining.includes("sound/quote/" + old));
  assert(remaining.includes("take/" + shared) && remaining.includes("take/" + linked));
  assert.equal((await scanProfile(db, "auto", [undo])).count, 0);
  assert.deepEqual(await store.getWorld(branch.id), branch);
  assert.deepEqual(await store.getSnapshots(branch.id), [bookmark]);
  assert.equal((await store.open())[0], branch.id);
  // Deleting a world removes its records and snapshots, sweeps exclusive media,
  // and keeps media still referenced by other worlds, snapshots or live roots.
  const doomedTake = id();
  const doomedRec = id();
  const doomed = {
    id: id(),
    world: world([
      { take: doomedTake, recording: doomedRec },
      { take: shared, recording: draft },
    ]),
  };
  const doomedBookmark = store.capture(doomed, "书签");
  await store.write(doomed, {
    pin: doomedBookmark,
    imported: [{ key: doomedTake }],
    recording: { key: doomedRec, blob: audio },
  });
  await store.setVoice(doomedTake, true, audio, "caption");
  await store.setVoice(doomedRec, false, audio);
  const spare = { id: id(), world: world() };
  await store.write(spare);
  assert.equal((await store.open())[0], spare.id);
  const roots = [branch, bookmark, undo];
  await store.removeWorld(doomed.id, roots);
  assert.equal(await store.getWorld(doomed.id), undefined);
  assert.deepEqual(await store.getSnapshots(doomed.id), []);
  assert.equal((await store.open())[0], spare.id);
  const metas = (await store.open())[1];
  assert(!metas.some((m) => m.id === doomed.id));
  assert(metas.some((m) => m.id === branch.id));
  const afterDelete = await keys();
  assert(!afterDelete.includes("take/" + doomedTake));
  assert(!afterDelete.includes("sound/mic/" + doomedRec));
  assert(!afterDelete.includes("sound/dub/" + doomedTake));
  assert(!afterDelete.includes("sound/quote/" + doomedTake));
  assert(afterDelete.includes("take/" + shared));
  assert(afterDelete.includes("sound/mic/" + draft));
  assert(afterDelete.includes("sound/dub/" + shared));
  assert(afterDelete.includes("sound/dub/" + draft));
  assert.deepEqual(await store.getSnapshots(branch.id), [bookmark]);
  await store.removeWorld(spare.id, roots);
  assert.equal((await store.open())[0], undefined);
  assert(!(await store.open())[1].some((m) => m.id === spare.id));
  await store.write(branch);
  assert.equal((await store.open())[0], branch.id);
  const stable = await keys();
  // Unknown formats must stop the sweep before it deletes anything.
  await store.write({ ...branch, world: { ...branch.world, version: 2 } });
  await assert.rejects(scanProfile(db, "auto", []));
  assert.deepEqual(await keys(), stable);
  Object.defineProperty(navigator, "storage", {
    value: { estimate: async () => ({ usage: 80, quota: 100 }) },
  });
  assert((await siteSpace()).high);
  navigator.storage.estimate = async () => {
    throw Error("unavailable");
  };
  assert.equal(await siteSpace(), undefined);
  db.close();
  console.log(
    "Storage: 450 writes, branch, bookmark, draft, undo, atomic cleanup and quota checks passed.",
  );
} finally {
  await server.close();
}
