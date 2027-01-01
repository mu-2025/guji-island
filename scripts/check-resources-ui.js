// Run on an isolated production build, including the full edition with AI off.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(base)) throw Error("Use a local test port");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const input = page.locator(".compose textarea");
  const say = async (text) => {
    await input.fill(text);
    await input.press("Enter");
  };
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor({ timeout: 15000 });
  await b("暂停").click();
  const missing = (r) => r.fulfill({ status: 404, body: "" });
  if (await b("AI 配置").isVisible()) {
    await b("AI 配置").click();
    const dialog = page.getByRole("dialog");
    const site = await dialog.locator(".ai-site > summary").count();
    if (site) {
      await dialog.locator(".ai-site > summary").click();
      await dialog.locator("form").filter({ hasText: "启用本站 AI" })
        .locator("input[type=checkbox][required]").check();
      await b("启用本站 AI").click();
    } else {
      await b("OpenAI").click();
      await dialog.locator("[name=key]").fill("synthetic");
      await dialog.locator("[name=model]").fill("test-only");
      if (await dialog.getByRole("checkbox").count()) throw Error("Unexpected key settings checkbox");
      await b("保存并启用").click();
      await dialog.getByRole("button", { name: "OpenAI", exact: true, pressed: true }).waitFor();
      await dialog.getByRole("button", { name: "关闭", exact: true }).click();
    }
    let calls = 0;
    const endpoint = site ? "**/api/world/v1" : "https://api.openai.com/**";
    const deny = (route) => { calls++; return route.abort(); };
    const module = "**/assets/director-*.js";
    await page.route(endpoint, deny);
    await page.route(module, missing);
    try {
      const question = "Why do clouds look white?";
      await say(question);
      await page.getByText(/创作资源未加载/).first().waitFor({ timeout: 4000 });
      if (calls || await input.inputValue() !== question) throw Error("Unexpected send or lost draft");
      await input.fill("");
    } finally {
      await page.unroute(module, missing);
    }
  }
  const imports = "**/assets/sources-*.js";
  await page.route(imports, missing);
  try {
    await b("万物").click();
    await page.getByText(/从造物库添加/).first().click();
    await b("添加星空鲸宝宝").click();
    await page.getByText(/造物库资源未加载/).first().waitFor({ timeout: 4000 });
    if ((await page.locator("body").innerText()).includes("/assets/"))
      throw Error("Exposed a failed import URL");
  } finally {
    await page.unroute(imports, missing);
  }
  await say("Make it rain.");
  await b("展开对话").click();
  const replay = page.getByRole("button", { name: /^回放创作 / }).first();
  const wasm = "**/assets/*.wasm";
  const retry = b("重新载入");
  await page.route(wasm, missing);
  try {
    await replay.click();
    await retry.waitFor({ timeout: 6500 });
    await page.getByText(/回放资源未加载/).first().waitFor();
  } finally {
    await page.unroute(wasm, missing);
  }
  await retry.click();
  await b("跳到高光").click({ timeout: 15000 });
  await b("返回对话").click();
  await b("收起对话").click();
  await say("Make it night.");
  await page.getByText(/I changed the time/).first().waitFor();
};
