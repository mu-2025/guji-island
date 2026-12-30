// Tangerine reef fish. The bands follow the same ellipsoid as the body.
const body = new THREE.Group(), tail = new THREE.Group();
root.add(body);
body.add(tail);
tail.position.x = -0.37;
const paint = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
const orange = paint(p.color), cream = paint("#fff9dd"), ink = paint("#352b48"),
  coral = paint("#f65b34"), gold = paint("#ffc053");
const sphere = new THREE.SphereGeometry(1, 28, 18);
function oval(parent, material, x, y, z, a, b, c, angle = 0) {
  const mesh = new THREE.Mesh(sphere, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(a, b, c);
  mesh.rotation.z = angle;
  parent.add(mesh);
  return mesh;
}
oval(body, orange, 0, 0, 0, 0.46, 0.265, 0.215);
function band(center, width, material, scale) {
  const geometry = new THREE.SphereGeometry(1, 32, 8, 0, 2 * Math.PI, center - width / 2, width);
  geometry.rotateZ(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(0.46, 0.265 * scale, 0.215 * scale);
  body.add(mesh);
}
for (const center of [1.23, 1.88, 2.42]) {
  band(center, 0.32, ink, 1.012);
  band(center, 0.22, cream, 1.022);
}
oval(body, coral, -0.08, 0.219, 0, 0.19, 0.102, 0.037, 0.18);
oval(body, gold, -0.05, 0.228, 0, 0.16, 0.077, 0.041, 0.18);
const fins = [];
for (const side of [-1, 1]) {
  oval(tail, coral, -0.15, side * 0.07, 0, 0.166, 0.088, 0.039, -side * 0.74);
  oval(tail, gold, -0.129, side * 0.06, 0, 0.127, 0.061, 0.043, -side * 0.74);
  const fin = oval(body, gold, -0.06, -0.05, side * 0.224, 0.14, 0.065, 0.04, 0.38);
  fins.push(fin);
  oval(body, cream, 0.309, 0.054, side * 0.144, 0.081, 0.086, 0.043);
  oval(body, ink, 0.325, 0.058, side * 0.167, 0.06, 0.065, 0.036);
  oval(body, cream, 0.343, 0.081, side * 0.199, 0.017, 0.017, 0.009);
}
oval(body, coral, 0.449, -0.04, 0, 0.031, 0.025, 0.056);
return {
  update(t, night, d) {
    const beat = t * (night ? 3 : 5) * d.swimRate;
    orange.color.set(d.color);
    body.position.y = 0.28 + 0.014 * Math.sin(beat * 0.5);
    body.rotation.y = 0.12 * Math.sin(beat);
    tail.rotation.y = 0.58 * Math.sin(beat - 0.8);
    fins[0].rotation.y = -(fins[1].rotation.y = 0.48 + 0.23 * Math.cos(beat));
  },
};
