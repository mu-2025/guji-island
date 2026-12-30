import { defineConfig } from "vite";
export default defineConfig(({ mode }) => ({
  plugins:
    mode === "lite"
      ? [
          {
            name: "island-lite",
            transformIndexHtml(html) {
              return html
                .replace("咕叽岛·造物计划 |", "咕叽岛·造物计划 · 轻量版 |")
                .replace(
                  "在咕叽岛上创造物种、制定法则，看看明早会发生什么。",
                  "说英语，造小岛。浏览器听写和朗读，AI 可选，存档保存在当前浏览器。",
                );
            },
          },
        ]
      : [],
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
