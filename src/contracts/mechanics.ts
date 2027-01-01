// A one-stage mechanical connection. The driven object's native height and
// mass remain authoritative. Joules, metres and kilograms use simulation time.
export type Motor = { kind: "wheel" | "battery"; id: string; binding: string };
export type DriveControl = {
  source: Motor;
  engaged: boolean;
  gear: 1 | 2 | 4;
  direction: "raise" | "hold" | "lower";
  limit: number;
};
export type DriveSetup = DriveControl & { mass: number; friction: number };
export type MotionResult =
  | "rising"
  | "lowering"
  | "top"
  | "base"
  | "hold"
  | "open"
  | "missing"
  | "busy"
  | "far"
  | "hidden"
  | "locked"
  | "calm"
  | "empty"
  | "closed"
  | "heavy"
  | "contact"
  | "invalid";
export type Stroke = {
  at: number;
  event: number;
  result: MotionResult;
  from: number;
  to: number;
  mass: number;
  available: number;
  used: number;
  stored: number;
  loss: number;
  obstacle?: string;
};
export type Hoist = {
  version: 1;
  binding: string;
  revision: number;
  control: DriveControl;
  command?: number;
  last?: Stroke;
};
export type HoistEdit =
  | { kind: "install"; setup: DriveSetup }
  | { kind: "adjust"; binding: string; revision: number; setup: DriveSetup }
  | { kind: "remove"; binding: string; revision: number };
