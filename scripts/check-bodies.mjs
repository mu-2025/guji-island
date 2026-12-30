import assert from "node:assert/strict";

// Everything in this test is synthetic. No profile, network or existing save.
export async function checkBodies(use, mod) {
  const { quick } = await use("bridge/fast");
  const { parse, blank } = await use("bridge/protocol");
  const { blueprint } = await use("engine/living/blueprint");
  const { mobileDesign } = await use("engine/living/body-plan");
  const { refit, refitOffer } = await use("engine/living/refit");
  const { moveGroups } = await use("engine/living/groups");
  const { distance, visual, one } = await use("engine/types");
  const { start, make, native } = await use("engine/library");
  const { edit, inspectWork } = await use("engine/changes");
  const { elevation } = await use("engine/position");
  const { prepare } = await use("engine/revisions");
  const { advance } = await use("engine/rules");
  const { simulate } = await use("repair/simulate");
  function apply(w, lib, work) {
    prepare(w, lib, work);
    const library = inspectWork(work, lib);
    const models = edit(w, library, work, "Synthetic test");
    const trial = simulate(mod, {
      world: w,
      library,
      models: models.slice(0, 1),
      rules: [],
      intent: "Group",
    });
    assert.deepEqual(trial.faults, []);
    return { library, members: models.map((id) => one(w, id)) };
  }
  const w = start("Example", "island", 23);
  const lib = { ...native };
  for (const [kind, en, tags] of [
    ["hunter", "Reef shark", ["shark", "fish", "predator"]],
    ["house", "Bird house", ["bird", "garden"]],
    ["vehicle", "Cargo ship", ["cargo", "water", "transport"]],
  ]) {
    const spec = (lib[kind] = { ...native.rock, kind, en, tags, aliases: undefined, title: "样品" });
    make(w, spec, -7, 0);
  }
  assert.equal(quick(w, lib, "i want more fish").ops[0].kind, mobileDesign("fins").kind);
  assert.equal(quick(w, lib, "Give me more fish.").ops[0].kind, mobileDesign("fins").kind);
  assert.equal(quick(w, lib, "Add more birds.").ops[0].kind, mobileDesign("wings").kind);
  assert.equal(quick(w, lib, "Add more sharks.").ops[0].kind, "hunter");
  for (const request of [
    "Add more cargo",
    "Give me more fruit",
    "Add more water",
    "Make the fish blue",
    "Add more fish with wings",
    "Add a flock of fish",
    "Add more fish and a boat",
  ])
    assert.equal(quick(w, lib, request), undefined, request);
  const house = w.entities.find((e) => e.kind === "cottage");
  assert.equal(quick(w, lib, "Make the cottage blue").ops[0].id, house.id);
  assert.equal(quick(w, lib, "Add a tree").ops[0].kind, "grove");
  const makeReply = (en, habitat, anatomy) =>
    "@@blueprint " +
    JSON.stringify({ kind: "blue", title: en, en, template: "animal", anatomy }) +
    "\n@@world\n" +
    JSON.stringify([{ op: "create", kind: "blue", count: 8, data: { habitat } }]);
  for (const [en, habitat, plan] of [
    ["School of fish", "water", "fins"],
    ["Flock of birds", "air", "wings"],
    ["Rain sprite", "air", "wings"],
    ["Sea sprite", "water", "fins"],
  ]) {
    const test = start("Body", "island", 10);
    const work = parse(makeReply(en, habitat, en.includes("sprite") ? { plan } : {}));
    const { library, members } = apply(test, native, work);
    assert.equal(members.length, 8);
    assert(
      members.every((e) => e.role === "object" && !e.data.autonomy && e.data.groupId === members[0].id),
    );
    assert(!library.blue.source.includes("hipfront"));
    assert.equal(library.blue.defaults.locomotion, plan === "fins" ? "swim" : "fly");
    assert.equal(new Set(members.map((e) => e.data.beatPhase)).size, 8);
  }
  assert.throws(() => parse(makeReply("Fish", "air", { plan: "fins" })), /移动方式/);
  // A non-fish aquatic design must not be replaced with a generic fish.
  const unusual = parse(makeReply("Octopus", "water", {}));
  const sea = start("Sea", "island", 1);
  prepare(sea, native, unusual);
  const custom = inspectWork(unusual, native);
  const ids = edit(sea, custom, unusual, "Synthetic test");
  const diagnosis = simulate(mod, {
    world: sea,
    library: custom,
    models: [ids[0]],
    rules: [],
    intent: "Sea",
  });
  assert.match(diagnosis.modelFaults[0].error, /Land animal/);

  // A time-stopped island may have separate commands at the same minute.
  const old = blueprint({ kind: "groupTest", title: "鱼群", en: "School of fish", template: "animal" });
  const before = start("Old", "island", 23);
  const actors = { ...native, groupTest: old };
  const batch = () =>
    edit(
      before,
      actors,
      blank("Group", "小鱼", [{ op: "create", kind: old.kind, count: 4, data: { habitat: "water" } }]),
      "Synthetic test",
    );
  const first = batch(),
    other = batch();
  one(before, first[1]).movable = false;
  one(before, first[2]).data.hidden = true;
  const subject = one(before, first[0]);
  assert.equal(refitOffer(before, actors, subject).members.length, 2);
  const saved = structuredClone(before);
  const { library, members } = apply(before, actors, refit(before, actors, subject));
  assert.deepEqual(
    members.map((e) => e.id),
    [first[0], first[3]],
  );
  for (const id of [first[1], first[2], ...other]) assert.deepEqual(one(saved, id), one(before, id));
  assert.equal(library.groupTest.source, old.source);
  assert.notEqual(visual(subject), old.kind);
  assert.equal(subject.name, one(saved, subject.id).name);
  assert.equal(subject.data.color, one(saved, subject.id).data.color);
  assert.equal(quick(before, library, "Add more fish.").ops[0].data.groupId, subject.data.groupId);
  assert.equal(refitOffer(before, library, subject), undefined);

  let frames = 0;
  for (const [group, rocks] of [
    ["school of fish", false],
    ["school of fish", true],
    ["flock of birds", false],
  ]) {
    const world = start("Flocking", "island", 91);
    if (rocks) make(world, native.isle, 7.12, 0);
    const { library, members } = apply(world, native, quick(world, native, "Add a " + group + "."));
    const fly = group.includes("bird");
    const origin = structuredClone(members);
    for (let i = 0; i < 1440; i++) {
      advance(world, library, []);
      for (const e of members) {
        if (!fly) assert.equal(elevation(world, e.x, e.z), 0);
        assert(Number.isFinite(e.facing));
        assert.equal(e.action, fly ? "fly" : "swim");
        assert(Math.abs(e.x) <= 18 && Math.abs(e.z) <= 18);
        for (const q of members)
          if (q !== e) {
            assert(distance(e, q) > 0.51);
            assert(distance(e, q) < 5.9);
          }
        frames++;
      }
      if (i === 70) assert(members.every((e, j) => distance(e, origin[j]) > 3));
    }
    members[0].movable = false;
    members[1].data.still = true;
    members[2].data.visible = false;
    members[3].data.anchor = "guji";
    members[4].dest = { x: 0, z: 0 };
    members[5].data.speed = 0;
    const prior = structuredClone(members);
    moveGroups(world, library, new Set([members[6].id]));
    assert.deepEqual(members.slice(0, 7), prior.slice(0, 7));
    assert(distance(members[7], prior[7]) > 0);
  }
  console.log(
    "Creation identity, independent body parts, old batches and group movement passed:",
    frames,
    "member steps",
  );
}
