// Use an isolated local production build with a disposable browser profile.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(base)) throw Error("Use a local test port");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const check = (ok, label) => { if (!ok) throw Error(label); };
  await page.setViewportSize({ width: 382, height: 580 });
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor();
  if (await b("暂停").isVisible()) await b("暂停").click();
  const close = b("收起侧栏");
  await b("我的世界").click();
  await b("删除当前世界").click();
  const dialog = page.getByRole("dialog");
  const text = await dialog.innerText();
  for (const word of ["无法恢复", "一起删除", "仍会保留", "删除后", "快照", "录音", "备份", "记住的事"])
    check(text.includes(word), "Missing deletion scope " + word);
  await page.setViewportSize({ width: 594, height: 368 });
  await page.waitForTimeout(350);
  check(await dialog.locator(".repair-content").evaluate((e) => e.scrollHeight <= e.clientHeight + 1),
    "Default island consequences should fit on short landscape");
  await page.keyboard.press("Escape");
  await b("删除当前世界").waitFor();
  await close.click();
  if (await b("AI 配置").isVisible()) {
    await b("AI 配置").click();
    await page.setViewportSize({ width: 594, height: 368 });
    await b("自定义服务商").click();
    await dialog.locator("[name=endpoint]").fill("https://preview.invalid/v1");
    await dialog.locator("[name=key]").fill("synthetic");
    const model = dialog.locator("[name=model]");
    await model.fill("test-only");
    await model.press("Enter");
    await page.waitForTimeout(350);
    const save = b("保存并启用");
    check(await save.isVisible() && await save.evaluate((el) => {
      const hint = document.querySelector("#provider-scope").getBoundingClientRect();
      const pane = el.closest("dialog").getBoundingClientRect();
      return document.activeElement === el && hint.top >= el.closest("dialog").querySelector(".sheet-heading").getBoundingClientRect().bottom && el.getBoundingClientRect().bottom <= pane.bottom;
    }), "Implicit submit bypassed disclosure");
    await b("关闭").click();
    await b("AI 配置").click();
    check(!await b("preview.invalid").count(), "Cancelled provider was persisted");
    await b("OpenAI").click();
    await dialog.locator("[name=key]").fill("synthetic");
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    check(await save.isVisible() && await save.evaluate((el) => el === document.activeElement),
      "Held Enter activated a preset");
    const notice = await dialog.innerText();
    check(["计费", "指令", "场景", "对话", "代码", "修复"].every((word) => notice.includes(word)), "Provider costs");
    await b("关闭").click();
  }
  await page.locator(".compose textarea").fill("Add a sky whale.");
  await b("发送").click();
  await page.getByText("Meet our new sky whale!", { exact: true }).first().waitFor();
  await b("展开对话").click();
  await page.getByRole("button", { name: /^回放创作 / }).first().click();
  await b("跳到高光").click();
  for (const [width, height] of [[594, 368], [375, 834], [1194, 834]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(350);
    const foot = page.locator(".movie-foot");
    check((await foot.innerText()).includes("不含录音"), "Missing audio notice");
    check(await foot.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 &&
      el.getBoundingClientRect().bottom <= innerHeight), "Clipped recording controls");
  }
  await b("返回对话").click();
  await b("收起对话").click();
  if (await b("AI 配置").isVisible()) {
    await b("AI 配置").click();
    await b("OpenAI").click();
    await dialog.locator("[name=key]").fill("synthetic");
    await dialog.locator("[name=model]").fill("test-only");
    await b("保存并启用").click();
    await page.getByRole("button", { name: "OpenAI", exact: true, pressed: true }).waitFor();
    check((await dialog.innerText()).includes("切换") && (await dialog.innerText()).includes("计费"),
      "Missing profile switch notice");
    await b("关闭").click();
  }
}
