import * as T from "three";
import { edge } from "../engine/library";
import { type World, dice } from "../engine/types";
import { TAU, bake, mesh, oval, part, petal, stone } from "./forms";
import { GROUND } from "../engine/position";
export { GROUND, elevation } from "../engine/position";

export type SnowUniforms = {
  uSnow: { value: number };
  uSnowNight: { value: number };
};

export type SnowController = {
  update: (amount: number, night: number) => void;
};

export type SnowSurfaceOptions = {
  minY: number;
  slope: number;
  max: number;
  sparkle?: number;
  localY?: boolean;
};

export function createSnowUniforms(): SnowUniforms {
  return {
    uSnow: { value: 0 },
    uSnowNight: { value: 0 },
  };
}

const SNOW_VERTEX_PARS = /* glsl */ `
varying vec3 vSnowPos;
varying vec3 vSnowNormal;
varying float vSnowLocalY;
`;

const SNOW_VERTEX_BODY = /* glsl */ `
vec4 snowWorldPos = modelMatrix * vec4( transformed, 1.0 );
vSnowPos = snowWorldPos.xyz;
vSnowNormal = normalize( mat3( modelMatrix ) * objectNormal );
vSnowLocalY = transformed.y;
`;

const SNOW_FRAGMENT_PARS = /* glsl */ `
uniform float uSnow;
uniform float uSnowNight;
uniform float uSnowMinY;
uniform float uSnowSlope;
uniform float uSnowMax;
uniform float uSnowSparkle;
uniform float uSnowUseLocalY;
varying vec3 vSnowPos;
varying vec3 vSnowNormal;
varying float vSnowLocalY;

float snowHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 );
}

float snowNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( snowHash( i ), snowHash( i + vec2( 1.0, 0.0 ) ), f.x ),
    mix( snowHash( i + vec2( 0.0, 1.0 ) ), snowHash( i + vec2( 1.0, 1.0 ) ), f.x ),
    f.y
  );
}
`;

