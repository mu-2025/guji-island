// Run with playwright-cli run-code --filename=scripts/check-english-ui.js on an isolated lite home page.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate lite test port.");
  const provider = "https://example.invalid/v1/chat/completions";
  const calls = [],
    unexpected = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (req.url().startsWith(base) && req.method() === "GET") return route.continue();
    if (req.url() !== provider) {
      unexpected.push(req.url());
      return route.abort();
    }
    const body = req.postDataJSON();
    const input = JSON.parse(body.messages.at(-1).content);
    calls.push({ model: body.model, input });
    const answer = input.text
      ? { natural: "Make it blue." }
      : input.selected
        ? { ideas: [{ en: "Can it jump?", cn: "它会跳吗？" }] }
        : { natural: "Could you make it windy?", chunks: [{ text: "Could you", meaning: "你能否" }] };
    return route.fulfill({
      json: { choices: [{ finish_reason: "stop", message: { content: JSON.stringify(answer) } }] },
    });
  });
  await page.addInitScript(() => {
    const id = new URLSearchParams(location.search).get("profile");
    if (/^ui-\d+$/.test(id)) localStorage.setItem("guji-audio-" + id, JSON.stringify({ muted: true }));
  });
  const b = (name) => page.getByRole("button", { name, exact: true });
  const assistant = page.locator(".compose .open-helper");
  const cmd = page.locator(".compose textarea");
  const enter = async (text) => {
    await cmd.fill(text);
    await b("发送").click();
  };
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  await b("暂停").click();
  await page.mouse.click(600, 395);
  const name = await page.locator(".target-name b").innerText({ timeout: 3500 });
  await assistant.click();
  await b("配置助手模型").waitFor();
  if (await b("换一组").count()) throw Error("Missing model");
  await page.getByText("Make it bigger.", { exact: true }).click();
  if ((await cmd.inputValue()) !== "Make it bigger.") throw Error("Offline examples");
  await enter("让它变成蓝色");
  await b("中译英").waitFor();
  if (await b("译成英语").isEnabled()) throw Error("No AI should be available");
  await page.getByRole("textbox", { name: "中文想法" }).press("Enter");
  await b("配置助手模型").click();
  await page.getByRole("button", { name: /自定义接口/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("[name=endpoint]").fill("https://example.invalid/v1");
  await dialog.locator("[name=model]").fill("test-model");
  await dialog.locator("[name=remember]").uncheck();
  await dialog.locator("input[type=checkbox][required]").check();
  await b("启用 AI").click();
  if (calls.length) throw Error("Automatic model call");
  await b("译成英语").click();
  await b("填入输入框").click();
  if ((await cmd.inputValue()) !== "Make it blue." || (await b("撤销").isEnabled()))
    throw Error("Translation should only fill a draft");
  await assistant.click();
  await b("灵感").click();
  await b("换一组").click();
  await page.getByText("Can it jump?", { exact: true }).waitFor();
  await page
    .locator(".word-card")
    .filter({ hasText: "Can it jump?" })
    .getByRole("button", { name: "跟着说" })
    .click();
  await page.locator(".rehearsal").filter({ hasText: "Can it jump?" }).waitFor();
  await b("收起提词").click();
  await enter("Make it windy.");
  await b("对照").click();
  await b("整理自然说法").click();
  await b("收藏 Could you").click();
  await b("取消收藏 Could you").waitFor();
  if (
    calls.length !== 3 ||
    calls.some((c) => c.model !== "test-model") ||
    calls[0].input.text !== "让它变成蓝色" ||
    calls[1].input.selected[0][0] !== name ||
    calls[2].input.request !== "Make it windy."
  )
    throw Error(JSON.stringify(calls));
  await page.reload();
  await assistant.click();
  await b("收藏").click();
  await b("取消收藏 Could you").waitFor();
  for (const [width, height] of [
    [844, 390],
    [390, 844],
    [320, 568],
    [568, 320],
  ]) {
    await page.setViewportSize({ width, height });
    for (const tab of ["灵感", "中译英", "收藏"]) {
      await b(tab).click();
      const shelf = page.locator(".shelf-body");
      await shelf.locator("button").last().scrollIntoViewIfNeeded();
      if (await shelf.evaluate((el) => el.scrollWidth > el.clientWidth + 1))
        throw Error("Overflow " + width + " " + tab);
    }
  }
  await b("取消收藏 Could you").click();
  await page.getByText("我的词组").waitFor();
  await b("查看原话和自然说法").click();
  await page.locator(".turn-preview").first().click();
  await b("收藏 Could you").waitFor();
  if (errors.length || unexpected.length || calls.length !== 3)
    throw Error(JSON.stringify({ errors, unexpected, calls }));
  return { calls: calls.length, dimensions: 4, saved: true };
}
