// Local world state and read-only step output. No HTTP payload or service credentials.
export type Generator = { id: string; capacity: number; connected: boolean; stockBinding?: string };
export type Outlet = {
  // The appliance can change without moving the endpoint or its rules.
  device?: string;
  target: string;
  field: "lit" | "chilled";
  units: number;
  priority: number;
  connected: boolean;
};
export type Circuit = {
  version: 1;
  sources: Generator[];
  loads: Outlet[];
  paths: { walker: string; lights: string[]; darkSpeed: number }[];
  cursor: number;
};
export type PowerReason =
  | "running"
  | "disconnected"
  | "missing"
  | "incompatible"
  | "idle"
  | "paused"
  | "outage"
  | "insufficient"
  | "yielded";
export type Charge = {
  port: string;
  device?: string;
  requested: number;
  received: number;
  priority: number;
  rule?: string;
  reason: PowerReason;
  ahead: string[];
};
export type Supply = {
  id: string;
  supplied: number;
  status: "measured" | "disconnected" | "missing" | "hidden" | "unavailable" | "closed" | "empty";
  used?: number;
};
export type PowerBill = {
  minute: number;
  sources: Supply[];
  supply: number;
  remaining: number;
  charges: Charge[];
  nextCursor: number;
};
