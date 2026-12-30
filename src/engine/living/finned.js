// Factory text for QuickJS. The long axis is +Z, matching the simulation heading.
const trunk = new THREE.Group(),
  tail = new THREE.Group();
root.add(trunk);
trunk.add(tail);
tail.position.z = -0.31;
const coat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.39, vertexColors: true });
const paint = (color, glow = 0) =>
  new THREE.MeshStandardMaterial({
    color,
    roughness: 0.45,
    emissive: color,
    emissiveIntensity: glow,
  });
const milk = paint(p.belly || "#fff3c6", 0.18),
  pearl = paint("#ffe298", 0.26),
  fin = paint(p.finColor || "#f56636", 0.18),
  dark = paint("#192d4a"),
  gleam = paint("#ffffff", 0.48);
const sphere = new THREE.SphereGeometry(1, 16, 10);
function piece(parent, name, material, pos, scale, geometry = sphere) {
  const o = new THREE.Mesh(geometry, material);
  o.name = name;
  o.position.set(...pos);
  o.scale.set(...scale);
  parent.add(o);
  return o;
}
// An asymmetric fusiform hull: high shoulders and a narrow caudal peduncle.
const hull = new THREE.SphereGeometry(1, 28, 20);
const pos = hull.attributes.position,
  colors = [];
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i),
    y = pos.getY(i),
    z = pos.getZ(i);
  const width = 1 + 0.45 * z - 0.16 * z * z;
  pos.setXYZ(i, x * width, y * width + 0.08 * z, z);
  const c = Math.max(0, y);
  colors.push(1 - 0.05 * c, 1 - 0.48 * c, 1 - 0.42 * c);
}
hull.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
hull.computeVertexNormals();
const length = p.longBody ? 0.65 : 0.53;
piece(trunk, "body", coat, [0, 0, 0.085], [0.22, 0.245, length], hull);
piece(trunk, "belly", milk, [0, -0.095, 0.156], [0.211, 0.166, length * 0.824]);
// Smooth bevels on the ridges keep the silhouette readable from above.
function fan(parent, name, outline, thickness) {
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness,
    curveSegments: 8,
    bevelSegments: 3,
    bevelThickness: 0.012,
    bevelSize: 0.013,
  });
  geometry.translate(0, 0, -thickness / 2);
  geometry.rotateY(-Math.PI / 2);
  return piece(parent, name, fin, [0, 0, 0], [1, 1, 1], geometry);
}
const ridge = new THREE.Shape();
ridge.moveTo(0.192, 0.192);
ridge.quadraticCurveTo(0.08, 0.342, -0.132, 0.344);
ridge.quadraticCurveTo(-0.08, 0.285, -0.19, 0.16);
ridge.lineTo(0.192, 0.192);
fan(trunk, "dorsal", ridge, 0.027);
piece(trunk, "dorsal edge", pearl, [0, 0.302, -0.046], [0.031, 0.015, 0.067]).rotation.x = -0.26;
const fins = [];
tail.position.z = 0.085 - length * 0.72;
piece(tail, "caudal stem", fin, [0, -0.015, -0.063], [0.061, 0.081, 0.128]);
const fork = new THREE.Shape();
fork.moveTo(-0.045, 0.039);
fork.bezierCurveTo(-0.17, 0.09, -0.26, 0.254, -0.438, 0.233);
fork.quadraticCurveTo(-0.42, 0.09, -0.291, -0.012);
fork.quadraticCurveTo(-0.41, -0.106, -0.403, -0.212);
fork.bezierCurveTo(-0.243, -0.226, -0.167, -0.095, -0.045, -0.057);
fork.closePath();
fan(tail, "tail fin", fork, 0.038);
for (const s of [-1, 1]) {
  for (const side of [-1, 1])
    piece(
      tail,
      "fin ray",
      pearl,
      [side * 0.032, s * 0.095 - 0.012, -0.25],
      [0.006, 0.011, 0.126],
    ).rotation.x = s * 0.616;
  const sleeve = new THREE.Group();
  sleeve.position.set(s * 0.18, -0.032, 0.082);
  trunk.add(sleeve);
  piece(sleeve, "pectoral fin", fin, [s * 0.078, -0.015, -0.059], [0.126, 0.036, 0.079]).rotation.y =
    s * 0.6;
  fins.push(sleeve);
  const eyeZ = 0.085 + length * 0.56;
  piece(trunk, "iris", milk, [s * 0.213, 0.05, eyeZ], [0.05, 0.092, 0.087]);
  piece(trunk, "pupil", dark, [s * 0.243, 0.053, eyeZ + 0.01], [0.041, 0.068, 0.065]);
  piece(trunk, "catchlight", gleam, [s * 0.273, 0.095, eyeZ + 0.016], [0.018, 0.02, 0.02]);
  piece(trunk, "cheek", fin, [s * 0.221, -0.035, eyeZ - 0.045], [0.012, 0.023, 0.044]);
  for (let i = 0; i < 3; i++) {
    const z = 0.13 - length * i * 0.22;
    piece(
      trunk,
      "pearl spot",
      pearl,
      [s * (0.195 - i * 0.019), 0.128 - i * 0.008, z],
      [0.027, 0.03 - i * 0.004, 0.043 - i * 0.006],
    );
  }
}
piece(trunk, "mouth", fin, [0, -0.008, length + 0.078], [0.067, 0.029, 0.027]);
return {
  update(t, night, d) {
    const phase = Number(d.beatPhase) || 0;
    const beat = t * (6.2 + 0.5 * Math.sin(phase)) + phase;
    coat.color.set(d.color || p.color).offsetHSL(0.028 * Math.sin(phase), 0, 0.022 * Math.cos(phase));
    coat.emissive.copy(coat.color);
    coat.emissiveIntensity = night ? 0.48 : 0.07;
    fin.emissiveIntensity = night ? 0.35 : 0.1;
    pearl.emissiveIntensity = night ? 0.58 : 0.18;
    trunk.scale.setScalar(0.965 + 0.062 * Math.sin(phase + 0.8));
    trunk.position.y = 0.234 + 0.021 * Math.sin(t * 2 + phase);
    trunk.rotation.y = 0.081 * Math.sin(beat);
    trunk.rotation.z = 0.062 * Math.sin(0.45 * beat);
    tail.rotation.y = 0.6 * Math.sin(beat - 0.9);
    fins[0].rotation.z = -(fins[1].rotation.z = 0.32 * Math.sin(0.75 * beat));
  },
};
