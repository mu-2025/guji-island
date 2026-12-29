// Publish only the static edition. Reject unexpected files (including hidden ones)
// and make sure dead-code elimination actually removed the local API calls.
import { copyFile, readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const root = new URL("../dist-lite/", import.meta.url);
const files = await readdir(root, { recursive: true });
for (const path of files) {
  const name = path.replaceAll("\\", "/");
  assert(
    /^(?:_headers|index\.html|guji\.png|icon\.png|assets(?:\/[\w.-]+-[\w-]{8}\.(?:js|css|webp|wasm)|\/island(?:-small)?-[\w-]{8}\.mp4)?)$/.test(
      name,
    ),
    "Unexpected public asset: " + name,
  );
  if (!/\.(js|html)$/.test(name)) continue;
  const code = await readFile(new URL(name, root), "utf8");
  assert(
    !/["'`]\/(?:status|imagine|english|voice|speak)["'`]|X-Genesis|getUserMedia|GENESIS_API_KEY/.test(
      code,
    ),
    "Local service reference in " + name,
  );
}
assert(files.includes("index.html") && files.some((p) => p.endsWith(".wasm")));
await copyFile(new URL("../deploy/_headers", import.meta.url), new URL("_headers", root));
console.log("Lite build verified. Local server endpoints and raw audio capture excluded.");
