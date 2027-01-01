import { colors, colorWord } from "./colors";
import { key } from "./properties";

// No free text, names, recordings, original requests or model output.
export type Preference = { kind: "color"; word: string; source: "picker" | "chat"; time: number };
export type Visit = {
  kind: "visit";
  id: string;
  house: string;
  born: number;
  since: number;
  time: number;
  done: boolean;
};
export type Painting = {
  kind: "paint";
  take: string;
  house: string;
  born: number;
  turn: number;
  time: number;
  word: string;
};
export type Note = Preference | Visit | Painting;
export type Notebook = { version: 1; revision: number; paused: boolean; items: Note[] };
export type Contents = Pick<Notebook, "items" | "paused">;
export const noteKey = (id: string) => "memory/v1/" + id;
export const noteId = (n: Note) => (n.kind === "color" ? n.kind : n.kind === "visit" ? n.id : n.take);
const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;
const token = (s: string) =>
  typeof s === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
const hue = (v: string) => typeof v === "string" && colorWord(v) && !!colors[v];
const fields = (value: object, keys: string) => Object.keys(value).sort().join(",") === keys;
function valid(n: Note) {
  if (!n || !natural(n.time)) return false;
  if (n.kind === "color")
    return (
      fields(n, "kind,source,time,word") && (n.source === "chat" || n.source === "picker") && hue(n.word)
    );
  if (!key(n.house) || !natural(n.born)) return false;
  if (n.kind === "visit")
    return (
      fields(n, "born,done,house,id,kind,since,time") &&
      token(n.id) &&
      natural(n.since) &&
      typeof n.done === "boolean"
    );
  return (
    n.kind === "paint" &&
    fields(n, "born,house,kind,take,time,turn,word") &&
    token(n.take) &&
    natural(n.turn) &&
    n.turn > 0 &&
    hue(n.word)
  );
}
export function checkedNotes(value: unknown): Notebook {
  if (value === undefined) return { version: 1, revision: 0, paused: false, items: [] };
  const page = value as Notebook;
  if (
    !page ||
    page.version !== 1 ||
    !fields(page, "items,paused,revision,version") ||
    !natural(page.revision) ||
    typeof page.paused !== "boolean" ||
    !Array.isArray(page.items) ||
    page.items.length > 12 ||
    Object.keys(page.items).length !== page.items.length ||
    !page.items.every(valid) ||
    new Set(page.items.map(noteId)).size !== page.items.length ||
    page.items.filter((n) => n.kind === "visit").length > 3 ||
    page.items.filter((n) => n.kind === "paint").length > 8 ||
    new TextEncoder().encode(JSON.stringify(page)).length > 8192
  )
    throw Error("这份记忆无法识别或已超出容量。原有记录保持不变。");
  return page;
}
