// Run on a disposable local build with playwright-cli run-code --filename=scripts/check-ui-primitives.js
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate local test port.");
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function checkSwitch(control, key) {
    const before = await control.getAttribute("aria-checked");
    if (key) await control.press(key);
    else await control.click();
    if ((await control.getAttribute("aria-checked")) !== String(before === "false"))
      throw Error("Switch did not reach the expected checked state");
    if (key && !(await control.evaluate((el) => el === document.activeElement)))
      throw Error("Switch lost keyboard focus");
  }

  await page.addInitScript(() => {
    const profile = new URLSearchParams(location.search).get("profile");
    if (/^ui-\d+$/.test(profile))
      localStorage.setItem("guji-audio-" + profile, JSON.stringify({ muted: true }));
  });
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor();
  await button("暂停").click();
  await button("我的世界").click();
  await button("修改世界名称").click();
  if (!(await button("改名").isDisabled())) throw Error("Unchanged title should disable rename");
  const renameInput = page.getByLabel("当前世界名称");
  await renameInput.fill("草稿名称");
  await renameInput.press("Escape");
  if ((await renameInput.count()) !== 0 || !(await button("收起侧栏").isVisible()))
    throw Error("Escape in rename input should exit rename without closing shelf");
  await button("修改世界名称").click();
  await page.getByLabel("当前世界名称").fill("测试世界");
  await button("改名").press("Enter");
  await page.locator(".current-world b").filter({ hasText: "测试世界" }).waitFor();
  await button("删除当前世界").click();
  const confirm = page.getByRole("dialog");
  await confirm.getByRole("button", { name: "取消" }).click();
  await confirm.waitFor({ state: "detached" });
  await button("设置").click();
  const monitor = page.getByRole("switch", { name: "性能监测" });
  await checkSwitch(monitor, "Space");
  await checkSwitch(monitor, "Enter");
  if (!(await button("播放").isVisible())) throw Error("Space changed the game speed");
  if (!(await monitor.getAttribute("aria-describedby"))?.split(" ").includes("performance-hint"))
    throw Error("Missing switch description");
  await checkSwitch(monitor);
  await page.reload();
  await page.locator(".performance-monitor").waitFor();
  if (await button("暂停").count()) await button("暂停").click();

  await button("时光").click();
  const snapshots = page.locator(".shelf-body button.row");
  const count = await snapshots.count();
  await button("保存此刻").press("Enter");
  if ((await snapshots.count()) !== count + 1) throw Error("Expected one new snapshot");
  await button("从现在分支").click();
  await button("进入新分支").waitFor();
  const branchInput = page.getByLabel("分支名称");
  await branchInput.fill("测试分支草稿");
  await branchInput.press("Escape");
  if (!(await button("收起侧栏").isVisible()) || (await branchInput.inputValue()) !== "测试分支草稿")
    throw Error("Escape in branch input should blur and preserve draft");
  await button("收起侧栏").click();

  await button("法则").click();
  const lawInput = page.getByLabel("用一句话定法则");
  await lawInput.fill("天黑后点亮星灯");
  await lawInput.press("Escape");
  if (!(await button("收起侧栏").isVisible()) || (await lawInput.inputValue()) !== "天黑后点亮星灯")
    throw Error("Escape in law composer should blur and preserve draft");
  await lawInput.fill("");
  await page.locator(".law-advanced > summary").click();
  await page.locator(".relation-editor summary").click();
  const add = button("添加法则");
  if (!(await add.isDisabled())) throw Error("Missing effect must disable rule creation");
  await page.getByLabel("产生效果").selectOption({ index: 1 });
  if (!(await add.isEnabled())) throw Error("Valid effect should enable rule creation");
  const rule = page.locator(".built-in").getByRole("switch").first();
  await checkSwitch(rule, "Space");
  if (!(await button("播放").isVisible())) throw Error("Space changed the game speed");
  await checkSwitch(rule, "Enter");
  await checkSwitch(rule);
  await checkSwitch(rule);
}
