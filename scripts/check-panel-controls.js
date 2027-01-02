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
  check(await focused(close), "Keyboard did not enter the panel");
  await page.waitForTimeout(120);
  await page.keyboard.press("Escape");
  check(await focused(tool) && !(await close.isVisible()), "Escape did not return to toolbar");
  await page.keyboard.press("Enter");
  await close.waitFor();
  check(await page.locator(".rail .laws").getAttribute("aria-pressed") === "true", "Inactive tool");
  await close.press("Enter");
  await tool.waitFor();
  check(await focused(tool), "Closing the panel lost its launcher");
  await page.keyboard.press("2");
  await close.waitFor();
  check(await focused(close), "Numeric shortcut did not enter the panel");
  await page.keyboard.press("Escape");
  check(await focused(tool), "Shortcut lost its launcher");
  await b("我的世界").press("Enter");
  await b("设置").click();
  const sw = page.getByRole("switch", { name: "保留听写原声" });
  check(!(await sw.isChecked()), "Recording enabled by default");
  check(await sw.getAttribute("data-skin") === "companion", "Unexpected default switch skin");
  const initial = page.viewportSize();
  try {
    await page.setViewportSize({ width: 1194, height: 834 });
    await b("清除本机录音").press("Tab");
    for (const [width, height] of [[951, 585], [385, 571], [594, 368], [375, 834]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(350);
      check(await sw.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const tabs = el.closest(".shelf-body").querySelector(".world-tabs").getBoundingClientRect();
        return document.activeElement === el && r.top >= tabs.bottom + 3 && r.bottom <= innerHeight - 3
          && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), "Switch hidden during resize");
      await page.keyboard.press("Space");
      check(await sw.isChecked() && await focused(sw), "Switch did not toggle in resized panel");
      await page.keyboard.press("Space");
      check(!(await sw.isChecked()), "Failed to restore preference");
    }
  } finally {
    if (initial) await page.setViewportSize(initial);
  }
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
  const helpEmColor = await page.locator(".help-item em").first().evaluate((el) => getComputedStyle(el).color);
  check(helpEmColor === "rgb(23, 119, 105)", "Expected --teal color for .help-item em, got " + helpEmColor);
  await page.keyboard.press("Escape");
  await close.waitFor({ state: "hidden" });
  check(await focused(b("游玩指南")), "Escape lost help launcher");
  check(await page.evaluate(() => !("viewportShort" in document.documentElement.dataset)),
    "Dead data-viewport-short attribute should be removed");
  // IME composing Escape in composer must not clear selection.
  await b("找到咕叽").click();
  await close.waitFor();
  await close.click();
  await page.locator(".target-name").waitFor();
  const compose = page.locator(".compose textarea");
  await compose.focus();
  await compose.evaluate((el) => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", isComposing: true, bubbles: true, cancelable: true }));
  });
  check(await page.locator(".target-name").isVisible(), "Composing Escape cleared selected object");
  await page.keyboard.press("Escape");
  await page.locator(".target-name").waitFor({ state: "hidden" });
  // Keyboard-opened Sheet must close on first Escape; active hover still respects WCAG 1.4.13.
  await b("我的世界").press("Enter");
  await b("设置").click();
  await b("存储管理").press("Enter");
  const sheet = page.locator("dialog.island-sheet[open]");
  await sheet.waitFor();
  await page.waitForTimeout(100);
  check(!(await page.locator("#game-tip").count()), "Keyboard Sheet should not show immediate close tooltip");
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  await b("存储管理").press("Enter");
  await sheet.waitFor();
  await sheet.locator(".storage-list").waitFor();
  const sheetClose = sheet.getByRole("button", { name: "关闭", exact: true });
  await page.mouse.move(10, 10);
  await sheetClose.hover();
  await page.waitForTimeout(550);
  check(await page.locator("#game-tip").isVisible(), "Active hover in Sheet should show tooltip");
  await page.keyboard.press("Escape");
  check(!(await page.locator("#game-tip").count()) && (await sheet.isVisible()),
    "First Escape on active hover tooltip must dismiss tooltip only (WCAG 1.4.13)");
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  await close.click();
  // Desktop stationary pointer after clicking Help must close on first Escape.
  const savedViewport = page.viewportSize();
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(200);
    await b("游玩指南").click();
    await close.waitFor();
    await page.waitForTimeout(550);
    check(!(await page.locator("#game-tip").count()), "Stationary pointer reflow should not show tooltip");
    await page.keyboard.press("Escape");
    await close.waitFor({ state: "hidden" });
    // Short portrait shelf body must remain readable without half-covering the top HUD.
    await page.setViewportSize({ width: 360, height: 260 });
    await page.waitForTimeout(200);
    await b("我的世界").click();
    const bodyHeight = await page.locator(".shelf-body").evaluate((el) => el.getBoundingClientRect().height);
    check(bodyHeight >= 140, "Short portrait shelf body collapsed: " + bodyHeight);
    check(!(await b("我的世界").isVisible()), "Short portrait drawer should hide covered top HUD");
    await close.click();
    check(await b("我的世界").isVisible(), "Closing short portrait drawer should restore top HUD");
  } finally {
    if (savedViewport) await page.setViewportSize(savedViewport);
  }
}
