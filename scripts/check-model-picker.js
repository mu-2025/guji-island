// playwright-cli run-code --filename=scripts/check-model-picker.js on an isolated lite or hosted build.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate local test port.");
  const test = await page.context().newPage();
  const button = (name, owner = test) => owner.getByRole("button", { name, exact: true });
  const key = test.locator('[name="key"]');
  const model = test.locator('[name="model"]');
  const lookup = button("刷新模型列表");
  const dialog = test.getByRole("dialog");
  const options = test.getByRole("option");
  const profile = base + "?profile=ui-" + Date.now();
  let directories = 0;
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
      if (req.url() === base && req.resourceType() === "fetch") {
        directories++;
        if (
          req.headers().authorization ||
          req.headers().cookie ||
          req.headers()["x-api-key"] ||
          req.postData()
        )
          throw Error("Private data in directory request");
        return route.fulfill({
          contentType: "text/html",
          body: '<script id="ai-models" type="application/json">{"OpenAI":{"catalogue-model":"2025-10-01","alpha":"2025-01-01"}}</script>',
        });
      }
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
            { id: "zeta", created: 1800000000 },
            { id: "alpha" },
            { id: "tts-1" },
            { id: "text-embedding-3" },
          ],
        },
      });
    });
    await test.goto(profile);
    await button("AI 配置").click();
    const names = await test.locator(".ai-providers .ai-select").allTextContents();
    if (names.join(",") !== "OpenAI,Claude,Gemini,DeepSeek,Kimi,智谱")
      throw Error("Unexpected providers: " + names);
    await button("OpenAI").click();
    await button("展开模型列表").click();
    if ((await options.count()) < 3 || directories || calls) throw Error("Missing embedded directory");
    await model.press("Escape");
    await lookup.click();
    await test.getByRole("listbox").waitFor();
    if (calls || !directories || (await options.allTextContents()).join(",") !== "catalogue-model,alpha")
      throw Error("Missing key must only query the public directory");
    if (await dialog.getByRole("checkbox").count()) throw Error("Unexpected checkbox");
    await model.press("Escape");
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
          await button("返回").click();
          await button("Gemini").click();
          if (await key.inputValue()) throw Error("Key retained on provider change");
          await button("返回").click();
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
    if (
      (await options.allTextContents()).join(",") !== "zeta,catalogue-model,alpha" ||
      (await model.inputValue())
    )
      throw Error("Expected merged, sorted results without changing to a paid model");
    const before = await dialog.boundingBox();
    await model.press("Escape");
    if (JSON.stringify(before) !== JSON.stringify(await dialog.boundingBox()))
      throw Error("Dropdown resized the dialog");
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
    if (await test.locator(".ai-config.connected, .home-config.connected").count())
      throw Error("Model enabled before saving");
    await button("保存并启用").click();
    await dialog.getByRole("button", { name: "OpenAI", exact: true, pressed: true }).waitFor();
    await test.reload();
    await button("AI 配置").click();
    await dialog.getByRole("button", { name: "OpenAI", exact: true, pressed: true }).waitFor();
    if (await button("暂停 AI").count()) throw Error("Unexpected pause action");
    if ((await button("OpenAI").getAttribute("aria-pressed")) !== "true") throw Error("Lost selection");
    await button("配置 OpenAI").click();
    if (await key.inputValue()) throw Error("Saved key exposed");
    await lookup.click();
    await test.getByRole("listbox").waitFor();
    await key.fill("replacement");
    await fresh();
    wait = true;
    const pending = test.waitForRequest(catalogue);
    await lookup.click();
    await pending;
    await key.focus();
    release();
    await test.locator(".ai-fetch[aria-busy=false]").waitFor();
    if (
      !(await key.evaluate((el) => el === document.activeElement)) ||
      (await test.getByRole("listbox").count())
    )
      throw Error("Late results moved the focus");
    if (calls !== 8 || unexpected.length) throw Error(JSON.stringify({ calls, unexpected }));
    await button("返回").click();
    await button("自定义服务商").click();
    const address = test.locator("[name=endpoint]");
    await address.fill("https://relay.invalid/v1");
    await key.fill("relay-only");
    await address.fill("https://new.invalid/v1");
    if (await key.inputValue()) throw Error("Key retained on address change");
    await key.fill("relay-only");
    await model.fill("relay-model");
    await button("保存并启用").click();
    await button("new.invalid").waitFor();
    for (const name of ["OpenAI", "new.invalid"]) {
      await button(name).click();
      await test.locator('.ai-select[aria-pressed=true][aria-label="' + name + '"]').waitFor();
      if ((await dialog.locator(".ai-tick").count()) !== 1) throw Error("Expected one active provider");
    }
    await button("配置 new.invalid").click();
    if ((await key.inputValue()) || (await model.inputValue()) !== "relay-model")
      throw Error("Relay edit");
    await model.fill("relay-updated");
    await button("保存并启用").click();
    await button("清除全部配置").click();
    const clearConfirm = test.locator("dialog.confirm-delete");
    await clearConfirm.waitFor();
    if (!(await clearConfirm.innerText()).includes("保留全部世界存档"))
      throw Error("Missing clear-all confirmation scope");
    await button("保留", clearConfirm).click();
    await clearConfirm.waitFor({ state: "detached" });
    await button("配置 new.invalid").click();
    if ((await model.inputValue()) !== "relay-updated" || (await dialog.locator("select").count()))
      throw Error("Duplicate profiles on edit");
    await button("删除配置").click();
    const deleteConfirm = test.locator("dialog.confirm-delete");
    await deleteConfirm.waitFor();
    if (!(await deleteConfirm.innerText()).includes("保留全部世界存档"))
      throw Error("Missing single-profile confirmation scope");
    await button("保留", deleteConfirm).click();
    await deleteConfirm.waitFor({ state: "detached" });
    await button("删除配置").click();
    await deleteConfirm.waitFor();
    await button("确认删除", deleteConfirm).click();
    await deleteConfirm.waitFor({ state: "detached" });
    await button("OpenAI").waitFor();
    if ((await dialog.locator(".ai-tick").count()) || (await button("new.invalid").count()))
      throw Error("Removing active relay must leave AI off");
    await test.reload();
    await button("AI 配置").click();
    await dialog.locator('.ai-card[data-ready=true] .ai-select[aria-label="OpenAI"]').waitFor();
    if (await dialog.locator(".ai-tick").count()) throw Error("Unexpected activation on reload");
    await button("OpenAI").click();
    await dialog.getByRole("button", { name: "OpenAI", exact: true, pressed: true }).waitFor();
    await button("配置 OpenAI").click();
    await button("删除配置").click();
    await deleteConfirm.waitFor();
    await button("确认删除", deleteConfirm).click();
    await deleteConfirm.waitFor({ state: "detached" });
    await button("OpenAI").waitFor();
    if (await dialog.locator(".ai-tick, .ai-card[data-ready=true]").count())
      throw Error("Deleting the last key must leave no active or configured provider");
    if (calls !== 8 || unexpected.length) throw Error("Saving contacted provider");
    return { calls, directories, providers: names, cancellation: true, restored: true, switching: true };
  } finally {
    await test.close();
  }
}
