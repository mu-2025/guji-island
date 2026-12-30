import type { Entity, Species } from "../engine/types";
export function program(s: Species, e: Entity) {
  const d = { ...s.defaults, ...e.data };
  // The guest samples update(0) before the stage has supplied its first motion frame.
  return (
    "const p=" +
    JSON.stringify(d) +
    ";const f=(function(){\n" +
    s.source +
    '\n})();if(typeof f!=="function" && !("update" in Object(f))) return {};' +
    'return {update(t,D){const a=D||{};const d=a.d||{moving:0,travel:0,walking:false,motion:"idle",...p}; if(typeof f==="function") f(t,!!a.night,d);else f?.update?.(t,!!a.night,d)}}'
  );
}
