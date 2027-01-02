// Exercise verified roof brightening, multi-cottage picking, and non-blocking continuous chat.
import assert from "node:assert/strict";

const roof = "Use that color for the roof.";
const brighter = "Make it brighter.";
const paint = (id, color) => ({ op: "change", id, data: { color } });
const house = (g) => g.w.entities.find((e) => e.id === "house");

export async function checkFollow({ fixture, reply, make, native, connectionId }) {
  const malicious = reply([paint("tree", "#77c745")]);

  // 1. Continuous dialogue: prefer green -> paint roof -> unrelated chat -> brighten locally ->
  // unrelated chat -> summarize, without losing follow-up state or trapping the player.
  const f = fixture();
  await f.send("Actually, green instead.", reply());
  await f.send("What color did I choose?", reply());
  await f.send(roof, reply([paint("house", "#77c745")]));
  assert.equal(f.g.replyTo, undefined);
  assert.equal(await f.send("Why is the sky blue?", reply([], "Sunlight scatters.", "阳光散射。")), 1);
  assert.equal(f.g.w.archive.at(-1).answer, "Sunlight scatters.");
  const green = structuredClone(f.g.w);
  const calls = await f.send(brighter, malicious);
  assert.equal(calls, 0, "A second edit must stay local even after unrelated dialogue");
  assert.equal(house(f.g).data.color, "#92d26a");
  assert.equal(f.g.w.history.length, green.history.length + 1);
  const last = f.g.w.archive.at(-1);
  assert.equal(last.status, "completed");
  assert.match(last.answer, /Nest.*brighter/);
  assert.equal(last.replyOnly, undefined);
  house({ w: green }).data.color = "#92d26a";
  house({ w: green }).cause = last.turn;
  assert.deepEqual(f.g.w.entities, green.entities);
  assert.equal(await f.send("What about the sea?", reply([], "The sea is calm.", "海面很平静。")), 1);
  const before = structuredClone(f.g.w);
  assert.equal(await f.send("What did we change?", malicious), 0);
  assert.match(f.g.words.en, /Nest.*green.*brighter/i);
  assert.deepEqual(f.g.w, before);

  // 2. Any mutation to the cottage invalidates local brightening.
  const edited = async () => {
    const h = fixture();
    await h.send(roof, reply([paint("house", "#b288ef")]));
    assert(h.queue.follow.roof);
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
    (g) => (g.w.entities = g.w.entities.filter((e) => e.id === "tree")),
    (g) => (g.selected = "tree"),
  ]) {
    const h = await edited();
    change(h.g);
    const snapshot = structuredClone(h.g.w);
    assert.equal(await h.send(brighter, malicious), 0);
    assert.deepEqual(h.g.w, snapshot);
    assert(h.notices.length);
    assert.equal(h.g.draft, brighter);
  }

  // 3. Questions and negations never trigger brightening or writes;
  // compound requests skip local brightening and proceed normally.
  for (const text of [
    "Yes.",
    "Make it brighter?",
    "Don't make it brighter.",
  ]) {
    const h = await edited();
    const snapshot = structuredClone(h.g.w);
    await h.send(text, malicious);
    assert.deepEqual(h.g.w, snapshot);
  }
  {
    const h = await edited();
    assert.equal(await h.send("Make it brighter and paint Pip.", malicious), 1);
    assert.equal(house(h.g).data.color, "#b288ef", "Compound edit must not trigger local brightening");
  }

  // 4. Multi-cottage disambiguation picker without auto-submitting.
  const p = fixture();
  p.g.selected = undefined;
  make(p.g.w, native.cottage, 3, 1, { id: "bud", name: "Bud" });
  assert.equal(await p.send(roof, malicious), 0);
  assert.equal(p.queue.follow.houses.length, 2);
  p.queue.follow.pick("bud");
  assert.equal(p.commits.length, 0);
  assert.equal(p.g.draft, roof);
  assert.equal(p.g.selected, "bud");
  await p.send(roof, reply([paint("bud", "#b288ef")]));
  assert.equal(house(p.g).data.color, "#ef7846");
  assert.equal(p.g.w.entities.find((e) => e.id === "bud").data.color, "#b288ef");

  // 5. Connection switch invalidates previous roof target.
  const q = await edited();
  q.queue.enqueue(brighter, undefined, false, undefined, undefined, {
    connectionId: (connectionId ?? 0) + 1,
  });
  assert(!q.queue.follow.roof);
  assert.equal(house(q.g).data.color, "#b288ef");
}
