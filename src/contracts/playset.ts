import type { CropRecipe } from "./ports";
import type { Signal } from "./relations";

// References are indexes into this file's role list, never world identifiers.
export type Slot = "lit" | "chilled" | "resident" | "plant" | "supply";
export type PortableLaw = {
  kind: "power";
  target: number;
  subject?: number;
  when: Signal;
  unless?: Exclude<Signal, "always">;
  priority: number;
  value: boolean;
  remaining?: number;
  nights?: number;
};
export type PortableCrop = Omit<CropRecipe, "version" | "input"> & {
  kind: "crop";
  target: number;
  input: number;
};
export type Playset = {
  format: "guji-playset";
  version: 1;
  permissions: ("power" | "crop")[];
  slots: Slot[];
  rules: (PortableLaw | PortableCrop)[];
};
