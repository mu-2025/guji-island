// Local world contracts. Proposals cannot declare inventory or executions.
// Amounts are whole units and duration is measured in world minutes.
export type Resource = { key: string; unit: string; capacity: number };
export type Amount = { owner: "actor" | "provider"; key: string; unit: string; amount: number };
export type Instance = { id: string; binding: string };
export type CropRecipe = {
  version: 1;
  input: Instance & { key: string; unit: string };
  cost: number;
  yield: number;
  minutes: number;
  when: Recipe["when"];
  policy: "gather" | "seed" | "carry";
};
// The tree's own fruit, seeds and growth remain the only balances.
export type Plot = {
  recipe: CropRecipe;
  ticks: number;
  last?: number;
  blocked?: "missing" | "empty" | "full";
  log: { time: number; no: number; title: string; why: string }[];
};
export type Recipe = {
  id: string;
  capability: string;
  target: Instance | { group: string };
  when: "always" | "day" | "night";
  range: number;
  duration: number;
  require?: Amount[];
  spend: Amount[];
  give: Amount[];
};
export type Catalog = { version: 1; resources: Resource[]; recipes: Recipe[] };
export type Demand = { key: string; unit: string; minimum: number };
export type Mission = {
  catalog: Catalog;
  demand: Demand;
  // A serving is applied directly to native hunger. It cannot be banked.
  nutrition?: number;
  prefer?: Instance;
  consumeEvery?: number;
};
// One explicit attachment to an entity. Player properties and overlays
// are not allowed to impersonate this ledger.
export type Ability = {
  version: 1;
  group: string;
  provides: string[];
  when: Recipe["when"];
  stock: (Resource & { amount: number })[];
  renew?: { key: string; every: number };
  descendants?: boolean;
  wire?: "source" | "lit" | "chilled";
  priority?: number;
  mission?: Mission;
  // Optional link to the plant's real fruit, shared with ordinary residents.
  harvest?: Resource;
};
export type PortState = {
  plot?: Plot;
  trip?: { action: string; start: number; last: number; walking: number };
  recollections?: Experience[];
  binding: string;
  profile: Ability;
  portMinute?: string;
  portJob?: string;
  portElapsed?: number;
};
export type AbilityEdit =
  | { kind: "cultivate"; recipe: CropRecipe }
  | { kind: "tend"; binding: string; recipe: CropRecipe }
  | { kind: "harvest"; binding: string; policy: CropRecipe["policy"] }
  | { kind: "forget"; binding: string }
  | { kind: "install"; profile: Ability }
  | { kind: "supply"; binding: string; key: string; amount: number }
  | { kind: "detach"; binding: string };
export type Offer = {
  id: string;
  target: Instance;
  site: number;
  steps: number;
  // Distance to the usable centre if already in its cell but outside range.
  approach?: number;
  duration: number;
  remaining: number;
  require: Record<string, number>;
  spend: Record<string, number>;
  give: Record<string, number>;
  unavailable?: "require" | "shortage" | "capacity";
};
export type ActionView = {
  version: 1;
  minute: number;
  actor: Instance;
  at: number;
  stock: Record<string, number>;
  capacities: Record<string, number>;
  actions: Offer[];
};
// A suggestion names exactly one of the current candidates. It cannot set a
// destination, an inventory balance, the elapsed time or a successful result.
export type Nomination = Pick<ActionView, "version" | "minute" | "actor"> & { action: string };
export type ChangeOfStock = { owner: string; key: string; unit: string; before: number; after: number };
export type Status =
  | "satisfied"
  | "unavailable"
  | "depth"
  | "moving"
  | "blocked"
  | "fleeing"
  | "completed"
  | "working"
  | "held"
  | "stale"
  | "duplicate"
  | "missing"
  | "unseen"
  | "unreachable"
  | "distance"
  | "closed"
  | "capability"
  | "unit"
  | "inventory"
  | "ineligible"
  | "require"
  | "shortage"
  | "capacity"
  | "interrupted"
  | "budget"
  | "invalid";
export type ActionReceipt = {
  version: 1;
  minute: number;
  actor: Instance;
  action: string;
  target?: Instance;
  status: Status;
  shortageOwners?: string[];
  changes: ChangeOfStock[];
  event?: number;
};

export type PortEvent = {
  effort?: { minutes: number; walking: number };
  version: 1;
  actor: Instance;
  target: Instance;
  action: string;
  outcome: "completed" | "shortage";
  expires: number;
};
export type Experience = PortEvent & {
  source: "settlement";
  event: number;
  minute: number;
};
