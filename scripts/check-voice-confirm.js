// Run in a disposable browser on a local production build. No player data.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(base)) throw Error("Use a local test port");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const focused = (control) => control.evaluate((el) => document.activeElement === el);
  const profile = "ui-" + Date.now();
  await page.goto(base + "?profile=" + profile + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor();
  if (await b("暂停").count()) await b("暂停").click();
  await b("我的世界").click();
  await b("设置").click();
  const trigger = b("清除本机录音"), keep = b("保留");
  const confirm = b("确认清除所有世界的原声、补录和补录台词");
  const dialog = page.getByRole("dialog");
  // Synthetic edited line and unrelated text in this disposable profile.
  const sample = (seed = false) => page.evaluate(async ({ profile, seed }) => {
    const read = (req) => new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const db = await read(indexedDB.open("genesis-v1-" + profile));
    try {
      const store = db.transaction("active", seed ? "readwrite" : "readonly").objectStore("active");
      const keys = ["sound/quote/test", "sound/dub/test", "sound/mic/test", "test/text"];
      if (seed) keys.forEach((key, i) => store.put(["edited", "dub", "mic", "original"][i], key));
      return (await Promise.all(keys.map(key => read(store.get(key))))).join("|");
    } finally { db.close(); }
  }, { profile, seed });
  const original = await sample(true);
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
      return document.activeElement === el && r.y >= 5 && r.bottom <= innerHeight - 5 &&
        el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), "Cancel returned focus outside the visible panel");
  } finally {
    if (initial) await page.setViewportSize(initial);
  }
  await trigger.press("Enter");
  await page.keyboard.press("Escape");
  check((await count()) === 0 && await focused(trigger), "Escape must cancel");
  await trigger.click();
  check(await confirm.isDisabled(), "Opening tap guard must disable immediate confirm");
  await keep.dispatchEvent("pointerdown", { pointerType: "touch", isPrimary: true });
  await page.waitForTimeout(650);
  await keep.dispatchEvent("pointerup", { pointerType: "touch", isPrimary: true });
  await keep.dispatchEvent("click", { detail: 1 });
  await dialog.waitFor({ state: "detached" });
  check(await focused(trigger), "Long-press on cancel should dismiss and restore focus");
  await trigger.click();
  await dialog.evaluate((el) => el.close());
  await dialog.waitFor({ state: "detached" });
  await trigger.click();
  check(await dialog.isVisible(), "Native dialog close must reset state so trigger can reopen");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  for (const key of ["Tab", "Shift+Tab"]) {
    await trigger.press("Enter");
    check(await confirm.isDisabled(), "Opening tap guard should arm before Tab");
    await page.waitForTimeout(600);
    await page.keyboard.press(key);
    await page.waitForTimeout(120);
    if (key === "Tab") check(await focused(confirm), "Missing confirmation focus");
    await page.keyboard.press("Escape");
    check(!(await dialog.isVisible()) && await focused(trigger), "One Escape must cancel from " + key);
    await page.keyboard.press("Enter");
    check(await focused(keep) && (await count()) === 0, "Reopening must not delete");
    await keep.press("Enter");
  }
  await trigger.click();
  check((await dialog.innerText()).includes("补录台词"), "Missing edited dialogue scope");
  check((await dialog.innerText()).includes("此浏览器（当前档案）"), "Missing browser scope copy");
  check(await confirm.isDisabled(), "Opening tap guard must disable immediate confirm");
  await page.waitForTimeout(600);
  check(await confirm.isEnabled(), "Confirm must arm after opening tap guard");
  check(await sample() === original, "Cancel changed recordings");
  const twice = (el) => { el.click(); el.click(); };
  await confirm.evaluate(twice);
  await dialog.getByRole("alert").waitFor();
  check((await count()) === 1 && await focused(keep), "Duplicate cleanup or unsafe retry");
  check(await sample() === original, "Failed transaction changed recordings");
  await confirm.evaluate(twice);
  await dialog.waitFor({ state: "detached" });
  check((await count()) === 2 && await focused(trigger), "Expected one retry and focus restoration");
  check(await sample() === "|||original", "Unexpected recording cleanup scope");
  check(!(await page.getByRole("switch", { name: "保留听写原声" }).isChecked()), "Retention changed");
}
