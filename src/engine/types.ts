export type Scalar = string | number | boolean;
export type Data = Record<string, Scalar>;
export type Role = "companion" | "walker" | "wing" | "plant" | "shelter" | "object";
export type Sky = "clear" | "rain" | "snow" | "fog" | "storm";
export const skies: Record<Sky, string> = {
  clear: "晴天",
  rain: "雨天",
  snow: "落雪",
  fog: "薄雾",
  storm: "雷雨",
};
export interface Species {
  kind: string;
  family?: string;
  title: string;
  en: string;
  role: Role;
  tags: string[];
  // Tags are for discovery. Only explicit synonyms can trigger a command.
  aliases?: string[];
  radius: number;
  height: number;
  defaults: Data;
  source?: string;
  desc?: string;
}
export interface Point {
  x: number;
  z: number;
}
export interface Entity extends Point {
  hoist?: import("../contracts/mechanics").Hoist;
  mounts?: import("../contracts/fittings").Mounts;
  port?: import("../contracts/ports").PortState;
  hunt?: import("./living/hunt").Hunt;
  mind?: import("./living/brain").Mind;
  movable?: boolean;
  fixedY?: number;
  visual?: string;
  id: string;
  kind: string;
  role: Role;
  name: string;
  born: number;
  data: Data;
  fx: Data;
  action: string;
  until: number;
  focus?: string;
  dest?: Point;
  route?: Point[];
  finish?: Point;
  planned?: number;
  facing: number;
  oriented?: boolean;
  touched?: number;
  cause?: number;
  origin?: string;
}
export type Law = {
  id: string;
  title: string;
  en: string;
  code: string;
  request: string;
  cues?: string[];
  signal?: { time: number; words: string };
  on: boolean;
  created: number;
  count: number;
  last?: number;
  layers?: { id?: string; values: Data }[];
  memory: Record<string, unknown>;
  active: string[];
  affected: string[];
  warning?: string;
};
export type Source = "player" | "nature" | "law" | "guji" | "system";
export type Operation = "move" | "height" | "lock" | "size" | "paint" | "visibility" | "other";
export interface Trace {
  cropEvent?: true;
  portEvent?: import("../contracts/ports").PortEvent;
  basis?: "observed" | "unknown";
  status?: import("./outcomes").Status;
  operation?: Operation;
  no: number;
  time: number;
  source: Source;
  title: string;
  en: string;
  why: string;
  actors: string[];
  rule?: string;
  parents: number[];
  facts?: string[];
}
export type Env = {
  weather: Sky;
  wind: number;
  temperature: number;
  weatherUntil: number;
};
export interface World {
  version: 1;
  mode: "island" | "blank";
  name: string;
  seed: number;
  rng: number;
  minute: number;
  seq: number;
  serial: number;
  env: Env;
  envFx: Data;
  entities: Entity[];
  laws: Law[];
  history: Trace[];
  mornings?: import("./living/cultivation").Morning[];
  operations?: Trace[];
  orders?: import("./outcomes").Order[];
  archive: {
    status?: import("./outcomes").Status;
    turn?: number;
    take?: string;
    recording?: string;
    replyOnly?: { selected?: string; original?: string };
    coach?: Coaching;
    origin?: "voice" | "typed" | "control";
    time: number;
    request: string;
    answer: string;
    cn: string;
    via?: string;
    seconds?: number;
  }[];
  contacts?: import("./living/physics").Contact[];
  circuit?: import("../contracts/electricity").Circuit;
  programs?: import("./living/programs").Program[];
  evidence?: Record<string, number>;
  traits: Record<string, boolean>;
  envCause?: number;
  intro: number;
}
export type Library = Record<string, Species>;
export type Meta = {
  id: string;
  title: string;
  time: number;
  saved: number;
  mode: World["mode"];
  count: number;
  from?: string;
  seed: number;
};
export type Snapshot = {
  goal?: import("./island-goals").IslandGoal;
  id: string;
  key: string;
  time: number;
  label: string;
  saved: number;
  world: World;
};
export type Change = {
  op:
    | "hoist"
    | "fit"
    | "ability"
    | "task"
    | "relate"
    | "amend"
    | "cancel"
    | "toggle"
    | "persist"
    | "place"
    | "mobility"
    | "revise"
    | "hunt"
    | "signal"
    | "create"
    | "change"
    | "remove"
    | "env"
    | "touch"
    | "enable"
    | "forget"
    | "move";
  id?: string;
  target?: string;
  placement?: "fixed";
  ability?: import("../contracts/ports").AbilityEdit;
  fit?: import("../contracts/fittings").FitEdit;
  hoist?: import("../contracts/mechanics").HoistEdit;
  control?: import("./living/programs").Control;
  kind?: string;
  name?: string;
  x?: number;
  z?: number;
  count?: number;
  movable?: boolean;
  height?: number;
  data?: Data;
  role?: Role;
  on?: boolean;
};
export interface Recipe {
  key: string;
  cues?: string[];
  code: string;
  title: string;
  en: string;
  slots: { id: string; name: string; kind: string }[];
  needs: string[];
}
export type Chunk = { text: string; meaning: string };
export type Coaching = { natural: string; chunks: Chunk[] };
export type Revision = Partial<Species> & { id: string; source: string };
export type ReplyTo = {
  original: string;
  request: string;
  answer: string;
  selected?: string;
};
export type Work = {
  // Set locally for a single, checked palette change. Never read from the proposal.
  paint?: true | "brighter";
  proposal?: { selected?: string; chatReply?: boolean };
  progress?: [number, number][];
  keepPaused?: string;
  replyOnly?: { selected?: string; original?: string };
  revisions?: Revision[];
  origin?: "typed" | "voice" | "control";
  coach?: Coaching;
  via?: string;
  seconds?: number;
  uses?: {
    key: string;
    id: string;
    bind?: Record<string, string>;
    title?: string;
    en?: string;
  }[];
  heard?: string;
  en: string;
  cn: string;
  ops: Change[];
  laws: Pick<Law, "title" | "en" | "id" | "code" | "cues">[];
  species: Species[];
};
export type Effect = {
  id: string;
  data?: Data;
  x?: number;
  z?: number;
  kind?: string;
  name?: string;
  op: "set" | "show" | "spawn" | "go" | "env" | "remove" | "say";
  reason: string;
  en?: string;
  because?: string[];
};
export type Report = {
  id: string;
  effects: Effect[];
  memory: Law["memory"];
  error?: string;
};
export type Book = {
  goal?: import("./island-goals").IslandGoal;
  unfinished?: import("../repair/types").Draft[];
  id: string;
  world: World;
  from?: string;
  paused?: boolean;
};
export const cap = (v: number, l: number, h: number) => Math.min(h, Math.max(l, v));
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const attr = (e: Entity, k: string) => e.fx[k] ?? e.data[k];
export const num = (e: Entity, key: string, fallback = 0) =>
  Number.isFinite(+attr(e, key)) ? +attr(e, key) : fallback;
