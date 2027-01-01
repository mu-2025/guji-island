// Run on a disposable local build with playwright-cli run-code.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(base)) throw Error("Use a local test port");
  const address = base + "?profile=ui-" + Date.now() + "#play";
  const resources = "**/assets/index-*.js";
  const missing = (r) => r.fulfill({ status: 404, body: "" });
  const retry = page.getByRole("link", { name: "重新打开小岛" });
  const scene = page.locator("canvas[data-painted=yes]");
  await page.route(resources, missing);
  try {
    await page.goto(address, { waitUntil: "domcontentloaded" });
    await retry.waitFor({ timeout: 7000 });
    if (await scene.count()) throw Error("Fault was not injected");
    if (await retry.evaluate((el) => el.getBoundingClientRect().right > innerWidth))
      throw Error("Retry outside the screen");
  } finally {
    await page.unroute(resources, missing);
  }
  await retry.click();
  const enter = page.getByRole("button", { name: "进入小岛", exact: true });
  await enter.or(scene).first().waitFor({ timeout: 20000 });
  if (await enter.isVisible()) await enter.click();
  await scene.waitFor({ timeout: 20000 });
  if (new URL(page.url()).search !== new URL(address).search || (await retry.count()))
    throw Error("Retry lost the profile or left the fallback visible");
};
