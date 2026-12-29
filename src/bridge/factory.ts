import type { Entity, Species } from "../engine/types";
export function program(s: Species, e: Entity) {
  const d = { ...s.defaults, ...e.data };
  return (
    "const p=" +
    JSON.stringify(d) +
    ";const f=(function(){\n" +
    s.source +
    '\n})();if(typeof f!=="function" && !("update" in Object(f))) return {};' +
    'return {update(t,D){const a=D||{};const d=a.d||p; if(typeof f==="function") f(t,!!a.night,d);else f?.update?.(t,!!a.night,d)}}'
  );
}
