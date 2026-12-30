// This bundle is source text for the guest VM, never evaluated in the page.
import * as core from "three";
import { RoundedBoxGeometry } from "../node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { ParametricGeometry } from "../node_modules/three/examples/jsm/geometries/ParametricGeometry.js";
import { mergeVertices } from "../node_modules/three/examples/jsm/utils/BufferGeometryUtils.js";
globalThis.THREE = {
  ...core,
  RoundedBoxGeometry,
  ParametricGeometry,
  mergeVertices,
};
