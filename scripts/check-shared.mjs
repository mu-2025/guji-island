import assert from "node:assert/strict";

// A visit is a reminder, never an order. A shared event needs both the original
// engine receipt and a matching, locally recorded before/after scene.
export async function checkShared({ server, store, id }) {
  const { start, native } = await server.ssrLoadModule("/src/engine/library.ts");
  const { blank } = await server.ssrLoadModule("/src/engine/proposal.ts");
  const { edit } = await server.ssrLoadModule("/src/engine/changes.ts");
  const { remember } = await server.ssrLoadModule("/src/cinema/memory.ts");
  const { trace } = await server.ssrLoadModule("/src/engine/types.ts");
  const original = start("Test", "island", 123);
  const home = original.entities.find((e) => e.name === "Nest");
  const book = { id: id(), world: original };
  const plan = {
    kind: "visit",
    id: id(),
    house: home.id,
    born: home.born,
    since: original.serial,
    time: original.minute,
    done: false,
  };
  const work = blank("", "", [{ op: "change", id: home.id, data: { color: "#77c745" } }]);
  work.origin = "typed";
  work.paint = true;
  const after = structuredClone(original);
  const targets = edit(after, native, work, "Use that color for the roof.");
  const take = remember(original, after, work, targets, book.id);
  assert(take);
  assert.equal(take.roofOn, book.id, "replays must be attributable to this island");
  const item = after.archive.at(-1);
  assert.equal(item.status, "completed");
  const { localPainting, stillHere, paintingText, visitText, lastCaption } = await server.ssrLoadModule(
    "/src/engine/shared.ts",
  );
  const event = localPainting(book.id, after, item, take);
  assert.deepEqual(event, {
    kind: "paint",
    time: item.time,
    house: home.id,
    born: home.born,
    word: "green",
    turn: item.turn,
    take: item.take,
  });
  assert(!localPainting(id(), after, item, take));
  assert(!localPainting(book.id, after, item, { ...take, roofOn: undefined }));
  assert(!localPainting(book.id, after, item, { ...take, legacy: true }));
  assert(!localPainting(book.id, after, item, { ...take, targets: [home.id, "other"] }));
  assert(!localPainting(book.id, after, item, { ...take, before: take.after }));
  assert(!localPainting(book.id, after, { ...item, status: "failed" }, take));
  assert(!localPainting(book.id, { ...after, history: [] }, item, take));
  for (const bad of [
    (h) => (h.kind = "tree"),
    (h) => (h.data.size = 77),
    (h) => (h.data.hidden = true),
    (h) => (h.fx.color = "#77c745"),
    (h) => h.born++,
    (h) => (h.name = "Bud"),
  ]) {
    const fake = structuredClone(take);
    bad(fake.after.entities.find((e) => e.id === home.id));
    assert(!localPainting(book.id, after, item, fake));
  }
  assert.equal(stillHere(original, plan)?.name, "Nest");
  assert.equal(stillHere(after, plan)?.name, "Nest");
  assert.match(paintingText(after, event), /green.*green/i);
  const now = structuredClone(after);
  const blue = blank("", "", [{ op: "change", id: home.id, data: { color: "#508bef" } }]);
  blue.origin = "control";
  blue.paint = true;
  edit(now, native, blue, "调整屋顶颜色");
  assert.match(paintingText(now, event), /green.*blue/i);
  // A confirmed local edit supersedes the old caption, never the original conversation.
  assert.deepEqual(now.archive, after.archive);
  assert.equal(lastCaption(after).en, "Nest's roof is now green.");
  const painted = lastCaption(now);
  assert.equal(painted, now.history.at(-1));
  assert.equal(painted.operation, "paint");
  assert.equal(painted.en, "Nest's roof is now blue.");
  assert.equal(painted.title, "Nest 的屋顶已变成蓝色。");
  const covered = structuredClone(now);
  covered.entities.find((e) => e.id === home.id).fx.color = "#77c745";
  assert.equal(lastCaption(covered), undefined);
  const mismatched = structuredClone(now);
  mismatched.history.at(-1).en = "Nest's roof is now green.";
  assert.equal(lastCaption(mismatched), undefined);
  const later = structuredClone(now);
  trace(later, { actors: [], title: "", en: "", why: "", source: "player", operation: "move" });
  assert.equal(lastCaption(later).no, painted.no);
  later.entities.find((e) => e.id === home.id).data.color = "#ef7846";
  assert.equal(lastCaption(later), undefined, "don't restore an obsolete color after another edit");
  const failed = trace(later, {
    actors: [home.id],
    title: "未执行",
    en: "No action started.",
    why: "Test",
    source: "player",
    status: "failed",
  });
  assert.equal(lastCaption(later), failed);
  assert.equal(lastCaption({ ...now, history: [] }), undefined);
  assert(!stillHere(original, event)); // Undo past the action.
  assert(!stillHere({ ...after, archive: [] }, event));
  assert(!stillHere({ ...after, history: [] }, event));
  const replaced = structuredClone(now);
  for (let i = 0; i < 2; i++)
    trace(replaced, {
      actors: [home.id],
      title: "Test",
      why: "Test",
      en: "Test",
      source: "player",
      operation: "other",
    });
  assert(!stillHere(replaced, plan));
  assert(!stillHere(replaced, event));
  assert(!stillHere({ ...after, serial: after.serial + 190, history: [] }, plan));
  assert(!stillHere({ ...after, serial: plan.since - 1 }, plan));
  assert(!stillHere({ ...after, entities: after.entities.concat(home) }, plan));
  assert(!stillHere({ ...after, entities: after.entities.filter((e) => e.id !== home.id) }, plan));
  const { IslandMemories } = await server.ssrLoadModule("/src/engine/memories.ts");
  book.world = after;
  await store.write(book, { take });
  const g = {
    book,
    w: after,
    queue: [],
    repair: {},
    draft: "",
    notify() {},
    panel() {},
    leaveReplies() {},
    draftText(v) {
      this.draft = v;
    },
  };
  const m = new IslandMemories(g);
  await m.load();
  await m.inspect(item);
  assert.deepEqual(m.panel.note, event);
  await m.confirm(m.panel.note);
  await m.load();
  assert.equal(m.page.items.length, 1);
  await m.use(m.page.items[0]);
  await m.respond("What did we do together?");
  assert.match(m.selected.text, /green.*green/i);
  m.clear();
  m.visit(after.entities.find((e) => e.id === home.id));
  await m.confirm(m.panel.note);
  const visit = m.page.items[0];
  assert.equal(visit.kind, "visit");
  m.use(visit);
  await m.respond("What did we plan?");
  assert.match(m.selected.text, /Nest/);
  await m.respond("Go there.");
  assert.deepEqual(g.queue, []);
  assert.equal(g.w.orders?.length ?? 0, 0);
  m.clear();
  m.reset();
  await m.inspect(item);
  g.w = original;
  await m.confirm(m.panel.note);
  assert(!m.selected);
  assert.equal((await store.readNotes(book.id)).revision, 2);

  // A newer visit can be planned after the first one was completed.
  // Restoring the old one must not create a second open visit to the same house.
  g.w = after;
  await m.load();
  await m.done(m.page.items.find((n) => n.kind === "visit"));
  const cottage = stillHere(after, plan);
  m.visit(cottage);
  await m.confirm(m.panel.note);
  const active = m.page.items.find((n) => n.kind === "visit" && !n.done);
  const completed = m.page.items.find((n) => n.kind === "visit" && n.done);
  assert(active && completed && active.id !== completed.id);
  const revision = m.page.revision;
  await m.done(completed);
  assert.equal(m.page.revision, revision, "do not restore a duplicate visit");
  assert.match(m.message, /已经有约定/);
  assert.equal((await store.readNotes(book.id)).revision, revision);
  m.open({ kind: "forget", note: active });
  await m.forget(active);
  await m.done(m.page.items.find((n) => n.id === completed.id));
  await m.load();
  assert.equal(m.page.items.find((n) => n.id === completed.id).done, false);

  // Even two visible cottages with identical names and coordinates need different labels.
  const other = { ...cottage, id: "otherCottage" };
  const pair = { ...after, entities: [...after.entities, other] };
  const second = { ...plan, house: other.id };
  assert.equal(visitText(after, plan), "We planned to visit Nest.");
  assert.notEqual(visitText(pair, plan), visitText(pair, second));
  assert.notEqual(visitText(pair, { ...plan, done: true }), visitText(pair, { ...second, done: true }));
  assert.notEqual(paintingText(pair, event), paintingText(after, event));
  g.w = pair;
  m.visit(other);
  assert.equal(m.panel.note.house, other.id, "the other house can have its own plan");
  await m.confirm(m.panel.note);
  assert(!m.failure);
  assert.equal(m.page.items.filter((n) => n.kind === "visit" && !n.done).length, 2);
  m.choose("blue", "picker");
  await m.confirm(m.panel.note);
  m.use(m.page.items[0]);
  g.selected = other.id;
  m.respond("Use that color for the roof.");
  assert.match(m.selected.text, /Nest #2/);
  g.w = { ...pair, entities: pair.entities.filter((e) => e !== cottage) };
  m.paint();
  assert.match(m.selected.text, /重新选择/, "the preview label changed");
  assert.equal(other.data.color, "#77c745");
  assert.deepEqual(g.queue, []);
  await store.removeWorld(book.id);

  // Confirm between two autosaves. Read the stored world immediately, without
  // letting the clock tick, for both a new visit and a replacement.
  const fresh = { id: id(), world: structuredClone(original) };
  await store.write(fresh);
  const island = { ...g, book: fresh, w: fresh.world, speed: 1 };
  const visits = new IslandMemories(island);
  await visits.load();
  const first = structuredClone(fresh.world);
  const target = fresh.world.entities.find((e) => e.id === home.id);
  const neighbor = { ...target, id: "otherHouse", name: "Bud" };
  fresh.world.entities.push(neighbor);
  let prior;
  for (const house of [target, neighbor]) {
    fresh.world.minute += 10;
    trace(fresh.world, { actors: [], title: "", en: "", why: "", source: "player", operation: "move" });
    visits.visit(house, prior);
    await visits.confirm(visits.panel.note);
    assert(!visits.failure);
    const restored = await store.getWorld(fresh.id);
    const { items } = await store.readNotes(fresh.id);
    assert.equal(items.length, 1);
    assert.equal(stillHere(restored.world, items[0])?.id, house.id, "visit after immediate reload");
    assert.deepEqual(restored.world, fresh.world);
    const [, summaries] = await store.open();
    assert.equal(summaries.find((s) => s.id === fresh.id).time, fresh.world.minute);
    assert(!stillHere(first, items[0]), "undo must not revive a future appointment");
    assert(!stillHere({ ...restored.world, minute: items[0].time - 1 }, items[0]));
    if (prior) assert.equal(items[0].id, prior.id);
    prior = visits.page.items[0];
  }
  const checkpoint = await store.getWorld(fresh.id);
  fresh.world.minute++;
  visits.choose("green", "picker");
  await visits.confirm(visits.panel.note);
  assert.deepEqual(await store.getWorld(fresh.id), checkpoint, "color saves leave the world alone");
  await assert.rejects(
    store.writeNotes(fresh.id, visits.page.revision, visits.page, () => true, book),
    /切换/,
  );
  const newer = await store.writeNotes(fresh.id, visits.page.revision, visits.page, () => true);
  visits.visit(
    target,
    visits.page.items.find((n) => n.kind === "visit"),
  );
  await visits.confirm(visits.panel.note);
  assert.match(visits.failure, /没有保存成功/);
  assert.deepEqual(await store.readNotes(fresh.id), newer);
  assert.deepEqual(await store.getWorld(fresh.id), checkpoint, "a conflict must not advance the world");
  await store.removeWorld(fresh.id);

  console.log(
    "Shared island notes: explicit plans, recorded changes, superseded colors, undo and identity checks passed.",
  );
}
