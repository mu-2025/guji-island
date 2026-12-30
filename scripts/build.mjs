import { build } from "esbuild";
import { resolve } from "node:path";
await build({
  entryPoints: ["scripts/library.mjs"],
  bundle: true,
  banner: {
    js: "globalThis.AbortController=class{signal={};abort(){}};globalThis.console={warn(){},error(){},log(){}};",
  },
  format: "iife",
  platform: "browser",
  target: "es2020",
  outfile: "scripts/library.txt",
  minify: true,
  alias: { three: resolve("node_modules/three/build/three.core.js") },
});
