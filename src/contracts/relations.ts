// Structured suggestions for local editing. Only an approved preview can be applied.
export type Signal = "always" | "night" | "outside" | "nightOutside" | "home" | "rain" | "calm";
// Plain signals retain the original binding. An explicit null observes all residents.
export type SignalPatch =
  | Signal
  | { signal: "outside" | "nightOutside" | "home"; subject: string | null };
export type Duration =
  { kind: "open" } | { kind: "clock"; time: string } | { kind: "minutes" | "nights"; count: number };
export type Output = "lit" | "chilled";
export type RelationDraft =
  | {
      version: 1;
      op: "add";
      field: Output;
      target?: string;
      value: boolean;
      when: Signal;
      unless?: Signal;
      subject?: string;
      priority: number;
      duration?: Duration;
    }
  | {
      version: 1;
      op: "patch";
      id?: string;
      // Replace exactly one clause at a time.
      patch:
        | { duration: Duration }
        | { priority: number }
        | { enabled: boolean }
        | { unless: SignalPatch | null }
        | { when: SignalPatch };
    };
