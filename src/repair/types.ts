import type { World, Library } from "../engine/types";

// Only unfinished model replies are stored, outside the playable timeline.
export type Draft = {
  kind: "draft";
  id: string;
  request: string;
  selected?: string;
  raw: string;
  error: string;
  voice: boolean;
  recording?: string;
  stamp: number;
};
export type FailedFrame = { t: number; dt: Record<string, unknown>; modelError?: boolean };
export type Issue =
  | Draft
  | (({ kind: "law" } | { kind: "art"; version: string }) & {
      id: string;
      request: string;
      name: string;
      error: string;
      frame?: FailedFrame;
      replay?: World;
    });
export type Trial = {
  world: World;
  library: Library;
  rules: string[];
  models: string[];
  frame?: FailedFrame;
  replay?: World;
  intent: string;
};
export type Evidence = {
  steps: number;
  scenes: number;
  frames: number;
  fired: string[];
  changed: boolean;
  faults: string[];
  modelFaults?: { id: string; error: string }[];
  notes: string[];
  tracks: {
    id: string;
    travel: number;
    span: number;
    turns: number;
    stalled: number;
    samples: number;
    gaps: number;
    worst: number;
  }[];
};
export type Update = (label: string) => void;
export type Receipt = {
  model: boolean;
  headline: string;
  before?: Evidence;
  after?: Evidence;
  details: string[];
  applied?: boolean;
  noChange?: boolean;
};
export const message = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).replace(/^(?:Error: )+/, "").slice(0, 240);
