import * as T from "three";
import { edge } from "../engine/library";
import { type World, dice } from "../engine/types";
import { TAU, bake, mesh, oval, part, petal, stone } from "./forms";
import { GROUND } from "../engine/position";
export { GROUND, elevation } from "../engine/position";
function band(g: T.Object3D, seed: number, profile: [number, number, string][], scale = 1) {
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
  const land = mesh(
    g,
    b,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      side: T.DoubleSide,
    }),
    [0, 0, 0],
  );
  land.receiveShadow = true;
  land.castShadow = false;
  return land;
}
export function terrain(w: World) {
  const g = new T.Group();
  if (w.mode === "blank") {
    const floor = mesh(
      g,
      new T.PlaneGeometry(150, 150),
      new T.MeshStandardMaterial({ color: "#fffcf4", roughness: 1 }),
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
    return g;
  }
  // Layered sloping sand, exposed soil and rolled grass lip.
  band(g, w.seed, [
    [-6, 0.23, "#ffd687"],
    [-0.53, 0.33, "#ffc46d"],
    [-0.27, 0.3, "#ffda87"],
    [-0.05, 0.226, "#ffe3a0"],
    [0.16, 0.12, "#ffedb2"],
    [0.32, -0.025, "#fcebb9"],
    [0.44, -0.25, "#ffeece"],
  ]);
  band(g, w.seed, [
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
  ]);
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
    bake(clump, false);
  }
  bake(scatter, false);
  bake(stones);
  return g;
}
export function islet() {
  const g = new T.Group();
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
  );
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
