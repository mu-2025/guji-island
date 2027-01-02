import type { ResourceWindow } from "./resource-window";

// The request contains the engine's single-resource projection. Local labels,
// object keys, goals, inventory profiles and executable code never belong here.
export type AnalysisRequest = {
  version: 1;
  requestId: string;
  observation: ResourceWindow;
  deadline: number;
  horizon: number;
};

type Gap = { kind: "insufficient"; code: string; evidence: [] };
export type ResourceAnalysis = {
  version: 1;
  kind: "analysis";
  requestId: string;
  asOf: Pick<ResourceWindow, "worldRef" | "branchRef" | "revision" | "minute" | "serial"> & {
    through: number;
    deadline: number;
    horizon: number;
  };
  facts: Pick<ResourceWindow, "metric" | "unit"> & {
    kind: "observation";
    from: number;
    before: number;
    value: number;
  };
  explanation: Gap | { kind: "inference"; code: string; evidence: number[] };
  prediction:
    | Gap
    | {
        kind: "forecast";
        condition: "recent-net-rate-continues";
        from: number;
        until: number;
        estimate: number;
        risk: "settings-changing" | "deadline-outside-window" | "empty" | "no-threshold";
      };
  suggestion: { kind: "suggestion"; text: string };
};
