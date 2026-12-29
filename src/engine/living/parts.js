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
    const { joint, phase = 0, tilt = 0 } = part;
    node.rotation.z = tilt;
    if (joint)
      motions.push((t, night, d) => {
        const moving = Math.min(1, Math.max(0, Number(d.moving) || 0));
        const step = d.walking && d.travel != null ? d.travel * 9 : t * 9;
        const swing = Math.sin(step) * moving * phase;
        const breath = Math.sin(t * (night ? 1.7 : 2.4));
        if (joint === "stride" || joint === "swing") {
          node.rotation.x = swing * (joint === "stride" ? 0.52 : 0.38);
          node.position.y =
            arm + (joint === "stride" ? Math.max(0, Math.cos(step) * phase) * moving * 0.036 : 0);
        }
        if (joint === "breathe")
          node.position.y = arm + 0.009 * breath + 0.016 * Math.abs(Math.sin(step)) * moving;
        if (joint === "look") {
          node.rotation.y = 0.09 * Math.sin(1.65 * t) * (1 - moving);
          node.rotation.x = d.drinking || d.action === "eat" ? 0.32 : 0.038 * breath;
        }
        if (joint === "wag") node.rotation.y = 0.29 * Math.sin((3 + moving * 3) * t);
        if (joint === "ear") node.rotation.z = tilt + phase * 0.07 * breath;
        if (joint === "blink")
          node.scale.y = d.sleeping
            ? 0.055
            : Math.max(0.06, Math.min(1, Math.abs((t % 3.8) - 3.48) * 12));
      });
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
          ? new THREE.SphereGeometry(0.5, 22, 16)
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
    }
  }
}
return {
  update(t, night, d) {
    for (const motion of motions) motion(t, night, d);
  },
};
