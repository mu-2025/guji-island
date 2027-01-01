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
  await b("我的世界").click();
  await b("设置").click();
  const trigger = b("清除本机录音"), keep = b("保留");
  const confirm = b("确认清除所有世界的原声和补录");
  const dialog = page.getByRole("dialog");
  await page.evaluate(() => {
    window.voiceClears = 0;
    const open = IDBObjectStore.prototype.openKeyCursor;
    IDBObjectStore.prototype.openKeyCursor = function (...args) {
      const request = open.apply(this, args);
      if (this.name === "active" && this.transaction.mode === "readwrite" && args[0]?.lower === "sound/") {
        if (++window.voiceClears === 1) this.transaction.abort();
      }
      return request;
    };
  });
  const count = () => page.evaluate(() => window.voiceClears);
  await trigger.dblclick({ delay: 90 });
  check((await count()) === 0, "Double-click started recording cleanup");
  check(await dialog.isVisible() && await focused(keep), "Expected safe initial focus");
  const initial = page.viewportSize();
  try {
    for (const [width, height] of [[951, 585], [385, 571], [1194, 834], [375, 834], [594, 368]]) {
      await page.setViewportSize({ width, height });
      for (const action of [keep, confirm]) {
        const r = await action.boundingBox();
        check(r && r.y >= 0 && r.x >= 0 && r.y + r.height <= height && r.x + r.width <= width,
          "Confirmation action outside viewport");
      }
      check(await focused(keep), "Resize lost safe focus");
    }
  } finally {
    if (initial) await page.setViewportSize(initial);
  }
  await keep.press("Enter");
  check(await focused(trigger), "Cancel lost trigger");
  await trigger.press("Enter");
  try {
    for (const [width, height] of [[1440, 900], [375, 834], [360, 640]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(350);
    }
    await keep.click();
    await page.waitForTimeout(300);
    check(await trigger.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return document.activeElement === el && r.y >= 0 && r.bottom <= innerHeight &&
        el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), "Cancel returned focus outside the visible panel");
  } finally {
    if (initial) await page.setViewportSize(initial);
  }
  await trigger.press("Enter");
  await page.keyboard.press("Escape");
  check((await count()) === 0 && await focused(trigger), "Escape must cancel");
  await trigger.click();
  const twice = (el) => { el.click(); el.click(); };
  await confirm.evaluate(twice);
  await dialog.getByRole("alert").waitFor();
  check((await count()) === 1 && await focused(keep), "Duplicate cleanup or unsafe retry");
  await confirm.evaluate(twice);
  await dialog.waitFor({ state: "detached" });
  check((await count()) === 2 && await focused(trigger), "Expected one retry and focus restoration");
  check(!(await page.getByRole("switch", { name: "保留听写原声" }).isChecked()), "Retention changed");
}
