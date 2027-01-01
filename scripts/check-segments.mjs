import assert from "node:assert/strict";

export async function checkSegments({ fixture, reply, scenes, connectionId, dialogue, site }) {
  const f = fixture();
  const first = "My favorite color is purple.";
  const send = (t) => f.send(t, reply([], "That sounds good.", "听起来很好。"));
  for (const line of [
    "Why that color?",
    "Actually, green instead.",
    "Why?",
    "Go on.",
    "What color did I choose?",
  ])
    await send(line);
  assert.equal(f.g.replyTo, undefined);
  assert.equal(f.queue.follow.active, undefined);
  assert.equal(f.queue.follow.offer?.choice, "green", "only one confirmed choice can cross a break");
  const boundary = scenes.length;
  f.queue.follow.resume(connectionId);
  assert.equal(f.queue.follow.active.used, 0);
  assert(!f.g.replyTo);
  await send("What color did I choose?");
  assert.match(f.g.words.en, /green/);
  await send("Actually, blue instead.");
  assert.equal(f.commits.length, 5);
  await send("What color did I say?");
  assert.match(f.g.words.en, /blue/);
  await send("Use that color for the roof.");
  assert.equal(f.g.w.entities.find((e) => e.id === "house").data.color, "#508bef");
  await send("Make it brighter.");
  assert(!f.queue.follow.active);
  assert.equal(f.queue.follow.offer.choice, "blue");
  f.queue.follow.resume(connectionId);
  await send("Not blue.");
  await send("Use that color for the roof.");
  assert.equal(f.queue.follow.active.used, 1);
  assert.equal(f.commits.length, 7);
  await send("New topic.");
  assert.equal(scenes.length, boundary);
  assert.equal(dialogue(f.g.replyTo).used, 1);
  await send("Why is the moon round?");
  assert.deepEqual(scenes.at(-1).conversation, []);
  assert.deepEqual(scenes.at(-1).recent, []);
  assert(!scenes.at(-1).replyTo);
  assert(!JSON.stringify(scenes.at(-1)).includes(first));
  const a = fixture();
  await a.send("New topic.", reply());
  for (const line of ["Tell me about birds.", "Why?", "Go on.", "Tell me more.", "Continue."])
    await a.send(line, reply([], "Birds have feathers.", "鸟有羽毛。"));
  assert(!a.g.replyTo);
  const count = scenes.length;
  a.queue.follow.resume(connectionId);
  assert.equal(scenes.length, count);
  await a.send("Why?", reply([]));
  const s = scenes.at(-1);
  assert.equal(s.replyTo.request, "Continue.");
  assert.equal(s.replyTo.original, "Continue.");
  assert.equal(s.replyTo.answer, "Birds have feathers.");
  assert.deepEqual(s.conversation, []);
  assert.deepEqual(s.recent, []);
  assert.equal(dialogue(a.g.replyTo).used, 1);
  await a.send("What next?", reply([]));
  assert.equal(scenes.at(-1).conversation.length, site ? 0 : 1);
  for (const method of ["exit", "leave", "switch", "change"]) {
    const b = fixture();
    for (let i = 0; i < 5; i++) await b.send("Why?", reply());
    assert(b.queue.follow.offer);
    if (method === "exit") b.queue.follow.exit();
    if (method === "leave") b.queue.leaveReplies();
    if (method === "change") b.g.selectionVersion++;
    b.queue.follow.resume(method === "switch" ? 55 : connectionId);
    assert(!b.queue.follow.active && !b.g.replyTo && !b.queue.follow.offer);
  }
}
