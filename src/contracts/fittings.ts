// A small public catalogue. Socket identity belongs to the host, while the
// fitted part keeps its own identity through local edits and model swaps.
export const wingAsset = {
  id: "wing",
  version: 1,
  source: "Guji Island: Project Genesis",
  license: "GPL-3.0-only",
} as const;
export type Socket = "left" | "right" | "hub";
export type WingStyle = {
  asset: "wing";
  color: string;
  tip: string;
  span: number;
  bend: number;
  joint: "fixed" | "hinge" | "axle";
  drive: "still" | "wind" | "light";
  speed: 1 | 2 | 3;
};
export type Fitting = {
  id: string;
  socket: Socket;
  style: WingStyle;
  // Angle in 1/240 turns. Written once by the world, never by the renderer.
  phase: number;
  lamp?: string;
};
export type Mounts = { version: 1; revision: number; parts: Fitting[] };
export type FitEdit = { socket: Socket; revision: number; style?: WingStyle };
