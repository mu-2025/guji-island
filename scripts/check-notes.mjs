// Tested against the same IndexedDB v2 used for old worlds. No provider or browser account.
import assert from "node:assert/strict";
import { checkShared } from "./check-shared.mjs";

export async function checkNotes({ server, store, db, keys, read, id, world, scanProfile }) {
  assert.equal(typeof store.readNotes, "function", "missing island memory store");
  const book = { id: id(), world: world() },
    other = { id: id(), world: world() };
  await store.write(book);
  await store.write(other);
  const original = await keys(),
    key = "memory/v1/" + book.id;
  const empty = await store.readNotes(book.id);
  assert.deepEqual(empty, { version: 1, revision: 0, paused: false, items: [] });
  assert.deepEqual(await keys(), original);
  const color = { kind: "color", source: "picker", word: "mint green", time: 540 };
  const write = (old, items, paused = false, current = () => true) =>
    store.writeNotes(book.id, old.revision, { paused, items }, current);
  await assert.rejects(write(empty, [color]), /锁/);
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: { request: (_name, _opts, cb) => cb({}) },
  });
  const prev = globalThis.window;
  let release;
  globalThis.window = {
    addEventListener: (event, fn) => {
      assert.equal(event, "pagehide");
      release = fn;
    },
  };
  const lock = store.lock((held) => assert(held));
  assert(release);
  const stored = await write(empty, [color]);
  assert.equal(stored.revision, 1);
  assert.deepEqual(await store.readNotes(book.id), stored);
  assert.deepEqual(await store.readNotes(other.id), empty);
  assert.deepEqual(await store.getWorld(book.id), book);
  assert(!JSON.stringify(store.capture(book, "snap")).includes("mint green"));
  await assert.rejects(write(empty, []), /更新/);
  await assert.rejects(
    write(stored, [], false, () => false),
    /切换/,
  );
  const plan = () => ({
    kind: "visit",
    id: id(),
    house: "house",
    born: 1,
    since: 4,
    time: 550,
    done: false,
  });
  const paint = () => ({
    kind: "paint",
    take: id(),
    house: "house",
    born: 1,
    time: 542,
    turn: 2,
    word: "blue",
  });
  const model = await server.ssrLoadModule("/src/engine/notebook.ts");
  const max = [color, ...Array.from({ length: 3 }, plan), ...Array.from({ length: 8 }, paint)];
  assert.deepEqual(model.checkedNotes({ ...stored, items: max }).items, max);
  const dup = plan();
  const variants = [
    [color, color],
    [dup, dup],
    [{ ...paint(), take: "forged" }],
    [{ ...plan(), house: "raw text" }],
    Array.from({ length: 4 }, plan),
    Array.from({ length: 9 }, paint),
    [{ ...color, word: "rainbow" }],
    [{ ...color, word: "constructor" }],
    [{ ...color, raw: "not allowed" }],
    [{ ...color, time: -1 }],
    [{ ...color, source: "model" }],
    [{ ...color, word: "x".repeat(8193) }],
    [{ ...color, kind: "unknown" }],
  ];
  for (const items of variants) await assert.rejects(write(stored, items));
  assert.deepEqual(await store.readNotes(book.id), stored);
  // A selection lives only in this composer. No replay, speech, retry or
  // model request should result from asking about it, even after a denial.
  const { IslandMemories } = await server.ssrLoadModule("/src/engine/memories.ts");
  const g = {
    book,
    w: book.world,
    queue: [],
    repair: {},
    draft: "",
    notify() {},
    panel() {},
    leaveReplies() {},
    draftText(value) {
      this.draft = value;
    },
  };
  const notes = new IslandMemories(g);
  await notes.load();
  assert.equal(notes.selected, undefined);
  const held = notes.page.items[0];
  notes.use(held, 3);
  // Opening an order from the log must never create a second handler for
  // the composer or expose text entered in local-only mode.
  const { start } = await server.ssrLoadModule("/src/engine/library.ts");
  const { FollowUp } = await server.ssrLoadModule("/src/engine/follow.ts");
  const pending = start("synthetic", "island", 123);
  const byName = (name) => pending.entities.find((e) => e.name === name).id;
  pending.orders = [{ turn: 1, actor: byName("Tofu"), target: byName("Nest"), stage: "queued" }];
  const follow = new FollowUp({
    ...g,
    notes,
    w: pending,
    draft: "What color do I like?",
    cancelReply() {},
    dismiss() {},
    say() {},
    toast() {},
  });
  follow.watch(1, 3);
  assert(!follow.active && notes.selected, "an order cannot replace a private note implicitly");
  notes.exit();
  follow.watch(1, 3);
  assert.equal(follow.active?.target.kind, "action");
  follow.exit();
  notes.use(held, 3);
  const originalWorld = structuredClone(g.w);
  notes.respond("What color do I like?", 3);
  assert.match(notes.selected.text, /mint green/);
  notes.respond("Actually, blue instead.", 3);
  assert.equal(notes.selected.word, "blue");
  notes.respond("What is my favorite color?", 3);
  assert.match(notes.selected.text, /blue/);
  notes.respond("I don't like blue.", 3);
  notes.respond("What color do I like?", 3);
  assert(!/blue|green/.test(notes.selected.text));
  notes.respond("Use that color for the roof.", 3);
  assert(!notes.selected.paint);
  assert.deepEqual(g.w, originalWorld);
  assert.deepEqual(await store.readNotes(book.id), stored);
  notes.respond("What color do I like?", 4);
  assert(!notes.selected);
  assert(!g.draft);
  notes.use(held, 3);
  g.draft = "Describe the weather.";
  notes.exit();
  assert.equal(g.draft, "Describe the weather.");
  g.draft = "";
  notes.use(held, 3);
  g.draft = "What color do I like?";
  notes.respond(g.draft, 4);
  assert(!notes.selected && !g.draft);
  notes.use(held, 3);
  await notes.load();
  assert(!notes.selected);
  notes.use(held, 3);
  assert(!notes.selected, "stale card after reload");
  notes.use(notes.page.items[0], 3);
  await notes.save(notes.page.items, true);
  assert(!notes.selected);
  assert(notes.page.paused);
  notes.use(notes.page.items[0], 3);
  assert(!notes.selected);
  await notes.save(notes.page.items, false);
  assert.equal(notes.page.paused, false);
  assert(!notes.selected);
  const current = notes.page;
  const simultaneous = await Promise.allSettled([write(current, [color], true), write(current, [])]);
  assert.deepEqual(
    simultaneous.map((i) => i.status),
    ["fulfilled", "rejected"],
  );
  const paused = await store.readNotes(book.id);
  assert(paused.paused);
  const cleaned = await write(paused, []);
  assert.equal(cleaned.revision, current.revision + 2);
  assert.equal(cleaned.paused, false);
  assert(!JSON.stringify(cleaned).includes("mint green"));
  await assert.rejects(write(paused, [color]));
  const saved = await write(cleaned, [color]);
  // A failed transaction must not look like a successful deletion.
  const originalTransaction = db.constructor.prototype.transaction;
  db.constructor.prototype.transaction = function (names, mode) {
    const t = originalTransaction.call(this, names, mode);
    if (mode === "readwrite") queueMicrotask(() => t.abort());
    return t;
  };
  try {
    await assert.rejects(write(saved, []));
    await assert.rejects(store.removeWorld(book.id));
  } finally {
    db.constructor.prototype.transaction = originalTransaction;
  }
  assert.deepEqual(await store.readNotes(book.id), saved);
  assert.deepEqual(await store.getWorld(book.id), book);
  await store.removeWorld(book.id);
  assert(!(await keys()).includes(key));
  await assert.rejects(write(empty, [color]), /存在/);
  const dbPut = (v, k) => read(db.transaction("active", "readwrite").objectStore("active").put(v, k));
  await dbPut(saved, key); // Simulate deletion by a client predating notes
  await dbPut({ version: 2 }, "memory/v2/" + book.id);
  const managed = await scanProfile(db, "inspect", []);
  assert(managed.notes > 0 && managed.unused > 0 && managed.count > 0);
  await scanProfile(db, "auto", []);
  assert(!(await keys()).includes(key));
  assert((await keys()).includes("memory/v2/" + book.id));
  await read(
    db
      .transaction("active", "readwrite")
      .objectStore("active")
      .delete("memory/v2/" + book.id),
  );
  const alien = "memory/v1/" + other.id;
  await dbPut({ version: 4 }, alien);
  await assert.rejects(store.readNotes(other.id));
  await assert.rejects(store.writeNotes(other.id, 0, empty, () => true));
  assert.deepEqual(await read(db.transaction("active").objectStore("active").get(alien)), {
    version: 4,
  });
  await store.removeWorld(other.id);
  assert(!(await keys()).includes(alien));
  // A failed deletion may be retried only against the entry the player saw.
  const retryBook = { id: id(), world: world() };
  await store.write(retryBook);
  const game = { ...g, book: retryBook, w: retryBook.world };
  const retry = new IslandMemories(game);
  const rejected = async () => {
    const note = retry.page.items[0];
    retry.open({ kind: "forget", note });
    const pending = retry.forget(note);
    game.switching = true; // fail the guard inside the transaction
    await pending;
    game.switching = false;
    assert.match(retry.failure, /删除没有完成/);
    assert.equal(retry.panel?.note, note, "keep the original target until retry or cancel");
    assert.deepEqual((await store.readNotes(retryBook.id)).items, [note]);
  };
  const update = (revision, word) =>
    store.writeNotes(retryBook.id, revision, { items: [{ ...color, word }], paused: true }, () => true);
  await update(0, "blue");
  await retry.load();
  await rejected();
  await retry.cancelForget();
  assert.equal(retry.page.items[0].word, "blue");
  assert.equal(retry.failure, "");
  await rejected();
  const changed = await update(retry.page.revision, "purple");
  await retry.retryForget();
  assert.deepEqual(await store.readNotes(retryBook.id), changed, "never delete a newer preference");
  assert.deepEqual(retry.page, changed);
  assert.match(retry.message, /重新确认/);
  await rejected();
  game.book = other;
  await retry.retryForget();
  assert.deepEqual(await store.readNotes(retryBook.id), changed);
  game.book = retryBook;
  await retry.load();
  await rejected();
  const pendingRetry = retry.retryForget();
  retry.close();
  await pendingRetry;
  assert.deepEqual(
    await store.readNotes(retryBook.id),
    changed,
    "closing during the read cancels retry",
  );
  await rejected();
  const replaced = { ...changed, items: [{ ...color, word: "blue" }] };
  await dbPut(replaced, "memory/v1/" + retryBook.id);
  await retry.retryForget();
  assert.deepEqual(
    await store.readNotes(retryBook.id),
    replaced,
    "same key and revision, different content",
  );
  assert.match(retry.message, /重新确认/);
  await rejected();
  await retry.retryForget();
  const remaining = await store.readNotes(retryBook.id);
  assert.deepEqual(remaining.items, []);
  assert(remaining.paused, "retry must not resume memory");
  assert.equal(remaining.revision, changed.revision + 1);
  await store.removeWorld(retryBook.id);

  await checkShared({ server, store, id });
  release();
  await lock;
  delete navigator.locks;
  if (prev) globalThis.window = prev;
  else delete globalThis.window;
  console.log(
    "Island notes: opt-in, locks, stale writes, failed clears, old saves and deletion passed.",
  );
}
