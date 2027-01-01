// playwright-cli run-code --filename=scripts/check-model-picker.js on an isolated lite or hosted build.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate local test port.");
  const test = await page.context().newPage();
  const button = (name) => test.getByRole("button", { name, exact: true });
  const key = test.locator('[name="key"]');
  const model = test.locator('[name="model"]');
  const lookup = button("获取模型列表");
  const dialog = test.getByRole("dialog");
  const options = test.getByRole("option");
  const profile = base + "?profile=ui-" + Date.now();
  const catalogue = "https://api.openai.com/v1/models";
  const fresh = async () => {
    if (
      (await test.getByRole("listbox").count()) ||
      (await test.locator(".ai-model-status").innerText())
    )
      throw Error("Unexpected list or status from an earlier lookup");
    if (!(await lookup.isEnabled())) throw Error("New lookup blocked");
  };
  try {
    let calls = 0;
    let release;
    let wait = true;
    let status = 200;
    const unexpected = [];
    await test.route("**/*", async (route) => {
      const req = route.request();
      if (req.url().startsWith(base) && req.method() === "GET") return route.continue();
      if (req.url() !== catalogue || req.method() !== "GET" || req.postData()) {
        unexpected.push(req.url());
        return route.abort();
      }
      calls++;
      if (wait)
        await new Promise((resolve) => {
          release = resolve;
        });
      await route.fulfill({
        status,
        json: {
          data: [
            { id: "alpha", created: 10 },
            { id: "zeta", created: 20 },
            { id: "alpha" },
            { id: "tts-1" },
            { id: "text-embedding-3" },
          ],
        },
      });
    });
    await test.goto(profile);
    await button("AI 配置").click();
    const names = await test.locator(".ai-providers button").allTextContents();
    if (names.join(",") !== "OpenAI,Claude,Gemini,DeepSeek,Kimi,智谱")
      throw Error("Unexpected providers: " + names);
    await button("OpenAI").click();
    await lookup.click();
    if (calls || !(await key.evaluate((e) => e === document.activeElement)))
      throw Error("Missing key must not query a provider");
    for (const change of ["key", "provider", "close"]) {
      await key.fill("synthetic");
      const requested = test.waitForRequest(catalogue);
      const cancelled = test.waitForEvent("requestfailed", {
        predicate: (request) => request.url() === catalogue,
        timeout: 3000,
      });
      await lookup.click();
      await requested;
      if (change === "key") {
        await key.fill("replacement");
      } else {
        if (change === "close") {
          await button("关闭").click();
          await button("AI 配置").click();
        } else {
          await button("更换服务商").click();
          await button("Gemini").click();
          if (await key.inputValue()) throw Error("Key retained on provider change");
          await button("更换服务商").click();
        }
        await button("OpenAI").click();
      }
      await cancelled;
      release();
      await fresh();
    }
    wait = false;
    await key.fill("synthetic");
    await lookup.click();
    await test.getByRole("listbox").waitFor();
    if ((await options.allTextContents()).join(",") !== "zeta,alpha" || (await model.inputValue()))
      throw Error("Expected a fresh, sorted catalogue with no silent model change");
    const remember = test.locator("[name=remember]");
    await remember.click();
    if ((await remember.isChecked()) || (await test.getByRole("listbox").count()))
      throw Error("Closing the list swallowed the checkbox click");
    await remember.check();
    await model.fill("ZET");
    if ((await options.count()) !== 1) throw Error("Missing filter");
    await model.press("ArrowDown");
    await model.press("Enter");
    if ((await model.inputValue()) !== "zeta") throw Error("Missing selected ID");
    await key.fill("replacement");
    await fresh();
    if (await model.inputValue()) throw Error("Stale ID");
    await model.fill("manual");
    await key.fill("another");
    if ((await model.inputValue()) !== "manual" || calls !== 4)
      throw Error("Manual ID lost or unexpected request");
    status = 401;
    await lookup.click();
    await test.getByText(/授权失败/).waitFor();
    if ((await model.inputValue()) !== "manual") throw Error("Lost manual ID after failed lookup");
    await button("展开模型列表").click();
    if ((await options.count()) < 2) throw Error("No offline suggestions");
    await model.press("Escape");
    if (!(await dialog.isVisible()) || (await options.count()))
      throw Error("Unexpected Escape handling");
    status = 200;
    await lookup.click();
    await test.getByRole("option", { name: "alpha" }).click();
    if ((await model.inputValue()) !== "alpha") throw Error("Mouse selection failed");
    await button("启用 AI").click();
    if (!(await dialog.isVisible())) throw Error("Enabled without consent");
    await test.locator("input[type=checkbox][required]").check();
    await button("启用 AI").click();
    await dialog.waitFor({ state: "detached" });
    await test.reload();
    await button("AI 配置").click();
    await button("暂停 AI").waitFor();
    await button("OpenAI").click();
    await test.locator("[name=reuse]").selectOption({ index: 1 });
    if (await key.count()) throw Error("Unexpected secret field while reusing a key");
    await lookup.click();
    await test.getByRole("listbox").waitFor();
    await test.locator("[name=reuse]").selectOption({ index: 0 });
    await fresh();
    if (await key.inputValue()) throw Error("Reused key was exposed");
    wait = true;
    await key.fill("synthetic");
    const pending = test.waitForRequest(catalogue);
    await lookup.click();
    await pending;
    await remember.focus();
    release();
    await button("刷新列表").waitFor();
    if (
      !(await remember.evaluate((el) => el === document.activeElement)) ||
      (await test.getByRole("listbox").count())
    )
      throw Error("Late results moved the focus");
    if (calls !== 8 || unexpected.length) throw Error(JSON.stringify({ calls, unexpected }));
    return { calls, providers: names, cancellation: true, restored: true };
  } finally {
    await test.close();
  }
}
