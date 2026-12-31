// Run with playwright-cli run-code --filename=scripts/check-model-picker.js on a disposable lite build.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate local test port.");
  const test = await page.context().newPage();
  const button = (name) => test.getByRole("button", { name, exact: true });
  const address = test.locator('[name="endpoint"]');
  const key = test.locator('[name="key"]');
  const model = test.locator('[name="model"]');
  const picker = test.locator(".ai-key-choice");
  const lookup = button("获取模型列表");
  const fresh = async () => {
    if ((await picker.count()) || (await test.locator(".ai-model-status").count()))
      throw Error("Unexpected list or status from an earlier lookup");
    if (!(await lookup.isEnabled())) throw Error("New lookup blocked");
  };
  try {
    let calls = 0;
    let release;
    await test.route("https://**/*", async (route) => {
      calls++;
      if (route.request().url() === "https://a.invalid/v1/models") {
        await new Promise((resolve) => { release = resolve; });
      }
      await route.fulfill({ json: { data: [{ id: "zeta" }, { id: "alpha" }] } });
    });
    await test.goto(base + "?profile=ui-" + Date.now());
    await button("AI 配置").click();
    await button("自定义接口").click();
    for (const change of ["address", "key", "provider", "close"]) {
      await address.fill("https://a.invalid/v1");
      await key.fill("synthetic");
      const requested = test.waitForRequest("https://a.invalid/v1/models");
      const cancelled = test.waitForEvent("requestfailed", {
        predicate: (request) => request.url() === "https://a.invalid/v1/models",
        timeout: 3000,
      });
      await lookup.click();
      await requested;
      if (change === "address") {
        await address.fill("https://b.invalid/v1");
        if (await key.inputValue()) throw Error("Key retained on address change");
      } else if (change === "key") {
        await key.fill("replacement");
      } else {
        if (change === "close") {
          await button("关闭").click();
          await button("AI 配置").click();
        } else await button("更换服务商").click();
        await button("自定义接口").click();
      }
      await cancelled;
      release();
      await fresh();
    }
    await address.fill("https://b.invalid/v1");
    await lookup.click();
    await picker.selectOption("zeta");
    if ((await model.inputValue()) !== "zeta") throw Error("Missing selected ID");
    await address.fill("https://c.invalid/v1");
    await fresh();
    if (await model.inputValue()) throw Error("Stale ID");
    await model.fill("manual");
    await key.fill("replacement");
    if ((await model.inputValue()) !== "manual" || calls !== 5)
      throw Error("Manual ID lost or unexpected request");
  } finally {
    await test.close();
  }
}
