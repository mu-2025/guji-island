// Generic winged body for the QuickJS factory. Flap around the shoulders, not the origin.
const body = new THREE.Group(),
  wings = [];
root.add(body);
const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.56 });
const feathers = mat(p.color),
  tips = mat(p.wingColor || "#315385"),
  belly = mat(p.belly || "#fff4ce"),
  beak = mat(p.beakColor || "#ffab42"),
  ink = mat("#17243f"),
  glint = mat("#ffffff");
const oval = new THREE.SphereGeometry(1, 16, 12);
function part(parent, name, m, x, y, z, a, b, c) {
  const o = new THREE.Mesh(oval, m);
  o.name = name;
  o.position.set(x, y, z);
  o.scale.set(a, b, c);
  parent.add(o);
  return o;
}
part(body, "breast", feathers, 0, 0.014, 0.018, 0.181, 0.18, 0.359);
part(body, "belly", belly, 0, -0.049, 0.069, 0.164, 0.139, 0.293);
part(body, "head", feathers, 0, 0.123, 0.256, 0.18, 0.18, 0.191);
part(body, "bill", beak, 0, 0.094, 0.443, 0.085, 0.052, 0.103);
for (const side of [-1, 1]) {
  part(body, "eye", ink, side * 0.131, 0.161, 0.363, 0.035, 0.043, 0.041);
  part(body, "catchlight", glint, side * 0.154, 0.174, 0.389, 0.011, 0.013, 0.014);
  const pivot = new THREE.Group();
  body.add(pivot);
  pivot.position.set(side * 0.103, 0.06, 0.03);
  wings.push(pivot);
  part(pivot, "wing", feathers, side * 0.202, 0, 0, 0.266, 0.06, 0.171);
  for (let i = 0; i < 4; i++)
    part(
      pivot,
      "primary",
      tips,
      side * (0.438 - i * 0.067),
      0.01,
      0.047 - i * 0.076,
      0.215,
      0.037,
      0.062,
    ).rotation.y = side * (0.42 + i * 0.075);
  part(body, "tail", tips, side * 0.058, 0.03, -0.377, 0.076, 0.041, 0.211).rotation.y = -side * 0.19;
}
return {
  update(t, night, d) {
    const phase = Number(d.beatPhase) || 0;
    const beat = t * (6.8 + 0.53 * Math.cos(phase)) + phase;
    const glide = 0.5 + 0.5 * Math.sin(0.92 * t + phase);
    const tilt = 0.27 + (0.12 + 0.64 * glide) * Math.sin(beat);
    feathers.color.set(d.color || p.color);
    body.position.y = 0.21 + 0.032 * Math.sin(beat + 0.5) + 0.105 * Math.sin(t * 1.7 + phase);
    wings[0].rotation.z = -tilt;
    wings[1].rotation.z = tilt;
    body.rotation.x = 0.068 * Math.cos(beat);
  },
};
