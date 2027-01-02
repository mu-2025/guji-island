// Publish only the static edition. Reject unexpected files (including hidden ones)
// and make sure dead-code elimination actually removed the local API calls.
import { copyFile, readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const root = new URL("../dist-lite/", import.meta.url);
let captureSites = 0;
let analysisEndpoint = false;
const files = await readdir(root, { recursive: true });
for (const path of files) {
  const name = path.replaceAll("\\", "/");
  assert(
    /^(?:THIRD-PARTY-NOTICES\.txt|_headers|index\.html|guji\.png|icon\.png|assets(?:\/[\w.-]+-[\w-]{8}\.(?:js|css|webp|wasm)|\/island-[\w-]{8}\.mp4|\/(?:cove|dusk|grove|wind|rain|snow|bolt|thunder|waves|prompts)-[\w-]{8}\.mp3)?)$/.test(
      name,
    ),
    "Unexpected public asset: " + name,
  );
  if (!/\.(js|mjs|html)$/.test(name)) continue;
  const code = await readFile(new URL(name, root), "utf8");
  if (code.includes("/api/world-insights/v1")) {
    analysisEndpoint = true;
    assert(code.includes("X-Island-Insights"), "Missing one-shot consent header");
  }
  assert(!/data-cf-beacon|static\.cloudflareinsights\.com/.test(code), "Unexpected analytics in " + name);
  if (process.env.VITE_AI_ACCESS === "key") {
    assert.doesNotMatch(
      code,
      /订阅授权|一次性配对码|127\.0\.0\.1:4399|启用本站 AI|\/api\/world\/v1/,
      "Key-only build included an unavailable AI connection in " + name,
    );
  }
  if (name === "index.html") {
    const snapshot = code.match(/<script id="ai-models" type="application\/json">([^<]+)<\/script>/);
    assert(snapshot, "Missing public model directory");
    assert.deepEqual(JSON.parse(snapshot[1]), JSON.parse(await readFile("src/bridge/ai-models.json", "utf8")));
    const html = code.replaceAll("&#39;", "'");
    const policy = `<meta http-equiv="Content-Security-Policy" content="connect-src 'self' https:">`;
    if (process.env.VITE_AI_ACCESS === "key") {
      assert(
        html.includes(policy) && html.indexOf(policy) < html.indexOf("<script"),
        "Expected the hosted connection policy before any scripts",
      );
    } else {
      assert(!html.includes(policy), "Local editions must retain loopback pairing");
    }
    assert.equal(code.split("<!-- guji:site-analytics -->").length, 2);
    assert.match(code, /<!-- guji:site-analytics -->\s*<\/body>/);
  }
  if (code.includes("getUserMedia")) {
    assert(code.includes("/api/asr") && code.includes("X-Island-Dictation"), "Unexpected mic access");
    captureSites++;
  }
  assert(
    !/["'`]\/(?:status|imagine|english|voice|speak)["'`]|X-Genesis|GENESIS_API_KEY/.test(
      code,
    ),
    "Local service reference in " + name,
  );
}
assert.equal(captureSites, 1, "Expected the consent-gated dictation bundle");
assert.equal(analysisEndpoint, process.env.VITE_RESOURCE_ANALYSIS === "v1", "Unexpected analysis mode");
assert(files.includes("index.html") && files.some((p) => p.endsWith(".wasm")));
await copyFile(
  new URL("../THIRD-PARTY-NOTICES.txt", import.meta.url),
  new URL("THIRD-PARTY-NOTICES.txt", root),
);
await copyFile(new URL("../deploy/_headers", import.meta.url), new URL("_headers", root));
console.log("Lite build verified. Local endpoints excluded, microphone limited to dictation bundle.");
