import { stamp, type Book, type Snapshot } from "./types";

// Snapshot and branch identities are storage metadata, never simulation inputs.
export const capture = (book: Book, label: string): Snapshot => ({
  ...(book.goal ? { goal: structuredClone(book.goal) } : {}),
  id: book.id,
  time: book.world.minute,
  label,
  key: crypto.randomUUID(),
  world: structuredClone(book.world),
  saved: Date.now(),
});

export function forkSnapshot(snapshot: Snapshot, name = snapshot.world.name): Book {
  if (snapshot.time !== snapshot.world.minute) throw Error("快照时刻不一致。");
  const world = structuredClone(snapshot.world);
  world.name = name;
  return {
    id: crypto.randomUUID(),
    world,
    from: snapshot.world.name + " · " + stamp(snapshot.time),
  };
}
