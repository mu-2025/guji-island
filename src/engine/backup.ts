import { validPortEvent } from "./living/experience";
import { validateAbilities } from "./living/abilities";
import { validateMornings } from "./living/cultivation";
import { validateFittings } from "./living/fittings";
import { validateHoists } from "./living/hoist";
import { validateOrders } from "./outcomes";
import { validateHunts } from "./living/hunt";
import { validatePrograms } from "./living/programs";
import { validateCircuit } from "./living/electricity";
import { validateMind } from "./living/brain";
import { uuid } from "./storage";
import type { Take } from "../cinema/memory";
import { coaching } from "./english";
import { dropDrafts, preloadArt } from "../art/figures";
import { clean, coord, data, inspectWork, key, validateSpecies } from "./changes";
import { native, customObjects, MAX_CUSTOM } from "./library";
import { compileLaws } from "../bridge/runner";
import { type Library, type Species, type World, MAX_OBJECTS } from "./types";
const check = (v: unknown) => {
  if (!v) throw Error("文件内容或版本不正确，原世界没有改变。");
};
function validateWorld(world: World, lib: Library) {
  check(world && world.version === 1 && ["island", "blank"].includes(world.mode));
  check(
    Array.isArray(world.entities) &&
      world.entities.length <= MAX_OBJECTS &&
      Array.isArray(world.laws) &&
      world.laws.length <= 32,
  );
  const ids = new Set();
  for (const e of world.entities) {
    check(
      key(e.id) &&
        !ids.has(e.id) &&
        key(e.kind) &&
        !!lib[e.kind] &&
        (e.visual === undefined || (key(e.visual) && lib[e.visual]?.family === e.kind)) &&
        coord(e.x) &&
        coord(e.z) &&
        Number.isFinite(e.facing),
    );
    ids.add(e.id);
    if (e.mind != null) validateMind(e.mind);
    check(
      typeof e.name === "string" &&
        !!e.name &&
        e.name.length <= 66 &&
        typeof e.action === "string" &&
        Number.isFinite(e.born) &&
        Number.isFinite(e.until),
    );
    check(e.focus == null || key(e.focus));
    check(e.origin == null || key(e.origin));
    check(["companion", "walker", "wing", "plant", "shelter", "object"].includes(e.role));
    check((e.id === "guji") === (e.kind === "guji"));
    if (e.dest) check(coord(e.dest.x) && coord(e.dest.z));
    if (e.route)
      check(
        Array.isArray(e.route) &&
          e.route.length <= 850 &&
          e.route.every((p) => coord(p.x) && coord(p.z)),
      );
    check(e.movable == null || typeof e.movable === "boolean");
    check(e.fixedY == null || (Number.isFinite(e.fixedY) && e.fixedY >= -3 && e.fixedY <= 40));
    e.data = data(e.data);
    e.fx = data(e.fx);
    if (["companion", "walker"].includes(e.role))
      check(Number.isFinite(e.data.hunger) && Number.isFinite(e.data.energy));
    if (e.role === "plant") check(Number.isFinite(e.data.growth) && Number.isFinite(e.data.nectar));
  }
  check(ids.has("guji") && customObjects(world).length <= MAX_CUSTOM);
  const safe = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) < 1e12;
  check([world.minute, world.seed, world.rng, world.seq, world.serial, world.intro].every(safe));
  check(typeof world.name === "string" && world.name.length <= 42);
  check(
    ["clear", "fog", "rain", "snow", "storm"].includes(world.env.weather) &&
      Number.isFinite(world.env.temperature) &&
      Number.isFinite(world.env.weatherUntil) &&
      Number.isFinite(world.env.wind),
  );
  if (world.envFx.weather)
    check(["clear", "fog", "rain", "snow", "storm"].includes(String(world.envFx.weather)));
  check(
    Array.isArray(world.archive) &&
      world.archive.every(
        (a) => [a.request, a.answer, a.cn].every((v) => typeof v === "string") && safe(a.time),
      ),
  );
  for (const item of world.archive) {
    delete item.take;
    delete item.recording;
    item.coach = coaching(item.coach);
    if (item.replyOnly)
      item.replyOnly = {
        selected: key(item.replyOnly.selected) ? item.replyOnly.selected : undefined,
        original: clean(item.replyOnly.original, 12000) || undefined,
      };
  }
  check(
    Array.isArray(world.history) &&
      (!world.operations || (Array.isArray(world.operations) && world.operations.length <= 90)) &&
      [...world.history, ...(world.operations || [])].every(
        (a) =>
          [a.title, a.why, a.en].every((v) => typeof v === "string") &&
          Array.isArray(a.parents) &&
          (a.basis === undefined || a.basis === "observed" || a.basis === "unknown") &&
          safe(a.time) &&
          (safe(a.no) || (!!a.operation && Number.isSafeInteger(a.no) && a.no < 0 && a.no >= -90)) &&
          (a.operation == null ||
            ["move", "height", "lock", "size", "paint", "visibility", "other"].includes(a.operation)) &&
          Array.isArray(a.actors) &&
          a.actors.every(key) &&
          (a.cropEvent === undefined || a.cropEvent === true) &&
          (a.portEvent === undefined ||
            (validPortEvent(a) && a.time <= world.minute && a.no <= world.serial)) &&
          (!a.facts || (Array.isArray(a.facts) && a.facts.every((v) => typeof v === "string"))) &&
          ["nature", "law", "player", "guji", "system"].includes(a.source),
      ),
  );
  for (const law of world.laws) inspectWork({ en: "", cn: "", ops: [], species: [], laws: [law] }, lib);
  check(
    world.laws.every(
      (l) =>
        typeof l.title === "string" &&
        typeof l.request === "string" &&
        typeof l.en === "string" &&
        Array.isArray(l.active) &&
        Array.isArray(l.affected) &&
        l.affected.every(key) &&
        typeof l.on === "boolean" &&
        typeof l.memory === "object" &&
        !!l.memory &&
        safe(l.count),
    ),
  );
  for (const l of world.laws)
    if (l.cues)
      check(Array.isArray(l.cues) && l.cues.every((c) => typeof c === "string" && c.length < 110));
  for (const l of world.laws)
    if (l.layers) {
      check(Array.isArray(l.layers) && l.layers.length <= 192);
      for (const layer of l.layers) {
        check(!layer.id || key(layer.id));
        layer.values = data(layer.values);
      }
    }
  validateHunts(world);
  validatePrograms(world);
  if (world.circuit !== undefined) validateCircuit(world.circuit);
  validateAbilities(world);
  validateMornings(world);
  validateFittings(world);
  validateHoists(world);
  validateOrders(world);
  check(typeof world.traits === "object" && !!world.traits);
}
export const BACKUP_APP = "guji-island";
export async function restoreCopy(file: File, library: Library, signal: AbortSignal) {
  check(file.size < 40 * 1024 * 1024);
  const input = JSON.parse(await file.text(), (k, v) => {
    if (k === "__proto__" || k === "prototype" || k === "constructor") throw Error("无效字段");
    return v;
  });
  // Read version 1 backups written before the project was renamed.
  check((input.app === BACKUP_APP || input.app === "guji-genesis") && [1, 2].includes(input.version));
  const lib = { ...library },
    assets: Species[] = [];
  check(Array.isArray(input.library) && input.library.length < 350);
  for (const spec of input.library) {
    const s = validateSpecies(spec, native);
    if (lib[s.kind] && lib[s.kind].source !== s.source)
      throw Error("存在不同版本的同名物种。请在全新的浏览器存档中打开。");
    if (!lib[s.kind]) assets.push(s);
    lib[s.kind] = s;
  }
  const world: World = input.book?.world;
  validateWorld(world, lib);
  const takes: Take[] = [];
  if (input.replays != null) {
    check(Array.isArray(input.replays) && input.replays.length <= 30);
    for (const data of input.replays) {
      check(Number.isInteger(data.index) && data.index >= 0 && data.index < world.archive.length);
      const entry = world.archive[data.index];
      check(!entry.take);
      for (const state of [data.before, data.after]) {
        validateWorld(state, lib);
        check(state.seed === world.seed && state.mode === world.mode);
        state.history = [];
        state.archive = [];
        state.operations = undefined;
      }
      check(
        [data.targets, data.rules].every((a) => Array.isArray(a) && a.length <= 100 && a.every(key)),
      );
      check(
        Array.isArray(data.progress) &&
          data.progress.length <= 150 &&
          data.progress.every(
            (p: unknown) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite),
          ),
      );
      entry.take = uuid();
      takes.push({
        key: entry.take,
        before: data.before,
        after: data.after,
        targets: data.targets,
        rules: data.rules,
        progress: data.progress,
      });
    }
  }
  world.name = clean(world.name, 26) + " · 副本";
  try {
    await compileLaws(
      world,
      world.laws.filter((l) => l.on),
      signal,
    );
    signal.throwIfAborted();
    await preloadArt(
      lib,
      world,
      world.entities.map((e) => e.id),
      signal,
      "validate",
    );
    signal.throwIfAborted();
    return { world, assets, lib, takes };
  } catch (err) {
    dropDrafts();
    throw err;
  }
}
