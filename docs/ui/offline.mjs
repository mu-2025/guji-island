// Optional single-file review export. Keep the bundle outside both game builds.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const { outputFiles } = await build({
  entryPoints: ["docs/ui/preview.tsx"],
  bundle: true,
  loader: { ".png": "dataurl" },
  jsx: "automatic",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  outfile: "checks/ui-preview.js",
  write: false,
});
const js = outputFiles.find((file) => file.path.endsWith(".js")).text;
const css = outputFiles.find((file) => file.path.endsWith(".css")).text;
const html = await readFile("docs/ui/index.html", "utf8");
const entry = '<script type="module" src="./preview.tsx"></script>';
if (!html.includes(entry)) throw Error("Missing preview entry");
const licenses = await Promise.all(
  ["LICENSE", "node_modules/react/LICENSE", "node_modules/lucide-react/LICENSE"].map((file) =>
    readFile(file, "utf8"),
  ),
);
const notice = licenses.join("\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const page = html
  .replace("</body>", () => `<template id="licenses">${notice}</template></body>`)
  .replace("</head>", () => `<style>${css}</style></head>`)
  .replace(entry, () => `<script>${js}</script>`);
await mkdir("checks", { recursive: true });
await writeFile("checks/ui-preview.html", page);
console.log("checks/ui-preview.html");
