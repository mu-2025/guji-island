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
  const { prepare } = await use("engine/revisions");
  const { inspectWork, edit } = await use("engine/changes");
  const { parse } = await use("bridge/protocol");
  const { one } = await use("engine/types");
  const apply = (w, work, request, selected) => {
    work.origin = "typed";
    prepare(w, native, work, selected, request);
    const lib = inspectWork(work, native);
    const ids = edit(w, lib, work, request);
    return { ids, lib };
  };
  const create = (id, name, kind = "visitor", extra = []) =>
    parse(
      '@@reply {"en":"Hi","cn":"好"}\n@@blueprint ' +
        JSON.stringify({ kind, template: "animal", en: "Visitor", title: "访客" }) +
        "\n@@world\n" +
        JSON.stringify([{ op: "create", id, kind, name }, ...extra]),
    );
  for (const phrase of [
    "Create a woodland visitor.",
    "Build a little resident.",
    "A new visitor.",
    "A woodland visitor.",
  ]) {
    const w = start("test", "blank", 10);
    const tree = make(w, native.grove, 2, 1, { id: "old", name: "Amber" });
    const work = create("amber", "Amber", "visitor", [
      { op: "change", id: "amber", data: { hunger: 63 } },
    ]);
    const { ids } = apply(w, work, phrase, "old");
    assert.equal(one(w, "amber").data.hunger, 63);
    assert(!tree.visual);
    assert(!ids.includes("old"));
    assert.equal(tree.role, "plant");
  }
  {
    const w = start("test", "blank", 1);
    const q = make(w, native.puff, 2, 0, { name: "First", id: "old" });
    const work = create("old", "First");
    apply(w, work, "Create another pet", "old");
    assert.equal(w.entities.length, 3);
    assert.equal(q.visual, undefined);
    assert.notEqual(work.ops[0].id, "old");
    const revise = parse(
      '@@reply {"en":"OK","cn":"好"}\n@@revise {"id":"old"}\nroot.add(new THREE.Mesh());\n@@world\n[]',
    );
    apply(w, revise, "Change its ears", "old");
    assert(q.visual);
    assert.equal(w.entities.length, 3);
  }
  {
    const w = start("test", "blank", 42);
    const old = make(w, native.grove, 1, 1, { id: "old", name: "Amber" });
    const work = create("old", "Amber", "visitor", [{ op: "change", id: "old", data: { size: 2 } }]);
    assert.throws(() => apply(w, work, "Create another visitor."), /区分/);
    assert(!old.visual);
  }
  console.log("Identity: new names, id collisions, scoped references and explicit revisions passed.");

  const { semanticView, offers, appetite } = await use("engine/living/semantics");
  const { advance, describe } = await use("engine/rules");
  const { consider } = await use("engine/living/brain");
  const { attr } = await use("engine/types");
  for (const [resource, group, diet, match] of [
    ["star_pear", "fruit", "FRUITS", true],
    ["dune_petals", "lunar-nectar", "Lunar Nectar", true],
    ["tuber", "root", "vegetables", true],
    ["nut", "", "seed", true],
    ["blue_pear", "fruit", "meat", false],
    ["sand", "", "berries", false],
    ["berries", "", "fruit", true],
    ["carrots", "", "carrot", true],
  ]) {
    const w = start("test", "blank", 12);
    const a = make(w, native.puff, -1, 0, { data: { autonomy: true, hunger: 90, diet, energy: 80 } });
    const q = make(w, native.gem, 1, 0, {
      data: { food: resource, foodGroups: group, solid: false, servings: 1 },
    });
    assert.equal(appetite(a)(semanticView(q).labels).allowed, match);
    for (let i = 0; i < 110; i++) advance(w, native, []);
    assert.equal(q.data.servings === 0, match, diet);
  }
  {
    const w = start("test", "blank", 1);
    const a = make(w, native.puff, -1, 0, {
      data: { autonomy: true, hunger: 90, diet: "fruit", likes_berries: 99, likes_fruit: 30 },
    });
    const q = make(w, native.gem, 1, 0, { data: { food: "berry", servings: 1 } });
    assert.equal(appetite(a)(semanticView(q).labels).preference, 99);
    a.data.avoid = "berries";
    assert(!appetite(a)(semanticView(q).labels).allowed);
    q.data.fresh = 0;
    assert(!offers(q, "food"));
    assert(!consider(w, native, a).goal);
    q.data.fresh = 90;
    q.data.servings = 0;
    assert(!offers(q, "food"));
    q.data.provides = "water, food, shelter, heat, rune";
    assert(!offers(q, "food"));
    assert(offers(q, "water") && offers(q, "rest") && offers(q, "heat") && offers(q, "rune"));
    assert(describe(q).offers.includes("water"));
    a.data.thirst = 100;
    assert.equal(consider(w, native, a).intent, "drink");
    const op = {
      op: "relate",
      id: "hydrate",
      control: {
        to: a.id + ".glow",
        value: 1,
        when: [{ read: q.id + ".offers_rune", op: "eq", value: true }],
      },
    };
    apply(w, { ops: [op], laws: [], species: [], cn: "", en: "" }, "test");
    advance(w, native, []);
    assert.equal(attr(a, "glow"), 1);
    q.data.provides = "";
    advance(w, native, []);
    assert(!attr(a, "glow"));
  }
  let fed = 0;
  for (let i = 1; i <= 30; i++) {
    const w = start("test", "island", i);
    const a = make(w, native.puff, -1, 1, {
      data: { autonomy: true, hunger: 88, diet: "fruit", energy: 80 },
    });
    for (let t = 0; t < 400 && !a.data.lastMeal; t++) advance(w, native, []);
    if (a.data.lastMeal) fed++;
  }
  assert.equal(fed, 30);
  console.log(
    "Semantics: nested, open-world and negative matches, cross-system capabilities, natural feeding",
    fed,
    "/30",
  );

  {
    const w = start("test", "island", 42),
      q = w.entities.find((q) => q.kind === "grove"),
      before = { x: q.x, z: q.z };
    const base = structuredClone(w);
    const work = create("animal", "Example");
    Object.assign(work.ops[0], before);
    apply(w, work, "Create a new resident.");
    assert(w.history.at(-1).facts[0].includes("自动避让"));
    assert.equal(q.x, before.x);
    for (const explicit of [true, false]) {
      const invalid = create("fixed", "Other", "other");
      Object.assign(invalid.ops[0], before, explicit ? { placement: "fixed" } : {});
      assert.throws(
        () =>
          apply(
            structuredClone(base),
            invalid,
            explicit ? "Create a new resident." : "Build at (0, 0).",
          ),
        /空地/,
      );
    }
    const land = create("shore", "New", "shoreModel");
    Object.assign(land.ops[0], { x: 16, z: -16 });
    apply(base, land, "Add a resident.");
    assert(Math.hypot(one(base, "shore").x, one(base, "shore").z) < 5);
  }
  console.log("Placement: occupied, offshore and fixed points passed.");

  const variant = (await import("@jitl/quickjs-wasmfile-release-sync")).default;
  const { newQuickJSWASMModuleFromVariant } = await import("quickjs-emscripten-core");
  const vm = await newQuickJSWASMModuleFromVariant(variant);
  const { program } = await use("bridge/factory"),
    { openScene } = await use("bridge/art-vm"),
    { Shape } = await use("bridge/shape");
  const { blueprint } = await use("engine/living/blueprint");
  const { Box3 } = await import("three");
  let poses = 0;
  for (const stance of ["four", "upright"])
    for (const build of ["round", "long", "low"]) {
      const anatomy = {
        stance,
        build,
        ears: build === "long" ? "lop" : "pointed",
        tail: build === "low" ? "brush" : "curl",
        coat: "spines",
        scarf: "#c43540",
      };
      const spec = blueprint({ kind: "creature", template: "animal", anatomy });
      const scene = openScene(vm, program(spec, { data: {} })),
        shape = new Shape();
      try {
        for (let i = 0; i <= 16; i++) {
          const t = i * 0.14;
          shape.unpack(
            scene.render(
              {
                t,
                dt: {
                  night: false,
                  d: { ...spec.defaults, moving: i ? 1 : 0, walking: i > 0, travel: t },
                },
              },
              i === 0,
            ),
          );
          shape.first = false;
          const boxes = shape.nodes.map((n) => new Box3().setFromObject(n, true));
          const min = Math.min(...boxes.map((b) => b.min.y));
          assert(min > -0.025 && min < 0.07, "ground " + min);
          const seen = new Set([0]);
          for (const k of seen)
            for (const [j, b] of boxes.entries()) {
              if (!seen.has(j) && b.clone().expandByScalar(0.005).intersectsBox(boxes[k])) seen.add(j);
            }
          assert.equal(seen.size, boxes.length, "detached " + stance + "/" + build + " frame " + i);
          poses++;
        }
      } finally {
        scene.close();
        shape.dispose();
      }
    }
  console.log("Anatomy: connected and grounded poses", poses);
  {
    const line = '@@blueprint {"kind":"tiny","template":"animal"}\n@@world\n';
    const work = parse(line + '[{"op":"create","kind":"tiny"}]');
    assert(work.en && work.cn);
    for (const bad of ["[]", '[{"op":"remove","id":"old"}]', '[{"op":"create","kind":"other"}]'])
      assert.throws(() => parse(line + bad));
    assert.throws(() => parse(line.split("@@world")[0]));
    const large = (size) =>
      parse(
        '@@reply {"en":"Hi","cn":"好"}\n@@asset {"kind":"playhouse","en":"play house","title":"玩具屋","radius":1.5,"height":2,"role":"object"}\nroot.add(new THREE.Mesh());\n@@world\n' +
          JSON.stringify([{ op: "create", kind: "playhouse", id: "mini", data: { size } }]),
      );
    const w = start("test", "island", 42);
    assert.throws(() => apply(structuredClone(w), large(1), "Build a small toy house."), /空地/);
    assert.throws(() => apply(structuredClone(w), large(), "Build a full size house."), /空地/);
    apply(w, large(), "Build a miniature toy house.");
    assert(one(w, "mini").data.size >= 0.5 && one(w, "mini").data.size < 1);
    assert(w.history.at(-1).facts[0].includes("尺寸"));
  }
  console.log("Creation-only acknowledgement and bounded miniature fitting passed.");
} finally {
  await server.close();
}
