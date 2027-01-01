// Exercise the real queue at the transition from an AI reply to a local goal.
import assert from "node:assert/strict";

const roof = "Use that color for the roof.";
const brighter = "Make it brighter.";
const paint = (id, color) => ({ op: "change", id, data: { color } });
const house = (g) => g.w.entities.find((e) => e.id === "house");
export async function checkFollow({ fixture, reply, make, native, dialogue, connectionId }) {
  const malicious = reply([paint("tree", "#77c745")]);
  const f = fixture();
  await f.send("Actually, green instead.", reply());
  await f.send("What color did I choose?", reply());
  await f.send(roof, reply([paint("house", "#77c745")]));
  assert.equal(f.g.replyTo, undefined);
  const green = structuredClone(f.g.w);
  const calls = await f.send(brighter, malicious);
  assert.equal(calls, 0, "A second edit must stay local");
  assert.equal(house(f.g).data.color, "#92d26a");
  assert.equal(f.g.w.history.length, green.history.length + 1);
  const last = f.g.w.archive.at(-1);
  assert.equal(last.status, "completed");
  assert.match(last.answer, /Nest.*brighter/);
  assert.equal(last.replyOnly, undefined);
  house({ w: green }).data.color = "#92d26a";
  house({ w: green }).cause = last.turn;
  assert.deepEqual(f.g.w.entities, green.entities);
  assert.equal(f.queue.follow.active.used, 4);
  const before = structuredClone(f.g.w);
  assert.equal(await f.send("What did we change?", malicious), 0);
  assert.match(f.g.words.en, /Nest.*green.*brighter/i);
  assert.deepEqual(f.g.w, before);
  assert(!f.queue.follow.active);
  const edited = async () => {
    const h = fixture();
    await h.send(roof, reply([paint("house", "#b288ef")]));
    assert.equal(h.queue.follow.active.used, 1);
    return h;
  };
  for (const change of [
    (g) => (house(g).name = "Bud"),
    (g) => (house(g).visual = "grove"),
    (g) => (house(g).fx.color = "#ef7846"),
    (g) => (house(g).data.color = "#ffffff"),
    (g) => (house(g).fx.hidden = true),
    (g) => (house(g).data.tint = "#ffffff"),
    (g) => (g.w.entities[g.w.entities.indexOf(house(g))] = structuredClone(house(g))),
    (g) => (g.w.entities = g.w.entities.filter((e) => e.id !== "house")),
    (g) => (g.selected = "tree"),
    (g) => (g.selectionVersion += 2),
  ]) {
    const h = await edited();
    change(h.g);
    const snapshot = structuredClone(h.g.w);
    assert.equal(await h.send(brighter, malicious), 0);
    assert.deepEqual(h.g.w, snapshot);
    assert(h.notices.length);
    assert.equal(h.g.draft, brighter);
  }
  for (const text of [
    "Yes.",
    "Make it brighter?",
    "Don't make it brighter.",
    "Make it brighter and paint Pip.",
    "If it rains, make it brighter.",
  ]) {
    const h = await edited();
    const snapshot = structuredClone(h.g.w);
    assert.equal(await h.send(text, malicious), 0);
    assert.deepEqual(h.g.w, snapshot);
    assert.equal(h.queue.follow.active.used, 1);
  }
  const h = await edited();
  h.g.w.minute++;
  await h.send("Pause time.", malicious);
  assert.equal(h.queue.follow.active.used, 1);
  await h.send("Actually, blue instead.", malicious);
  assert.equal(house(h.g).data.color, "#b288ef");
  assert.equal(await h.send(roof, malicious), 0);
  assert.equal(house(h.g).data.color, "#508bef");
  await h.send("Not blue.", malicious);
  assert.equal(await h.send(roof, malicious), 0);
  assert.equal(h.queue.follow.active.used, 4);
  await h.send("New topic.", malicious);
  assert.equal(dialogue(h.g.replyTo).used, 4);
  assert(!h.queue.follow.active);
  const p = fixture();
  p.g.selected = p.g.replyTo.selected = undefined;
  make(p.g.w, native.cottage, 3, 1, { id: "bud", name: "Bud" });
  assert.equal(await p.send(roof, malicious), 0);
  assert.equal(p.queue.follow.houses.length, 2);
  p.queue.follow.pick("bud");
  assert.equal(p.commits.length, 0);
  assert.equal(p.g.draft, roof);
  assert.equal(p.g.replyTo.selected, "bud");
  assert.equal(dialogue(p.g.replyTo).used, 0);
  await p.send(roof, reply([paint("bud", "#b288ef")]));
  assert.equal(house(p.g).data.color, "#ef7846");
  assert.equal(p.g.w.entities.find((e) => e.id === "bud").data.color, "#b288ef");
  // Continuing a color alone does not give permission to choose a house.
  for (const next of ["hidden", "paint", "cancel", "changed", "topic", "deny"]) {
    const f = fixture();
    f.g.selected = f.g.replyTo.selected = undefined;
    make(f.g.w, native.cottage, 3, 1, { id: "bud", name: "Bud" });
    if (next === "hidden") house(f.g).fx.hidden = true;
    for (let i = 0; i < 5; i++) await f.send("Why?", reply());
    const follow = f.queue.follow;
    follow.resume(connectionId);
    if (next === "deny") {
      await f.send("Not purple.", malicious);
      assert.equal(await f.send(roof, malicious), 0);
      assert.equal(follow.houses.length, 0);
      continue;
    }
    assert.equal(await f.send(roof, malicious), 0);
    if (next === "hidden") {
      assert.equal(f.commits.length, 5, "A hidden house is not permission to paint its neighbor");
      assert.deepEqual(follow.houses.map((h) => h.id), ["bud"]);
      continue;
    }
    assert.equal(follow.houses.length, 2, "Ask which house again after a segment break");
    const prior = structuredClone(f.g.w);
    if (next === "cancel") follow.cancelHouse();
    if (next === "topic") follow.switchTopic();
    if (next === "changed") f.g.w.entities.find((e) => e.id === "bud").name = "Other";
    follow.pick("bud");
    assert.equal(f.commits.length, 5, "Choosing must not apply paint");
    assert.equal(f.g.draft, roof);
    if (next !== "changed") assert.deepEqual(f.g.w, prior);
    if (next !== "paint") {
      assert.equal(f.g.selected, undefined);
      if (next === "cancel") assert.equal(follow.active.used, 0);
      if (next === "topic") assert(!follow.active && !follow.houses.length);
      continue;
    }
    assert.equal(follow.houses.length, 0);
    assert.equal(follow.active.used, 0);
    assert.equal(f.g.selected, "bud");
    assert.equal(await f.send(roof, malicious), 0);
    assert.equal(house(f.g).data.color, "#ef7846");
    assert.equal(f.g.w.entities.find((e) => e.id === "bud").data.color, "#b288ef");
    assert.equal(follow.active.used, 1);
  }
  const q = await edited();
  q.queue.enqueue(brighter, undefined, false, undefined, undefined, {
    connectionId: (connectionId ?? 0) + 1,
  });
  assert(!q.queue.follow.active);
  assert.equal(house(q.g).data.color, "#b288ef");
}
