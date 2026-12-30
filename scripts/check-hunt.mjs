import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  mode: "lite",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
try {
  const use = (p) => server.ssrLoadModule("/src/" + p + ".ts");
  const { start, native, make } = await use("engine/library");
  const { edit, applyOp } = await use("engine/changes");
  const { advance } = await use("engine/rules");
  const { one, distance } = await use("engine/types");
  const { validateHunts } = await use("engine/living/hunt");
  const { quick } = await use("bridge/fast");
  const { design } = await use("collection/index");
  const { mobileDesign } = await use("engine/living/body-plan");
  const croc = design("crocodile"),
    shark = design("shark"),
    reef = design("fish"),
    school = mobileDesign("fins");
  const lib = { ...native, ...Object.fromEntries([croc, shark, reef, school].map((s) => [s.kind, s])) };
  const fixture = (species = croc, prey = reef) => {
    const w = start("lagoon", "island", 751);
    const h = make(w, species, 7, 4, { id: "jaws", data: { hunger: 80 } });
    const f = make(w, prey, -7, 4, { id: "coral", data: { color: "#eb6251" } });
    const n = make(w, reef, 5, 5, { id: "gold", data: { color: "#ffcb45" } });
    return { w, h, f, n };
  };
  const step = (w) => advance(w, lib, []);
  const order = (w, text, selected) => {
    const work = quick(w, lib, text, selected);
    assert.equal(work.ops[0]?.op, "hunt");
    edit(w, lib, { ...work, origin: "typed" }, text);
  };
  const phrase = "Let the crocodile eat the red fish.";
  {
    const { w, h, f, n } = fixture();
    edit(
      w,
      lib,
      {
        ops: [],
        species: [],
        laws: [
          {
            id: "mouth",
            title: "张嘴",
            en: "Open wide",
            code: "if(called) show(all[0],{jawOpen:1});",
            cues: [phrase, "Only chase"],
          },
        ],
        cn: "测试",
        en: "test",
      },
      "test",
    );
    assert.equal(quick(w, lib, "Only chase").ops[0].op, "signal");
    for (const text of [
      "Don't let the crocodile eat the fish.",
      "Can the crocodile eat fish?",
      "Crocodile eat fish?",
      "Let the crocodile chase the fish.",
      "Crocodile eat fish and dance",
      "When I clap, make the crocodile eat fish",
      "Make the crocodile eat fish food.",
    ])
      assert.notEqual(quick(w, lib, text)?.ops?.[0]?.op, "hunt", text);
    for (const text of [
      "Crocodile, eat a small fish!",
      "Alligator eating fish right now",
      "I want the crocodile to eat a fish",
      "The crocodile eating the fish",
    ])
      assert.equal(quick(w, lib, text).ops[0].target, n.id);
    assert.equal(quick(w, lib, "Let the crocodile eat the fish.", f.id).ops[0].target, f.id);
    assert.equal(quick(w, lib, "Let the crocodile eat the blue fish.").ops.length, 0);
    order(w, phrase, n.id);
    assert.equal(w.laws[0].signal, undefined);
    const originalGap = distance(h, f);
    for (let i = 0; i < 31; i++) step(w);
    assert(distance(h, f) < originalGap && one(w, f.id) && !h.data.lastMeal);
    let bite;
    for (let i = 0; i < 90 && h.hunt; i++) {
      const event = step(w);
      if (h.hunt?.bite === 2) {
        assert(f.fx.size < 1 && h.fx.jawOpen > 0 && !h.data.lastMeal);
        bite = JSON.parse(JSON.stringify(w));
      }
      if (event) assert.match(event.en, / ate /);
    }
    assert(bite);
    validateHunts(bite);
    for (const island of [w, bite]) {
      for (let i = 0; i < 10; i++) step(island);
      const eater = one(island, h.id);
      assert.equal(eater.hunt, undefined);
      assert.equal(eater.data.lastMeal, f.name);
      assert.equal(eater.data.hunger, 31);
      assert(!one(island, f.id) && one(island, n.id));
      assert.equal(
        island.history.filter((e) => e.en.includes(" ate ") && e.actors.includes(h.id)).length,
        1,
      );
      assert.equal(quick(island, lib, phrase).ops.length, 0);
    }
  }
  for (const type of [croc, shark]) {
    const { w, h, f, n } = fixture(type, school);
    order(w, "Let the " + type.slug + " eat the red fish.");
    const before = f.x;
    for (let i = 0; i < 240 && h.hunt; i++) step(w);
    assert.notEqual(f.x, before);
    assert(!one(w, f.id) && one(w, n.id) && h.data.lastMeal === f.name);
  }
  for (const block of [{ visible: false }, { edible: false }, { y: 5 }]) {
    const { w, h, f, n } = fixture();
    order(w, phrase);
    Object.assign(f.data, block);
    for (let i = 0; i < 100; i++) step(w);
    assert(!h.hunt && !h.data.lastMeal && one(w, f.id) && one(w, n.id));
  }
  {
    const { w, h, f } = fixture();
    const other = make(w, shark, 7, 3);
    assert.throws(() => applyOp(w, lib, { op: "hunt", id: h.id, target: "guji" }));
    f.movable = false;
    assert.equal(quick(w, lib, phrase).ops.length, 0);
    f.movable = true;
    order(w, phrase);
    assert.throws(() => applyOp(w, lib, { op: "hunt", id: other.id, target: f.id }));
    const fake = structuredClone(w);
    one(fake, h.id).hunt.target = "guji";
    assert.throws(() => validateHunts(fake));
    applyOp(w, lib, { op: "remove", id: f.id });
    make(w, reef, 6, 4, { id: f.id });
    for (let i = 0; i < 10; i++) step(w);
    assert(!h.hunt && !h.data.lastMeal && one(w, f.id));
  }
  console.log(
    "Hunt: intent, legacy cues, bite, reload, schooling, cancellation and single consumption passed",
  );
} finally {
  await server.close();
}
