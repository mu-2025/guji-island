// Build a single file that can be opened offline without serving the repository.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
const dir = "examples/habitat";
const out = await build({
  entryPoints: [dir + "/app.jsx"],
  bundle: true,
  write: false,
  outdir: "builds/habitat",
  platform: "browser",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
  minify: true,
  legalComments: "inline",
  plugins: [
    {
      name: "raw",
      setup(b) {
        b.onLoad({ filter: /\.(svg|js)\?raw$/ }, async (args) => ({
          contents: await readFile(args.path.split("?")[0], "utf8"),
          loader: "text",
        }));
        b.onLoad({ filter: /\.(svg|js)$/ }, async (args) =>
          args.suffix === "?raw"
            ? { contents: await readFile(args.path, "utf8"), loader: "text" }
            : undefined,
        );
      },
    },
  ],
});
const html = await readFile(dir + "/index.html", "utf8");
const js = out.outputFiles.find((f) => f.path.endsWith(".js")).text;
const css = out.outputFiles.find((f) => f.path.endsWith(".css")).text;
await mkdir("builds/habitat", { recursive: true });
const page = html.replace(
  '<script type="module" src="./app.jsx"></script>',
  () => "<style>" + css + "</style><script>" + js.replaceAll("</script", "<\\/script") + "</script>",
);
await writeFile("builds/habitat/index.html", page);
for (const scene of ["night", "playtest"]) {
  await writeFile(
    `builds/habitat/${scene}.html`,
    page
      .replace("生物与法则实验场", "无风之夜")
      .replace('<div id="root">', `<body data-scene="${scene}"><div id="root">`),
  );
}
