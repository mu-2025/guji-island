import { familiarPlan, misplacedBody, mobileDesign } from "./body-plan";
import { groupSites, poseFor, travelMode } from "./groups";
import {
  attr,
  hash,
  movable,
  size,
  visible,
  visual,
  type Entity,
  type Library,
  type Work,
  type World,
} from "../types";

// A legacy blueprint remains unchanged until the player chooses to refit it.
// Only use the original creation receipt to select siblings. The clock can be
// paused during multiple commands so equal birth times alone are insufficient.
export function refitOffer(w: World, lib: Library, e: Entity) {
  const spec = lib[visual(e)],
    medium = misplacedBody(spec, e.data);
  if (!medium || e.role !== "walker") return;
  const plan = familiarPlan(spec.en, spec.title);
  if (!plan || (plan === "fins") !== (medium === "water")) return;
  const receipt = w.history.find(
    (t) => t.source === "player" && t.time === e.born && !t.operation && t.actors.includes(e.id),
  );
  const members = w.entities.filter(
    (q) =>
      q.kind === e.kind &&
      visual(q) === visual(e) &&
      q.born === e.born &&
      q.role === "walker" &&
      q.data.habitat === medium &&
      (q === e || receipt?.actors.includes(q.id)) &&
      movable(q) &&
      visible(q) &&
      !attr(q, "anchor") &&
      !attr(q, "follow") &&
      !attr(q, "still") &&
      attr(q, "body") !== "dynamic",
  );
  if (!members.includes(e) || members.length > 24) return;
  return { plan, members };
}

export function refit(w: World, lib: Library, e: Entity): Work {
  const offer = refitOffer(w, lib, e);
  if (!offer) throw Error("这批造物已经改变，未修改。");
  const { plan, members } = offer,
    swim = plan === "fins";
  const design = mobileDesign(plan);
  const base = `refit_${plan}_${hash(e.kind + design.source).toString(36)}`;
  let kind = base;
  for (let i = 2; lib[kind] && (lib[kind].family !== e.kind || lib[kind].source !== design.source); i++)
    kind = base + "_" + i;
  const ignore = new Set(members.map((m) => m.id));
  const sites = groupSites(
    w,
    lib,
    travelMode(design.defaults)!,
    members.length,
    Math.max(...members.map(size)) * design.radius,
    undefined,
    undefined,
    ignore,
  );
  const work: Work = {
    origin: "control",
    en: swim ? "The fish are swimming together." : "The birds are flying together.",
    cn: swim ? "换上鱼鳍，结群游泳" : "展开双翼，结伴飞行",
    laws: [],
    ops: [],
    species: lib[kind] ? [] : [{ ...design, kind, family: e.kind }],
  };
  for (const [i, q] of members.entries()) {
    const point = sites[i];
    work.ops.push(
      { op: "revise", id: q.id, kind },
      {
        op: "change",
        id: q.id,
        role: "object",
        ...point,
        data: {
          ...poseFor(point, q.id, members[0].id),
          locomotion: design.defaults.locomotion,
          autonomy: false,
          solid: false,
          speed: design.defaults.speed,
          ...(swim ? {} : { y: design.defaults.y }),
        },
      },
    );
  }
  return work;
}
