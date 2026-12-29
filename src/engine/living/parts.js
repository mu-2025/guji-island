// Text embedded in the QuickJS factory, never imported as an executable module.
const sockets = new Map(),
  motions = [];
for (const part of parts) {
  const { id, parent, form, at, s, color, repeat, axis, rate, arm } = part;
  for (let i = 0; i < repeat; i++) {
    const socket = new THREE.Group();
    (parent ? sockets.get(parent) : root).add(socket);
    const initial = (i * 2 * Math.PI) / repeat;
    socket.rotation[axis] = initial;
    socket.position.set(...at);
    const node = new THREE.Group();
    socket.add(node);
    node.position[axis === "y" ? "x" : "y"] = arm;
    sockets.set(id, node);
    if (rate) {
      let last = 0;
      motions.push((t, night, d) => {
        const speed = id === "rotor" ? (d.rotorSpeed ?? rate) : rate;
        socket.rotation[axis] += (t - last) * speed;
        last = t;
      });
    }
    if (form === "custom") {
      const local = Function("THREE", "root", "p", '"use strict";\n' + part.script)(THREE, node, p);
      if (local?.update) motions.push((...args) => local.update(...args));
    } else if (form !== "group") {
      const g =
        form === "ball"
          ? new THREE.SphereGeometry(0.5, 16, 12)
          : form === "box"
            ? new THREE.RoundedBoxGeometry(1, 1, 1, 1, 0.11)
            : new THREE.CylinderGeometry(
                form === "cone" ? 0 : form === "tower" ? 0.31 : 0.5,
                0.5,
                1,
                18,
              );
      const m = new THREE.MeshStandardMaterial({ color: color || p.color, roughness: 0.72 });
      const mesh = new THREE.Mesh(g, m);
      mesh.scale.set(...s);
      node.add(mesh);
      if (!color) motions.push((t, night, d) => m.color.set(d.color || p.color));
      if (id === "light")
        motions.push((t, night, d) => {
          m.emissive.set(d.lit ? 0xffc154 : 0);
        });
      if (id === "footL" || id === "footR")
        motions.push((t, night, d) => {
          mesh.position.z = (id === "footL" ? 1 : -1) * Math.sin(10 * t) * 0.09 * (d.moving || 0);
        });
    }
  }
}
return {
  update(t, night, d) {
    for (const motion of motions) motion(t, night, d);
  },
};
