import type { Part, Triple } from "./blueprint";

// The same socket tree works for fictional creatures. No species lookup:
// proportions, silhouette and articulation are independent choices.
export type Anatomy = {
  plan?: "legs" | "fins" | "wings";
  stance?: "upright" | "four";
  build?: "round" | "long" | "low";
  ears?: "round" | "pointed" | "lop" | "tall" | "small" | "none";
  tail?: "none" | "pom" | "curl" | "brush" | "short";
  coat?: "smooth" | "spines";
  muzzle?: "short" | "long";
  belly?: string;
  nose?: string;
  paws?: string;
  tailTip?: string;
  scarf?: string;
  innerEar?: string;
  spines?: string;
};
export function animal(a: Anatomy = {}): Part[] {
  const out: Part[] = [];
  const cream = a.belly ?? "#ffe6bf",
    dark = "#352326",
    pink = a.innerEar ?? "#f4a28d";
  const upright = a.stance === "upright",
    low = a.build === "low";
  const hip = low ? 0.2 : upright ? 0.28 : 0.255;
  const depth = upright ? 0.53 : a.build === "long" ? 0.94 : 0.76;
  const cy = low ? 0.32 : upright ? 0.49 : 0.415;
  const height = low ? 0.48 : upright ? 0.63 : 0.59;
  const hx = low ? 0.305 : 0.345;
  const hy = low ? 0.405 : upright ? 0.91 : 0.665,
    hz = upright ? 0.065 : depth * 0.4;
  function part(
    id: string,
    parent: string | undefined,
    at: Triple,
    size: Triple,
    color?: string,
    extra: Partial<Part> = {},
  ) {
    out.push({ id, parent, at, size, color, form: "ball", ...extra });
  }
  function socket(id: string, parent: string | undefined, at: Triple, joint: Part["joint"], phase = 0) {
    part(id, parent, at, [0.01, 0.01, 0.01], undefined, { form: "group", joint, phase });
  }
  socket("torso", undefined, [0, cy, 0], "breathe");
  part("body", "torso", [0, 0, 0], [0.62, height, depth]);
  part("belly", "torso", [0, -height * 0.07, depth * 0.32], [0.46, height * 0.73, depth * 0.55], cream);
  for (const side of [-1, 1]) {
    const suffix = side < 0 ? "L" : "R";
    if (upright) {
      socket("shoulder" + suffix, "torso", [side * 0.248, 0.153, 0.036], "swing", -side);
      part(
        "arm" + suffix,
        "shoulder" + suffix,
        [side * 0.036, -0.148, 0.055],
        [0.175, 0.38, 0.195],
        undefined,
        { tilt: side * 0.16 },
      );
      part(
        "hand" + suffix,
        "shoulder" + suffix,
        [side * 0.061, -0.304, 0.065],
        [0.158, 0.14, 0.159],
        a.paws,
      );
    }
    for (const row of upright ? [0] : [-1, 1]) {
      const key = (row === -1 ? "back" : "front") + suffix;
      // The leg pivots inside the torso. Its paw rests on y=0 at neutral pose.
      socket(
        "hip" + key,
        undefined,
        [side * (upright ? 0.152 : 0.171), hip, row * depth * 0.253],
        "stride",
        side * (row || 1),
      );
      part("leg" + key, "hip" + key, [0, -hip * 0.23, 0], [0.193, hip * 0.99, 0.2]);
      part("paw" + key, "hip" + key, [0, 0.082 - hip, 0.033], [0.207, 0.164, 0.242], a.paws);
    }
  }
  socket("head", "torso", [0, hy - cy, hz], "look");
  part("face", "head", [0, 0, 0], [hx * 2, hx * 1.79, hx * 1.86]);
  const long = a.muzzle === "long";
  part("snout", "head", [0, -0.063, hx * 0.81], [0.315, 0.189, long ? 0.32 : 0.192], cream);
  part(
    "nose",
    "head",
    [0, -0.022, hx * 0.81 + (long ? 0.147 : 0.082)],
    [0.096, 0.068, 0.071],
    a.nose ?? dark,
  );
  for (const side of [-1, 1]) {
    const k = side < 0 ? "L" : "R";
    part("eye" + k, "head", [side * 0.132, 0.034, hx * 0.85], [0.069, 0.085, 0.049], dark, {
      joint: "blink",
    });
    part(
      "glint" + k,
      "head",
      [side * 0.132 - 0.011, 0.05, hx * 0.85 + 0.02],
      [0.019, 0.022, 0.01],
      "#ffffff",
      { joint: "blink" },
    );
    part("cheek" + k, "head", [side * 0.194, -0.037, hx * 0.74], [0.071, 0.033, 0.02], pink);
    const style = a.ears ?? "round";
    if (style === "none") continue;
    const lop = style === "lop",
      tall = style === "tall",
      pointed = style === "pointed",
      small = style === "small";
    const len = small ? 0.122 : lop || tall ? 0.45 : pointed ? 0.285 : 0.212;
    const width = small ? 0.124 : pointed ? 0.225 : lop || tall ? 0.159 : 0.205;
    const tilt = side * (lop ? 0.31 : tall ? -0.16 : pointed ? -0.21 : 0);
    const form = pointed ? "cone" : "ball";
    socket(
      "hinge" + k,
      "head",
      [side * (lop ? hx * 0.89 : hx * 0.59), lop ? 0.118 : hx * 0.635, 0],
      "ear",
      side,
    );
    const offset: Triple = lop
      ? [side * 0.044, -0.136, 0.039]
      : [side * 0.013, tall ? 0.14 : 0.014, 0.018];
    part("ear" + k, "hinge" + k, offset, [width, len, 0.156], undefined, { tilt, form });
    part(
      "inner" + k,
      "hinge" + k,
      [offset[0], offset[1] - 0.014, 0.084 + offset[2]],
      [width * 0.57, len * 0.68, 0.043],
      pink,
      { tilt, form },
    );
  }
  if (a.scarf) {
    part("scarf", "torso", [0, hy - cy - 0.196, hz * 0.61], [0.674, 0.153, 0.613], a.scarf);
    part("knot", "torso", [0.188, hy - cy - 0.209, hz * 0.61 + 0.224], [0.15, 0.14, 0.137], a.scarf);
    part(
      "ribbon",
      "torso",
      [0.216, hy - cy - (low ? 0.245 : 0.307), hz * 0.61 + 0.217],
      [0.115, low ? 0.165 : 0.255, 0.082],
      a.scarf,
      { tilt: 0.32, form: "box" },
    );
  }
  const tail = a.tail ?? "short";
  if (tail !== "none") {
    socket("tail", "torso", [0, 0.006, -depth * 0.42], "wag");
    if (tail === "curl") {
      for (let i = 0; i < 9; i++) {
        const t = i * Math.PI * 0.164;
        part(
          "curl" + i,
          "tail",
          [0.05 * Math.sin(t), 0.32 * (1 - Math.cos(t)), 0.04 - 0.3 * Math.sin(t) - 0.288],
          [0.235 + 0.015 * i, 0.253, 0.282],
          i > 6 ? a.tailTip : undefined,
        );
      }
      part("base", "tail", [0, 0, -0.1], [0.21, 0.22, 0.34]);
    } else if (tail === "brush") {
      for (let i = 0; i < 5; i++)
        part(
          "tuft" + i,
          "tail",
          [0, 0.04 * i * i * 0.55, -0.128 * i],
          [0.235, 0.276, 0.306],
          i === 4 ? a.tailTip : undefined,
        );
    } else
      part(
        "puff",
        "tail",
        [0, 0.02, -0.082],
        [0.233, 0.215, 0.235],
        tail === "pom" ? (a.tailTip ?? cream) : a.tailTip,
      );
  }
  if (a.coat === "spines") {
    for (let ring = 0; ring < 4; ring++)
      for (let i = 0; i < 9; i++) {
        const theta = (i - 4) * 0.365 + (ring % 2 ? 0.09 : 0),
          u = ring * 0.35 - 0.93,
          rad = Math.sqrt(1 - u * u);
        part(
          "spine" + ring + "_" + i,
          "torso",
          [0.334 * rad * Math.sin(theta), height * 0.53 * rad * Math.cos(theta), u * depth * 0.5],
          [0.151, 0.223, 0.155],
          a.spines ?? "#80543b",
          { form: "cone", tilt: -theta },
        );
      }
  }
  return out;
}