export const isNight = (t: number) => t % 1440 >= 1140 || t % 1440 < 360;
export const dayNo = (t: number) => 1 + Math.floor(t / 1440);
export const clock = (t: number) =>
  String(Math.floor(t / 60) % 24).padStart(2, "0") + ":" + String(Math.floor(t) % 60).padStart(2, "0");
export const stamp = (t: number) => "第 " + dayNo(t) + " 天 · " + clock(t);
export function rand(w: World) {
  w.rng = (Math.imul(1664525, w.rng) + 1013904223) >>> 0;
  return w.rng / 4294967296;
}
export function dice(seed: number) {
  let n = seed | 0;
  return () => ((n = (Math.imul(1664525, n) + 1013904223) | 0) >>> 0) / 4294967296;
}
export function hash(s: string) {
  let n = 71;
  for (const c of s) n = (Math.imul(n, 31) + c.charCodeAt(0)) | 0;
  return n >>> 0;
}
export function sky(w: World) {
  return { ...w.env, ...w.envFx } as Env;
}
export const visual = (e: Entity) => e.visual || e.kind;
export const heading = (e: Entity) => {
  // A law's yaw is an absolute heading. Applying it on top of stride() turns movers twice.
  if (e.fx.yaw != null) return num(e, "yaw");
  if (e.oriented) return e.facing + num(e, "yawOffset");
  return (
    (e.id === "guji" && ["idle", "rest", "watch"].includes(e.action) ? 0.08 : e.facing) + num(e, "yaw")
  );
};
export const size = (e: Entity) => cap(num(e, "size", 1), 0.08, 5);
export const movable = (e: Entity) => e.movable !== false;
export const visible = (e: Entity) => attr(e, "visible") !== false && attr(e, "hidden") !== true;
export const one = (w: World, id?: string) => w.entities.find((e) => e.id === id);
export const MAX_OBJECTS = 144;
export function trace(w: World, t: Omit<Trace, "no" | "time" | "parents"> & { parents?: number[] }) {
  const parents = t.parents ?? t.actors.map((id) => one(w, id)?.cause).filter((a): a is number => !!a);
  const entry: Trace = {
    ...t,
    no: ++w.serial,
    time: w.minute,
    parents: [...new Set(parents)].slice(0, 5),
  };
  w.history.push(entry);
  if (w.history.length > 180) w.history.splice(0, w.history.length - 180);
  for (const id of t.actors) {
    const e = one(w, id);
    if (e) e.cause = entry.no;
  }
  return entry;
}
export function unique(w: World, prefix: string) {
  let id: string;
  do {
    id = prefix + ++w.seq;
  } while (w.entities.some((e) => e.id === id) || w.laws.some((l) => l.id === id));
  return id;
}
