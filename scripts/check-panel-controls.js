// Run in a disposable browser on a local production build. No player data.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(base)) throw Error("Use a local test port");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const focused = (control) => control.evaluate((el) => document.activeElement === el);
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor();
  if (await b("暂停").count()) await b("暂停").click();
  const tool = b("法则"), close = b("收起侧栏");
  check(await b("撤销").isDisabled(), "Empty history should disable undo");
  await tool.press("Enter");
  await close.waitFor();
  check(await page.locator(".rail .laws").getAttribute("aria-pressed") === "true", "Inactive tool");
  await close.press("Enter");
  await tool.waitFor();
  check(await focused(tool), "Closing the panel lost its launcher");
  await b("我的世界").press("Enter");
  await b("设置").click();
  const sw = page.getByRole("switch", { name: "保留听写原声" });
  check(!(await sw.isChecked()), "Recording enabled by default");
  const box = await sw.boundingBox();
  check(box.height >= 40 && box.width >= 40, "Small switch target");
  await sw.press("Space");
  check(await sw.isChecked() && await focused(sw), "Space did not toggle");
  await sw.press("Enter");
  await page.locator("#keep-dictation").click();
  check(!(await sw.isChecked()) && await b("播放").isVisible(), "Description or shortcut changed state");
  await close.press("Enter");
  check(await focused(b("我的世界")), "Missing world focus");
  await b("游玩指南").press("Enter");
  await close.waitFor();
  await page.keyboard.press("Escape");
  if (await close.isVisible()) await page.keyboard.press("Escape");
  await close.waitFor({ state: "hidden" });
  check(await focused(b("游玩指南")), "Escape lost help launcher");
}
