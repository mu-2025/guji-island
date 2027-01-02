// Run with hasTouch in an empty disposable browser context on a local build.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(base)) throw Error("Use a local test port");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const size = async (width, height) => {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(320);
  };
  await size(382, 580);
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  const ready = async () => {
    await page.locator("canvas[data-painted=yes]").waitFor();
    await b("我的世界").click();
  };
  await ready();
  await b("新建").click();
  const name = "测试空岛" + Date.now();
  await page.getByLabel("新世界名称").fill(name);
  await page.locator(".start-world").filter({ hasText: "白色房间" }).click();
  await page.locator(".start-world").first().waitFor({ state: "hidden" });
  if (!await b("删除当前世界").isVisible()) await b("我的世界").click();
  const current = page.locator(".current-world b");
  await current.filter({ hasText: name }).waitFor();
  const trigger = b("删除当前世界");
  const dialog = page.getByRole("dialog");
  const point = await trigger.boundingBox();
  const tap = () => page.touchscreen.tap(Math.round(point.x + 16), Math.round(point.y + 23));
  await tap();
  check(await dialog.isVisible(), "First tap missed world trash");
  await page.waitForTimeout(100);
  await tap();
  await page.waitForTimeout(650);
  if (await dialog.isVisible()) await b("取消").tap();
  await page.reload();
  await ready();
  check(await current.innerText() === name, "Second tap deleted the island");
  await trigger.tap();
  check(await b("取消").evaluate((e) => document.activeElement === e), "Unsafe initial focus");
  const text = await dialog.innerText();
  check(text.includes("当前世界") && text.includes("删除前") && text.includes("尝试清理") && text.includes("本岛目标") &&
    text.indexOf("备份") < text.indexOf("删除后"), "Unclear backup or cleanup");
  for (const [w,h] of [[951,585],[385,571],[669,867],[594,368],[1194,834],[834,1194],[600,834],[375,834],[382,580]]) {
    await size(w,h);
    for (const label of ["取消","删除世界"]) {
      check(await b(label).evaluate((e) => {
        const r = e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
      }), "Confirmation clipped at " + w);
    }
  }
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await dialog.waitFor({ state: "hidden" });
  await trigger.click();
  await page.keyboard.press("Escape");
  check(await current.innerText() === name, "Cancel changed the island");
  await trigger.tap();
  await page.waitForTimeout(650);
  await b("删除世界").tap();
  await page.getByText(/已删除当前世界/).first().waitFor();
  await page.reload();
  await ready();
  check(await current.innerText() !== name && !await page.getByText(name).count(), "Delete did not persist");
}
