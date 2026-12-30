// Run with playwright-cli run-code --filename=scripts/check-game-ui.js on a local lite home page.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Open the lite home page on a separate test port.");
  const button = (name) => page.getByRole("button", { name, exact: true });
  // The layout and input checks do not need a voice model or audible playback.
  await page.addInitScript(() => {
    const profile = new URLSearchParams(location.search).get("profile");
    if (/^(ui|speech|lifecycle)-\d+$/.test(profile))
      localStorage.setItem("guji-audio-" + profile, JSON.stringify({ muted: true }));
  });
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor();
  await button("暂停").click();
  const monitor = page.locator(".performance-monitor");
  const toggle = page.getByRole("switch", { name: "性能监测" });
  async function checkVersion() {
    const card = page.locator(".engine-version");
    const status = card.getByRole("status");
    const loaded = await page.locator('meta[name="guji-engine"]').getAttribute("content");
    await status.filter({ hasText: "本站最新版" }).waitFor({ timeout: 4000 });
    const shown = await card.locator("code").innerText();
    if (!shown || (loaded && shown !== loaded)) throw Error("Wrong engine version");
    // Simulate the host changing while this tab is still running the old build.
    const next = shown === "123abcd" ? "234bcde" : "123abcd";
    await page.route(
      base,
      async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace(
          /(name="guji-engine" content=")[^"]*"/,
          (_, prefix) => prefix + next + '"',
        );
        await route.fulfill({ response, body });
      },
      { times: 1 },
    );
    await button("检查版本").click();
    await card.getByText(new RegExp("可用引擎 " + next)).waitFor({ timeout: 4000 });
    if ((await card.locator("code").innerText()) !== shown) throw Error("Replaced the loaded version");
    await page.route(base, (route) => route.fulfill({ status: 503, body: "offline" }), { times: 1 });
    await button("检查版本").click();
    await status.filter({ hasText: "暂时无法核对" }).waitFor({ timeout: 4000 });
    await button("检查版本").click();
    await status.filter({ hasText: "本站最新版" }).waitFor({ timeout: 4000 });
  }
  async function setMonitor(enabled) {
    await button("我的世界").click();
    await button("设置").click();
    if (enabled) await checkVersion();
    if ((await toggle.getAttribute("aria-checked")) !== String(!enabled))
      throw Error("Unexpected performance preference");
    await toggle.click();
    await button("收起侧栏").click();
    await monitor.waitFor({ state: enabled ? "visible" : "detached" });
  }
  if (await monitor.count()) throw Error("Performance monitoring must default to off");
  await setMonitor(true);
  await page.reload();
  await monitor.waitFor();
  await page.waitForFunction(() => Number(document.querySelector(".perf-fps b")?.textContent) > 0);
  const sizes = [
    [1440, 900],
    [1152, 768],
    [1024, 768],
    [940, 620],
    [768, 680],
    [660, 610],
    [650, 620],
    [844, 390],
    [568, 320],
    [390, 844],
    [320, 568],
  ];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const inspecting of [false, true]) {
      if (inspecting) await button("我的世界").click();
      await page.waitForFunction(
        ({ width, height }) => {
          const canvas = document.querySelector(".scene canvas");
          return canvas.clientWidth === width && canvas.clientHeight === height;
        },
        { width, height },
        { timeout: 2000 },
      );
      await page.evaluate(async () => {
        const shelf = document.querySelector(".shelf");
        if (shelf) await Promise.all(shelf.getAnimations().map((a) => a.finished));
        const boxes = [
          ...document.querySelectorAll(
            ".brand,.clock,.actions,.rail,.views,.immerse,.compose,.shelf,.performance-monitor",
          ),
        ].filter((el) => el.getClientRects().length);
        const hud = document.querySelector(".performance-monitor");
        const pos = hud.getBoundingClientRect();
        if (
          hud.scrollWidth > hud.clientWidth ||
          document.elementFromPoint(pos.left + 6, pos.top + 6)?.tagName !== "CANVAS"
        )
          throw Error("Monitor clipped or blocking input");
        for (const [i, el] of boxes.entries()) {
          const r = el.getBoundingClientRect();
          if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)
            throw Error(el.className + " outside " + innerWidth + "x" + innerHeight);
          for (const other of boxes.slice(i + 1)) {
            const b = other.getBoundingClientRect();
            if (r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom)
              throw Error(
                el.className + " overlaps " + other.className + " at " + innerWidth + "x" + innerHeight,
              );
          }
        }
      });
      const enter = button("沉浸模式");
      if (!inspecting || (await enter.isVisible())) {
        const before = await enter.boundingBox();
        if (before.x > 40 || height - before.y - before.height > 40)
          throw Error("Immersion control must stay at the lower left");
        await enter.click();
        if (await monitor.count()) throw Error("Monitor persisted in immersion");
        const exit = button("退出沉浸模式");
        if (JSON.stringify(await exit.boundingBox()) !== JSON.stringify(before))
          throw Error("Immersion control moved at " + width + "x" + height);
        await exit.click();
        await monitor.waitFor();
      }
      if (inspecting) await button("收起侧栏").click();
    }
  }
  await button("英语助手").hover();
  await page.getByRole("tooltip").filter({ hasText: "英语助手" }).waitFor({ timeout: 2000 });
  await page.keyboard.press("Escape");
  await page.getByRole("tooltip").waitFor({ state: "hidden" });
  await setMonitor(false);
  await page.reload();
  await button("我的世界").waitFor();
  if (await monitor.count()) throw Error("Disabled monitor persisted after reload");
  return { sizes: sizes.length };
}
