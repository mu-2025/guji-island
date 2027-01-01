// Use an isolated local production build with a disposable browser profile.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(base)) throw Error("Use a local test port");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const check = (ok, label) => { if (!ok) throw Error(label); };
  await page.setViewportSize({ width: 382, height: 580 });
  if (await b("进入小岛").isVisible())
    check(await b("进入小岛").evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight), "Entry cropped");
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor();
  if (await b("暂停").isVisible()) await b("暂停").click();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight &&
      el.contains(document.elementFromPoint(r.x + r.width / 2,r.y + r.height / 2));
  };
  const size = async (width, height) => {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(350);
  };
  const close = b("收起侧栏");
  await b("我的世界").click();
  await b("设置").click();
  const group = page.getByRole("region", { name: "听写与录音" });
  check(await group.isVisible(), "Recording group missing");
  check(!await group.getByRole("switch", {name: "保留听写原声"}).isChecked(), "Retention enabled");
  if (await page.getByText("新玩法预告", { exact: true }).count()) {
    await page.getByText("新玩法预告", { exact: true }).click();
    await size(1194,834);
    const map = page.getByRole("button", { name: /世界地图/ });
    await page.locator(".map-preview > summary").press("Tab");
    check(await map.evaluate((el) => el.matches(":focus-visible")), "Missing keyboard focus");
    for (const [w,h] of [[382,580],[951,585],[385,571],[669,867],[594,368],[382,580],
      [1194,834],[834,1194],[600,834],[375,834],[1194,834]]) {
      await size(w,h);
      check(await map.evaluate(visible) && await map.evaluate((el) => el === document.activeElement),
        "Map focus hidden at " + w);
    }
    await size(382,580);
    await page.keyboard.press("Enter");
    await b("回到小岛").waitFor();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(450);
    await b("我的世界").press("Tab");
    await page.keyboard.press("Shift+Tab");
    await page.waitForTimeout(200);
    const tip = page.locator(".game-tip");
    if (await tip.isVisible()) check(await tip.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const guide = document.querySelector('[data-panel="help"]').getBoundingClientRect();
      return r.bottom <= guide.top || r.left >= guide.right;
    }), "World tooltip hides toolbar");
    check(await b("我的世界").evaluate((el) => el === document.activeElement), "Map lost focus");
  } else await close.click();
  await size(951,585);
  await b("法则").click();
  await page.getByText("高级设置", { exact: true }).click();
  await page.getByText("目标与玩法", { exact: true }).waitFor();
  await page.waitForTimeout(350);
  check(await page.getByRole("switch", { name: "风与天气" }).evaluate(visible), "First switch off screen");
  await page.getByText("添加条件法则", { exact: true }).click();
  await b("添加法则").waitFor();
  await close.click();
  await size(390,844);
  await b("英语助手").click();
  await page.waitForTimeout(350);
  if (await b("配置助手模型").count()) {
    check((await page.locator(".more-commands > summary").boundingBox()).y <
      (await b("配置助手模型").boundingBox()).y, "Paid setup before free commands");
    check(await b("对话复盘").evaluate(visible), "Study links displaced");
  }
  const example = page.locator(".example-fill").first();
  const phrase = await example.locator("b").innerText();
  if (await b("配置助手模型").count())
    check((await example.boundingBox()).y < (await b("配置助手模型").boundingBox()).y, "Examples after setup");
  await example.click();
  const input = page.locator(".compose textarea");
  await input.focus();
  for (const [width, height] of [[951,585],[385,571],[669,867],[594,368],[382,580],
    [1194,834],[834,1194],[600,834],[375,834],[1194,834]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    check(await input.evaluate((el, expected) => el === document.activeElement && el.value === expected &&
      document.documentElement.scrollWidth <= innerWidth + 1, phrase), "Draft or layout changed " + width);
    check(await b("发送").isVisible(), "Send missing");
  }
}
