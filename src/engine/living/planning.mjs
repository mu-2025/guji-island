// Shared offline planner. Inputs are validated by the engine. Only observed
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
      (a.initialTravel !== undefined && !valid(a.initialTravel)) ||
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
    actions: [...actions].sort(
      (a, b) => Number(!!b.favor) - Number(!!a.favor) || (a.id < b.id ? -1 : 1),
    ),
  };
}

function transition(state, action, travel, capacity) {
  const first = !state.steps?.length;
  const distance =
    first && action.initialTravel !== undefined
      ? action.initialTravel
      : travel(state.at, action.site, first);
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

// Bounded search over discrete effects. Different remaining depth budgets
// must not prune each other. Travel is supplied by the scenario, in world steps.
export function plan(view, goal, travel) {
  const { key, minimum } = goal;
  if (!Object.hasOwn(view.stock, key) || !Number.isSafeInteger(minimum) || minimum < 1)
    throw Error("Invalid goal");
  // Each future gain takes at least the shortest productive duration. Ignore
  // travel and shortages in this lower bound. Only the very first action
  // can reuse prior work, and it is already included when ranking successors.
  const productive = view.actions.filter((a) => a.give?.[key] > 0);
  const largest = Math.max(1, ...productive.map((a) => a.give[key]));
  const fastest = productive.length ? Math.min(...productive.map((a) => a.duration)) : 0;
  const queue = [];
  // Preserve the original uniform-cost queue's FIFO ties. Compare parents
  // by their original cost order, then siblings by their action order. The
  // chain stops at the common root and is at most maxDepth long.
  function originalOrder(a, b) {
    if (a.cost !== b.cost) return a.cost < b.cost;
    if (a.parent === b.parent) return a.index < b.index;
    return originalOrder(a.parent, b.parent);
  }
  const earlier = (a, b) => (a.bound !== b.bound ? a.bound < b.bound : originalOrder(a, b));
  function push(state) {
    const missing = Math.max(0, minimum - state.stock[key]);
    const bound = state.cost + Math.ceil(missing / largest) * fastest;
    const node = { ...state, bound: Number.isSafeInteger(bound) ? bound : state.cost };
    let i = queue.length;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!earlier(node, queue[parent])) break;
      queue[i] = queue[parent];
      i = parent;
    }
    queue[i] = node;
  }
  function nextState() {
    const node = queue[0],
      tail = queue.pop();
    if (queue.length) {
      let i = 0;
      while (2 * i + 1 < queue.length) {
        let child = 2 * i + 1;
        if (child + 1 < queue.length && earlier(queue[child + 1], queue[child])) child++;
        if (!earlier(queue[child], tail)) break;
        queue[i] = queue[child];
        i = child;
      }
      queue[i] = tail;
    }
    return node;
  }
  push({ at: view.at, stock: view.stock, cost: 0, steps: [] });
  const seen = new Map();
  let expanded = 0;
  let cutoff = false;
  while (queue.length) {
    const state = nextState();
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
    for (const [index, action] of view.actions.entries()) {
      const next = transition(state, action, travel, view.capacity);
      if (next.reason || !Number.isSafeInteger(cost + next.cost)) continue;
      push({ ...next, cost: cost + next.cost, steps: [...steps, action.id], parent: state, index });
    }
  }
  return { status: cutoff ? "depth" : "unavailable", expanded };
}
