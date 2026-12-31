import type { Nomination, ActionView, Demand, ActionReceipt, Experience } from "./ports";
// Local, synchronous extension point for trusted application code only.
// No world references, executable input, player names, script sources or full paths.
export type Need = "eat" | "drink" | "rest" | "shelter" | "warm" | "greet" | "flee";
type Frame = Readonly<{ version: 1; minute: number; actor: string }>;
type Goal = Readonly<{ target: string; need: Exclude<Need, "flee"> }>;
export type Candidate = Goal &
  Readonly<{
    steps: number;
    score: number;
    observedAt: number;
  }>;
export type Observation = Frame & Readonly<{ candidates: readonly Candidate[] }>;
export type Decision = Frame & Goal;
export type ResidentPolicy = (view: Observation) => Decision | undefined;

export type StepResult =
  | "idle"
  | "held"
  | "blocked"
  | "moving"
  | "unavailable"
  | "reached"
  | "consumed"
  | "working"
  | "exchanged";
export type Receipt = Frame &
  Readonly<{
    intent: string;
    target?: string;
    result: StepResult;
  }>;
export interface ResidentOptions {
  choose?: ResidentPolicy;
  nominate?: (
    view: ActionView,
    demand: Demand,
    first: string,
    recent: readonly Experience[],
  ) => Nomination | undefined;
  actions?: ActionReceipt[];
  // Caller-owned output for this step. Never stored in the world.
  receipts?: Receipt[];
}
