// Offline planning experiment. Inputs are trusted scenario data. Only observed
// providers enter the snapshot. State belongs to this simulation, never a live World.
// A resource key identifies one owner's stock, so alternative actions can share it.
const maxActions = 32;
const maxDepth = 8;
const maxExpanded = 256;

export function snapshot(at, stock, actions, capacity) {
  const ids = new Set();
  const valid = (n) => Number.isSafeInteger(n) && n >= 0;
  if (!valid(at) || !Object.values(stock).every(valid)) throw Error("Invalid inventory");
  if (capacity !== undefined) {
    for (const [key, limit] of Object.entries(capacity))
      if (!Object.hasOwn(stock, key) || !valid(limit) || stock[key] > limit)
        throw Error("Invalid capacity");
  }
  if (actions.length > maxActions) throw Error("Too many actions");
  for (const a of actions) {
    if (
      typeof a.id !== "string" ||
      !a.id ||
      ids.has(a.id) ||
      !valid(a.site) ||
      !valid(a.duration) ||
      !a.duration ||
      (a.remaining !== undefined && (!valid(a.remaining) || !a.remaining || a.remaining > a.duration))
    )
      throw Error("Invalid action");
    ids.add(a.id);
    for (const entries of [a.require, a.spend, a.give])
      for (const [key, n] of Object.entries(entries ?? {}))
        if (!Object.hasOwn(stock, key) || !valid(n) || !n) throw Error("Invalid resource");
  }
  return {
    at,
    stock: { ...stock },
    ...(capacity !== undefined ? { capacity: { ...capacity } } : {}),
    actions: [...actions].sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
}

function transition(state, action, travel, capacity) {
  const first = !state.steps?.length;
  const distance = travel(state.at, action.site, first);
  if (!Number.isSafeInteger(distance) || distance < 0) return { reason: "unreachable" };
  // Work in progress counts only for the next uninterrupted action.
  const cost =
    distance + (first && distance === 0 ? (action.remaining ?? action.duration) : action.duration);
  if (!Number.isSafeInteger(cost)) return { reason: "overflow" };
  const stock = { ...state.stock };
  for (const [key, n] of Object.entries(action.require ?? {}))
    if (stock[key] < n) return { reason: "require", key };
  for (const [key, n] of Object.entries(action.spend ?? {})) {
    if (stock[key] < n) return { reason: "shortage", key };
    stock[key] -= n;
  }
  for (const [key, n] of Object.entries(action.give ?? {})) {
    stock[key] += n;
    if (!Number.isSafeInteger(stock[key])) return { reason: "overflow", key };
    if (capacity && Object.hasOwn(capacity, key) && stock[key] > capacity[key])
      return { reason: "capacity", key };
  }
  return { at: action.site, stock, cost };
}

// Resolve only the next ID against a fresh snapshot. A caller must discard a stale
// route and replan after any failure. No speculative stock becomes authoritative.
export function attempt(current, id, travel) {
  const action = current.actions.find((a) => a.id === id);
  return action ? transition(current, action, travel, current.capacity) : { reason: "missing" };
}

// Uniform cost search over discrete effects. Different remaining depth budgets
// must not prune each other. Travel is supplied by the scenario, in world steps.
export function plan(view, goal, travel) {
  const { key, minimum } = goal;
  if (!Object.hasOwn(view.stock, key) || !Number.isSafeInteger(minimum) || minimum < 1)
    throw Error("Invalid goal");
  const queue = [{ at: view.at, stock: view.stock, cost: 0, steps: [] }];
  const seen = new Map();
  let expanded = 0;
  let cutoff = false;
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const state = queue.shift();
    const { steps, cost, stock, at } = state;
    if (stock[key] >= minimum) return { status: "ready", steps, cost, expanded };
    if (steps.length >= maxDepth) {
      cutoff = true;
      continue;
    }
    const signature = JSON.stringify([at, stock]);
    if (seen.get(signature) <= steps.length) continue;
    seen.set(signature, steps.length);
    if (expanded >= maxExpanded) return { status: "budget", expanded };
    expanded++;
    for (const action of view.actions) {
      const next = transition(state, action, travel, view.capacity);
      if (next.reason || !Number.isSafeInteger(cost + next.cost)) continue;
      queue.push({ ...next, cost: cost + next.cost, steps: [...steps, action.id] });
    }
  }
  return { status: cutoff ? "depth" : "unavailable", expanded };
}
