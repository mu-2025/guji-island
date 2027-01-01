import type { PowerReason } from "./electricity";

// Local resource keys select the subject; they never appear in the returned window.
export type ResourceSelection = {
  id: string;
} & ({ metric: "freshness" | "servings" | "fruit" } | { metric: "stock"; key: string });

export type ObservationEvent = {
  no: number;
  minute: number;
  actor: number | null;
  source: "player" | "law" | "nature" | "system" | "guji";
  basis: "observed" | "linked" | "unknown";
  parents: number[];
  change?: { before: number; after: number };
  allocation?: {
    channel: "lit" | "chilled";
    reason: PowerReason;
    requested: number;
    received: number;
    supply: number;
    priority: number;
  };
};

export type ResourceWindow = {
  version: 1;
  worldRef: string;
  branchRef: string;
  revision: number;
  serial: number;
  minute: number;
  metric: ResourceSelection["metric"];
  unit: "percent" | "portion" | "fruit" | "piece" | "pulse" | "bucket" | "unit";
  // The nearest known expiry of a related setting, not an assurance of future stability.
  validThrough?: number;
  samples: { minute: number; value: number }[];
  evidence: {
    through: number;
    root: number | null;
    complete: boolean;
    events: ObservationEvent[];
  };
};
