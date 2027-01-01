import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { execFileSync } from "node:child_process";

// Stamp the shipped page, never the server's current checkout. UI-only commits
// can change the application build while keeping the same creation engine.
function stampVersion() {
  const engineFiles = [
    "src/engine",
    "src/contracts",
    "src/bridge",
    "src/art",
    "src/repair",
    "src/collection",
    "scripts/library.mjs",
    "scripts/build.mjs",
    "service/director.txt",
    "service/limits.json",
    "pnpm-lock.yaml",
  ];
  const git = (...args) =>
    execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  function revision(...files) {
    try {
      const sha = files.length
        ? git("log", "-1", "--format=%H", "--", ...files)
        : git("rev-parse", "HEAD");
      if (!/^[a-f0-9]{40}$/.test(sha)) return "";
      const dirty = git(
        "status",
        "--porcelain",
        "--",
        ...(files.length
          ? files
          : [
              "src",
              "scripts",
              "service",
              "public",
              "index.html",
              "vite.config.mjs",
              "package.json",
              "pnpm-lock.yaml",
            ]),
      );
      return sha.slice(0, 7) + (dirty ? "+" : "");
    } catch {
      return ""; // Source archives can still be built without Git.
    }
  }
  const run = process.env.GITHUB_RUN_NUMBER;
  const cloudCommit = process.env.CF_PAGES_COMMIT_SHA;
  return [
    {
      tag: "meta",
      attrs: {
        name: "guji-engine",
        content: revision(...engineFiles),
        "data-build": revision(),
        "data-run": /^\d+$/.test(run) ? run : "",
        "data-cloud-commit": /^[a-f0-9]{40}$/.test(cloudCommit) ? cloudCommit : "",
      },
    },
  ];
}

export default defineConfig(({ mode }) => ({
  plugins: [
    { name: "island-version", apply: "build", transformIndexHtml: stampVersion },
    // Enforce the hosted connection policy even when a static host still sends older headers.
    mode === "lite" && process.env.VITE_AI_ACCESS === "key" && {
      name: "island-key-only",
      apply: "build",
      transformIndexHtml: () => [
        {
          tag: "meta",
          injectTo: "head-prepend",
          attrs: { "http-equiv": "Content-Security-Policy", content: "connect-src 'self' https:" },
        },
      ],
    },
    mode === "lite" && {
      name: "island-lite",
      transformIndexHtml(html) {
        // Static hosts may serve just the entry page and its compiled assets.
        const file = new URL("./src/bridge/ai-models.json", import.meta.url);
        const catalog = JSON.stringify(JSON.parse(readFileSync(file, "utf8"))).replaceAll("<", "\\u003c");
        return html
          .replace("</head>", () => `<script id="ai-models" type="application/json">${catalog}</script>\n  </head>`)
          // Only the official release job fills this slot, after verifying the ZIP.
          .replace("</body>", "<!-- guji:site-analytics -->\n  </body>")
          .replace("咕叽岛·造物计划 |", "咕叽岛·造物计划 · 轻量版 |")
          .replace(
            "在咕叽岛上创造物种、制定法则，看看明早会发生什么。",
            "说英语，造小岛。浏览器听写和朗读，AI 可选，存档保存在当前浏览器。",
          );
      },
    },
  ],
  worker: { format: "es" },
  build: {
    outDir: mode === "lite" ? "dist-lite" : "dist",
    target: "es2022",
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "three", test: /[\\/]node_modules[\\/]three[\\/]/ },
            { name: "ui", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
}));
