// Run with a reviewed copy of https://models.dev/api.json. Keep only IDs and dates.
// The live client never requests third-party metadata or sends credentials to this directory.
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";

const source = JSON.parse(await readFile(process.argv[2], "utf8"));
const catalog = {};
for (const [name, provider, family] of [
  ["OpenAI", "openai", /^gpt-[\d.]+(?:-(?:mini|nano|astra|sol|luna|terra))?$/],
  ["Claude", "anthropic", /^claude-/],
  ["Gemini", "google", /^gemini-/],
  ["DeepSeek", "deepseek", /^deepseek-/],
  ["Kimi", "moonshotai-cn", /^kimi-k/],
  ["智谱", "zhipuai", /^glm-/],
]) {
  const entries = Object.values(source[provider].models)
    .filter(
      (m) =>
        m.status !== "deprecated" &&
        m.status !== "retired" &&
        m.modalities?.output?.includes("text") &&
        family.test(m.id) &&
        !/-(?:tts|live|audio|image|embedding|transcribe|customtools|legal)(?:-|$)/.test(m.id),
    )
    .map(({ id, release_date }) => {
      assert(/^[a-z0-9.-]{1,100}$/.test(id) && /^\d{4}-\d\d-\d\d$/.test(release_date));
      return [id, release_date];
    })
    .sort(([a, x], [b, y]) => y.localeCompare(x) || a.localeCompare(b));
  assert(entries.length, name);
  catalog[name] = Object.fromEntries(entries);
}
await writeFile(
  new URL("../src/bridge/ai-models.json", import.meta.url),
  JSON.stringify(catalog, null, 2) + "\n",
);