export function attachSnowSurface(
  material: T.MeshStandardMaterial,
  shared: SnowUniforms,
  opts: SnowSurfaceOptions,
) {
  const minY = { value: opts.minY };
  const slope = { value: opts.slope };
  const max = { value: opts.max };
  const sparkle = { value: opts.sparkle ?? 0.35 };
  const useLocalY = { value: opts.localY ? 1 : 0 };
  material.customProgramCacheKey = () => "guji-ground-snow-v1";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = shared.uSnow;
    shader.uniforms.uSnowNight = shared.uSnowNight;
    shader.uniforms.uSnowMinY = minY;
    shader.uniforms.uSnowSlope = slope;
    shader.uniforms.uSnowMax = max;
    shader.uniforms.uSnowSparkle = sparkle;
    shader.uniforms.uSnowUseLocalY = useLocalY;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + SNOW_VERTEX_PARS)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + SNOW_VERTEX_BODY);

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + SNOW_FRAGMENT_PARS)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float gujiSnowMask = 0.0;
float gujiSnowGlint = 0.0;
if ( uSnow > 0.002 ) {
  vec3 sn = normalize( vSnowNormal + vec3( 0.0, 1e-4, 0.0 ) );
  float up = clamp( sn.y, 0.0, 1.0 );
  float refY = mix( vSnowPos.y, vSnowLocalY, uSnowUseLocalY );
  float alt = smoothstep( uSnowMinY - 0.08, uSnowMinY + 0.14, refY );
  float n1 = snowNoise( vSnowPos.xz * 1.15 + vec2( 1.7, -0.9 ) );
  float n2 = snowNoise( vSnowPos.xz * 3.1 + vec2( -2.3, 4.1 ) );
  float patchN = n1 * 0.65 + n2 * 0.35;
  float edgeT = mix( 1.06, -0.24, uSnow );
  float grow = smoothstep( edgeT - 0.22, edgeT + 0.22, patchN * 0.56 + up * 0.44 );
  float slopeMask = smoothstep( uSnowSlope, uSnowSlope + 0.28, up );
  gujiSnowMask = clamp( grow * slopeMask * alt * smoothstep( 0.0, 0.28, uSnow ), 0.0, 1.0 ) * uSnowMax;
  vec3 snowWarm = vec3( 0.96, 0.98, 1.0 );
  vec3 snowCool = mix( vec3( 0.85, 0.92, 0.99 ), vec3( 0.74, 0.83, 0.97 ), uSnowNight );
  vec3 snowTint = mix( snowCool, snowWarm, smoothstep( 0.22, 0.86, patchN * 0.5 + up * 0.5 ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, snowTint, gujiSnowMask );
  vec2 cell = floor( vSnowPos.xz * 19.0 );
  float spark = snowHash( cell );
  float pulse = pow( max( 0.0, sin( spark * 62.83 + vSnowPos.x * 3.0 + vSnowPos.z * 2.5 ) ), 6.0 );
  gujiSnowGlint = step( 0.915, spark ) * pulse * gujiSnowMask * uSnowSparkle;
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
if ( gujiSnowMask > 0.002 ) {
  roughnessFactor = mix( roughnessFactor, 0.84 - gujiSnowGlint * 0.32, gujiSnowMask );
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
if ( gujiSnowMask > 0.002 ) {
  vec3 snowLift = mix( vec3( 0.055, 0.072, 0.095 ), vec3( 0.032, 0.052, 0.092 ), uSnowNight );
  totalEmissiveRadiance += snowLift * gujiSnowMask;
  totalEmissiveRadiance += vec3( 0.26, 0.31, 0.38 ) * gujiSnowGlint * ( 1.0 - 0.45 * uSnowNight );
}`,
      );
  };
}

function snowBlanket(
  g: T.Object3D,
  seed: number,
  shared: SnowUniforms,
  scale = 1,
  baseY = 0.555,
  profile: [number, number, number][] = [
    [-6, 0.015, 0.005],
    [-2.6, 0.019, 0.008],
    [-1.45, 0.038, 0.016],
    [-0.86, 0.05, 0.02],
    [-0.64, 0.034, 0.014],
    [-0.51, -0.012, 0.008],
    [-0.445, -0.078, 0.004],
  ],
) {
  const n = 168;
  const vertices: number[] = [];
  const indices: number[] = [];
  const colors: number[] = [];
  const shift = (seed % 628) / 100;

  for (let j = 0; j < profile.length; j++) {
    const [offset, dy, waveAmp] = profile[j];
    const outer = j >= profile.length - 2;
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n;
      const r =
        offset < -4.5 ? (offset === -6 ? 0 : -offset - 5) : (edge(a, seed) + offset) * scale;
      const x = r * Math.cos(a);
      const z = r * Math.sin(a);
      const ripple =
        offset === -6
          ? 0
          : (0.52 * Math.sin(a * 3 + shift) +
              0.31 * Math.cos(a * 5 - shift * 0.7) +
              0.17 * Math.sin(a * 9 + 1.4)) *
            waveAmp;
      // Keep the central plaza around Guji and the cottage steps gentle so feet never sink.
      const centerCalm = scale < 0.6 ? 1 : T.MathUtils.smoothstep(r, 1.35, 2.85);
      const y = dy + ripple * (0.45 + 0.55 * centerCalm);
      vertices.push(x, y, z);

      const shade = outer
        ? 0.92
        : 0.955 + 0.045 * T.MathUtils.clamp(ripple / Math.max(waveAmp, 1e-4), -1, 1);
      const c = new T.Color().setRGB(shade * 0.96, shade * 0.985, Math.min(1, shade * 1.02));
      colors.push(c.r, c.g, c.b);
      if (j) {
        const k = (j - 1) * n + i;
        const next = (j - 1) * n + ((i + 1) % n);
        indices.push(k, next, k + n, next, next + n, k + n);
      }
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.01,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  attachSnowSurface(material, shared, {
    minY: -10,
    slope: -1,
    max: 0.55,
    sparkle: 0.72,
  });

  const layer = mesh(g, geo, material, [0, baseY, 0]);
  layer.receiveShadow = true;
  layer.castShadow = false;
  layer.visible = false;
  return layer;
}

export function applySnow(root: T.Object3D | undefined, amount: number, night: number) {
  const ctrl = root?.userData.snow as SnowController | undefined;
  ctrl?.update(T.MathUtils.clamp(amount, 0, 1), T.MathUtils.clamp(night, 0, 1));
}

export const applyGroundSnow = applySnow;

function band(
  g: T.Object3D,
  seed: number,
  profile: [number, number, string][],
  scale = 1,
  shared?: SnowUniforms,
  snowOpts?: SnowSurfaceOptions,
) {
  const n = 168,
    vertices: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  for (let j = 0; j < profile.length; j++) {
    const [offset, y, c] = profile[j];
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n;
      const r = offset < -4.5 ? (offset === -6 ? 0 : -offset - 5) : (edge(a, seed) + offset) * scale;
      vertices.push(r * Math.cos(a), y, r * Math.sin(a));
      const color = new T.Color(c).multiplyScalar(
        offset === -6 ? 1 : 1 + 0.024 * Math.cos(a * 5) + 0.025 * Math.sin(a * 13 + 3),
      );
      colors.push(color.r, color.g, color.b);
      if (j) {
        const k = (j - 1) * n + i,
          next = (j - 1) * n + ((i + 1) % n);
        indices.push(k, next, k + n, next, next + n, k + n);
      }
    }
  }
  const b = new T.BufferGeometry();
  b.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  b.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  b.setIndex(indices);
  b.computeVertexNormals();
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    side: T.DoubleSide,
  });
  if (shared && snowOpts) attachSnowSurface(material, shared, snowOpts);
  const land = mesh(g, b, material, [0, 0, 0]);
  land.receiveShadow = true;
  land.castShadow = false;
  return land;
}
export function terrain(w: World) {
  const g = new T.Group();
  const shared: SnowUniforms = {
    uSnow: { value: 0 },
    uSnowNight: { value: 0 },
  };
  if (w.mode === "blank") {
    const floorMat = new T.MeshStandardMaterial({ color: "#fffcf4", roughness: 1 });
    attachSnowSurface(floorMat, shared, {
      minY: 0,
      slope: 0.2,
      max: 0.85,
      sparkle: 0.55,
    });
    const floor = mesh(
      g,
      new T.PlaneGeometry(150, 150),
      floorMat,
      [0, GROUND, 0],
      [1, 1, 1],
      [-Math.PI / 2, 0, 0],
    );
    floor.castShadow = false;
    const lines = new T.GridHelper(34, 68, 0xe5e8df, 0xe1e4d7);
    lines.position.y = GROUND + 0.002;
    lines.material.opacity = 0.24;
    lines.material.transparent = true;
    g.add(lines);
    g.userData.snow = {
      update(amount: number, night: number) {
        shared.uSnow.value = amount;
        shared.uSnowNight.value = night;
        lines.material.opacity = 0.24 - 0.1 * amount;
      },
    } satisfies SnowController;
    return g;
  }
  // Layered sloping sand, exposed soil and rolled grass lip.
  band(
    g,
    w.seed,
    [
      [-6, 0.23, "#ffd687"],
      [-0.53, 0.33, "#ffc46d"],
      [-0.27, 0.3, "#ffda87"],
      [-0.05, 0.226, "#ffe3a0"],
      [0.16, 0.12, "#ffedb2"],
      [0.32, -0.025, "#fcebb9"],
      [0.44, -0.25, "#ffeece"],
    ],
    1,
    shared,
    { minY: 0.19, slope: 0.52, max: 0.82, sparkle: 0.42 },
  );
  band(
    g,
    w.seed,
    [
      [-6, 0.565, "#b1dc62"],
      [-2.6, 0.572, "#b7df69"],
      [-1.26, 0.571, "#a5d762"],
      [-0.82, 0.57, "#a2d65b"],
      [-0.65, 0.55, "#a0d557"],
      [-0.53, 0.51, "#a6d84e"],
      [-0.46, 0.44, "#81be4f"],
      [-0.45, 0.4, "#6caa54"],
      [-0.48, 0.38, "#ba8a59"],
      [-0.44, 0.29, "#ce935f"],
    ],
    1,
    shared,
    { minY: 0.44, slope: 0.45, max: 0.96, sparkle: 0.55 },
  );
  const scatter = part(g),
    rng = dice(w.seed + 23);
  const leaf = ["#579f49", "#8dc644", "#73bd47", "#b9dc55", "#a6d94b"];
  for (let i = 0; i < 245; i++) {
    const a = rng() * TAU,
      r = Math.sqrt(rng()) * (edge(a, w.seed) - 0.92);
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    if (Math.abs(x) < 0.96 && z < 2.4 && z > -0.5) continue;
    if (i % 3 === 0) {
      const shade = leaf[i % leaf.length];
      for (let j = -1; j < 2; j++) {
        const h = 0.05 + rng() * 0.1;
        oval(
          scatter,
          shade,
          [x + 0.04 * j, 0.579 + h * 0.33, z],
          [0.025, h * 0.63, 0.018],
          [0, 0, -0.45 * j + 0.2],
          6,
        );
      }
    } else if (i % 5 === 1) {
      const h = rng() * 0.06 + 0.052;
      petal(
        scatter,
        i % 2 ? "#fff9e2" : "#ffda52",
        [x, 0.616, z],
        h,
        [-1.28, rng() * 0.22, 0],
        "#ffb734",
        5,
      );
    } else {
      for (let j = 0; j < 2; j++)
        oval(
          scatter,
          i % 4 ? "#cde873" : "#91cb55",
          [x + 0.13 * j, 0.573, z - 0.06 * j],
          [0.04 + 0.045 * rng(), 0.005, 0.036],
          [0, rng(), 0],
          6,
        );
    }
  }
  const stones = part(g);
  for (let j = 0; j < 94; j++) {
    const a = TAU * rng(),
      r = edge(a, w.seed) - 0.3 + rng() * 0.51,
      x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    const h = 0.018 + rng() * 0.051,
      y = 0.18 - (r - edge(a, w.seed)) * 0.43 + 0.03;
    oval(
      stones,
      j % 5 ? "#ffd489" : "#fff6cb",
      [x, y, z],
      [h * 1.3, h * 0.59, h],
      [0.1, rng() * 6, 0.12],
      7,
    );
  }
  for (let j = 0; j < 9; j++) {
    const a = (j * TAU) / 9 + 0.27 + rng() * 0.36;
    const r = edge(a, w.seed) + 0.42 + rng() * 0.76;
    for (let i = 0; i < 3; i++) {
      const x = Math.cos(a) * r + 0.3 * i,
        z = Math.sin(a) * r + 0.22 * rng();
      const h = (i === 0 ? 0.29 : 0.17) * (0.55 + rng());
      stone(
        stones,
        ["#7d94a3", "#9cafab", "#8ca7a6"][i],
        [x, 0.009, z],
        [h, h * 0.95, h * 1.24],
        [0.04, rng() * 3, 0.18],
      );
    }
  }
  for (let j = 0; j < 19; j++) {
    const a = (j * TAU) / 19 + 0.7,
      r = edge(a, w.seed) - 0.87;
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    if (z > 2.7 && Math.abs(x) < 1.9) continue;
    const clump = part(g, [x, 0.59, z]);
    clump.userData.scenery = true;
    for (let i = -1; i <= 1; i++) {
      const h = rng() * 0.24 + 0.15;
      oval(
        clump,
        ["#59ad58", "#7ac94a", "#a1d54b"][i + 1],
        [0.22 * i, 0, 0],
        [h * 1.2, h * 0.95, h],
        [0.1, 0.5, 0.1],
        10,
      );
    }
    const baked = bake(clump, false);
    if (baked) {
      attachSnowSurface(baked.material as T.MeshStandardMaterial, shared, {
        minY: 0.52,
        slope: 0.32,
        max: 0.92,
        sparkle: 0.45,
      });
    }
  }
  const bakedScatter = bake(scatter, false);
  if (bakedScatter) {
    attachSnowSurface(bakedScatter.material as T.MeshStandardMaterial, shared, {
      minY: 0.54,
      slope: 0.2,
      max: 0.84,
      sparkle: 0.35,
    });
  }
  const bakedStones = bake(stones);
  if (bakedStones) {
    attachSnowSurface(bakedStones.material as T.MeshStandardMaterial, shared, {
      minY: 0.16,
      slope: 0.35,
      max: 0.9,
      sparkle: 0.5,
    });
  }

  // 3D snow blanket + scalloped snow lip and perimeter drifts that rise as snow accumulates.
  const blanket = snowBlanket(g, w.seed, shared, 1, 0.555);
  const drifts = part(g);
  drifts.visible = false;
  const driftRng = dice(w.seed + 191);
  for (let j = 0; j < 16; j++) {
    const a = (j * TAU) / 16 + 0.18 + driftRng() * 0.22;
    const r = edge(a, w.seed) - 0.92 - driftRng() * 0.55;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // Keep front steps and center walking plaza clear.
    if (z > 1.8 && Math.abs(x) < 1.85) continue;
    const mound = part(drifts, [x, 0.562, z]);
    mound.rotation.y = driftRng() * TAU;
    const w0 = 0.32 + driftRng() * 0.24;
    const h0 = 0.08 + driftRng() * 0.065;
    const d0 = 0.24 + driftRng() * 0.18;
    oval(mound, "#f7fbff", [0, h0 * 0.38, 0], [w0, h0, d0], [0, 0, 0], 11);
    oval(
      mound,
      "#edf6ff",
      [w0 * 0.62, h0 * 0.28, d0 * 0.2],
      [w0 * 0.68, h0 * 0.72, d0 * 0.75],
      [0, 0.4, 0],
      10,
    );
    if (j % 2 === 0) {
      oval(
        mound,
        "#f3f9ff",
        [-w0 * 0.54, h0 * 0.24, -d0 * 0.18],
        [w0 * 0.56, h0 * 0.62, d0 * 0.64],
        [0, -0.35, 0],
        9,
      );
    }
    const bakedDrift = bake(mound, true);
    if (bakedDrift) {
      bakedDrift.receiveShadow = true;
      attachSnowSurface(bakedDrift.material as T.MeshStandardMaterial, shared, {
        minY: -10,
        slope: -1,
        max: 0.28,
        sparkle: 0.68,
      });
    }
  }
  g.userData.snowDrifts = drifts;
  g.userData.snow = {
    update(amount: number, night: number) {
      shared.uSnow.value = amount;
      shared.uSnowNight.value = night;
      const blanketRise = T.MathUtils.smoothstep(amount, 0.16, 1);
      blanket.visible = blanketRise > 0.004;
      if (blanket.visible) {
        // Rise smoothly out of the frosted turf so snow thickens without z-fighting
        // while keeping the central plaza beneath character ground shadows.
        blanket.scale.y = 0.25 + 0.75 * blanketRise;
        blanket.position.y = 0.545 + 0.016 * blanketRise;
      }
      const driftRise = T.MathUtils.smoothstep(amount, 0.28, 1);
      drifts.visible = driftRise > 0.004;
      if (drifts.visible) {
        drifts.scale.y = 0.05 + 0.95 * driftRise;
        drifts.position.y = 0.562 * (1 - drifts.scale.y);
      }
    },
  } satisfies SnowController;
  return g;
}
export function islet() {
  const g = new T.Group();
  const shared: SnowUniforms = {
    uSnow: { value: 0 },
    uSnowNight: { value: 0 },
  };
  band(
    g,
    37,
    [
      [-6, 0.54, "#c7e87e"],
      [-1.68, 0.55, "#afe069"],
      [-0.8, 0.5, "#9dd652"],
      [-0.4, 0.38, "#6bb756"],
      [-0.33, 0.34, "#c69854"],
      [-0.14, 0.25, "#ffe084"],
      [0.36, -0.02, "#ffde98"],
      [0.45, -0.2, "#f1c989"],
    ],
    0.36,
    shared,
    { minY: 0.24, slope: 0.45, max: 0.94, sparkle: 0.5, localY: true },
  );
  const cap = snowBlanket(g, 37, shared, 0.36, 0.535, [
    [-6, 0.024, 0.007],
    [-1.68, 0.032, 0.011],
    [-0.96, 0.014, 0.009],
    [-0.58, -0.045, 0.005],
  ]);
  g.userData.snow = {
    update(amount: number, night: number) {
      shared.uSnow.value = amount;
      shared.uSnowNight.value = night;
      const rise = T.MathUtils.smoothstep(amount, 0.18, 1);
      cap.visible = rise > 0.004;
      if (cap.visible) {
        cap.scale.y = 0.25 + 0.75 * rise;
        cap.position.y = 0.523 + 0.019 * rise;
      }
    },
  } satisfies SnowController;
  return g;
}
export function sea(seed: number) {
  const uniforms = {
    time: { value: 0 },
    shift: { value: (seed % 628) / 100 },
    nearColor: { value: new T.Color() },
    farColor: { value: new T.Color() },
    light: { value: 1 },
    mist: { value: new T.Color() },
    eye: { value: new T.Vector2() },
    invProj: { value: new T.Matrix4() },
    camWorld: { value: new T.Matrix4() },
  };
  const shader = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec3 vOrigin;
 varying vec3 vFar;
 uniform mat4 invProj,camWorld;
 void main(){
  vec4 a=invProj*vec4(position.xy,-1.,1.),b=invProj*vec4(position.xy,1.,1.);
  a/=a.w;b/=b.w;
  vOrigin=(camWorld*vec4(a.xyz,1.)).xyz;
  vFar=(camWorld*vec4(b.xyz,1.)).xyz;
  gl_Position=vec4(position.xy,1.,1.);
 }`,
    fragmentShader: `varying vec3 vOrigin;
 varying vec3 vFar;
 uniform float time,shift,light;
 uniform vec3 nearColor,farColor,mist;
 uniform vec2 eye;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.13,311.72)))*43758.45);}
 float noise(vec2 p){
  vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
 }
 void main(){
  vec3 dir=normalize(vFar-vOrigin);
  float hit=-vOrigin.y/min(dir.y,-1e-4);
  vec2 p=(vOrigin+dir*hit).xz;
  float a=atan(p.y,p.x),r=length(p);
  float d=r-(5.08+.28*sin(3.*a+shift)+.19*cos(5.*a-shift*.5)+.11*sin(a*8.+1.9)+.07*sin(a*12.+shift));
  float wave=noise(p*.92+time*.13)*.27+.062*cos(a*24.+time*1.03)+.045*sin(time*1.5+p.y);
  float shore=d-wave;
  float deep=smoothstep(.14,4.8,shore);
  float sky=smoothstep(3.,13.,-dot(p,eye));
  float n=noise(p*vec2(1.17,2.5)+vec2(.03,-.12)*time);
  vec3 col=mix(nearColor,farColor,.2*deep+.65*smoothstep(.48,4.8,shore+n*.73));
  col*=.98+.09*noise(p*.5+time*.04)+.05*n;
  col=mix(col,mist,sky*.92);
  float l1=1.-smoothstep(.01,.062,abs(shore-.235-.064*cos(time*1.3)));
  float l2=(1.-smoothstep(.002,.036,abs(shore-.642-.11*cos(time*1.27+.6))))*smoothstep(.28,.6,n);
  float foam=l1*.89+l2*.74+(1.-smoothstep(.08,.46,shore))*.18;
  col=mix(col,vec3(.88,1.,.96)*light,clamp(foam,0.,1.));
  vec2 uv=p*vec2(1.52,2.32);
  vec2 id=floor(uv),f=fract(uv)-.5;
  float h=hash(id);
  f.y+=.18*sin(uv.x*1.13+time*.74+h*12.)+.11*sin(time+h);
  f.x+=.14*sin(time*.72+h*9.2);
  float shine=pow(max(0.,sin(time*1.66+h*112.)),4.);
  float ray=1.-smoothstep(.013,.046,abs(f.y)+pow(abs(f.x)*3.25,3.)*.14);
  float ray2=1.-smoothstep(.006,.036,abs(f.x)+abs(f.y)*abs(f.y)*2.);
  col+=vec3(.62,.8,.83)*light*(ray*(.065+.76*shine)+.88*step(.84,h)*shine*ray2);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
  });
  // 全屏海面：逐像素与 y=0 平面求交，正交相机缩小时也不会露出平面边缘。
  const plane = new T.Mesh(new T.PlaneGeometry(2, 2), shader);
  plane.frustumCulled = false;
  plane.renderOrder = -1;
  return { plane, uniforms };
}
