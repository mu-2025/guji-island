// Run on a disposable local lite build with playwright-cli run-code --filename=scripts/check-replay.js
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate local test port.");
  const errors = [];
  const capture = (error) => errors.push(error.message);
  const missing = (route) => route.fulfill({ status: 404, body: "" });
  const assets = "**/assets/Film-*";
  const offline = "**/assets/*.{js,css}";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const movie = page.getByRole("dialog", { name: "创作回放" });
  const launch = page.getByRole("button", { name: /^回放创作 / });
  page.on("pageerror", capture);
  try {
    await page.goto(base + "?profile=ui-" + Date.now() + "#play");
    await page.locator("canvas[data-painted=yes]").waitFor();
    await button("暂停").click();
    const input = page.getByRole("textbox", { name: "英语指令" });
    await input.fill("Make it rain.");
    await input.press("Enter");
    await button("展开对话").click();
    await launch.waitFor();

    // The player left the island open across a deployment. The old files are gone.
    await page.route(assets, missing);
    await launch.click();
    await button("跳到高光").click({ timeout: 15000 });
    await button("返回对话").click();
    await movie.waitFor({ state: "hidden" });
    await page.unroute(assets, missing);

    // If even the replay worker is unavailable, retry without leaving the island.
    await page.route(offline, missing);
    await launch.click();
    const retry = movie.getByRole("button", { name: "重新载入" });
    await retry.waitFor();
    await page.unroute(offline, missing);
    await retry.click();
    await button("跳到高光").click();
    await button("返回对话").click();
    await movie.waitFor({ state: "hidden" });

    // The browser rejects the first audio device request. Retry in the same dialog.
    await page.evaluate(() => {
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        constructor() {
          window.AudioContext = Original;
          throw new Error("Test audio device unavailable");
        }
      };
    });
    await launch.click();
    await retry.click();
    await button("跳到高光").click();
    await button("返回对话").click();
    await movie.waitFor({ state: "hidden" });
    await launch.waitFor();
    if (!(await button("播放").isVisible())) throw Error("Main island resumed during replay");
    if (errors.length) throw Error(errors.join("\n"));
  } finally {
    page.off("pageerror", capture);
    await page.unroute(offline, missing);
    await page.unroute(assets, missing);
  }
};
