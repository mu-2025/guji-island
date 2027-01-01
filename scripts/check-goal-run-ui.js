// Run on the root of a standalone full or lite server with a temporary profile.
async (page) => {
  const u = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(u)) throw Error("Use an isolated server.");
  const b = (name, scope = page) => scope.getByRole("button", { name, exact: true });
  const sheet = page.getByRole("dialog", { name: "给小岛定目标" });
  const card = page.locator("section.island-goal");
  const law = page.getByRole("dialog", { name: "编辑法则" });
  const check = (value, why) => {
    if (!value) throw Error(why);
  };
  const see = async (...words) => {
    const result = await card.innerText();
    for (const s of words) check(result.includes(s), "missing " + s + " in " + result);
  };
  const open = async () => {
    await b("给小岛定目标").click();
    await sheet.waitFor();
  };
  const confirm = async () => {
    await b("保存起点和目标", sheet).click();
    await card.waitFor();
  };
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^http/.test(r.url()) && !r.url().startsWith(u)) requests.push(r.url().split("/")[2]);
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(u + "?profile=ui-personal-" + Date.now() + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor();
  await b("暂停").click();
  await b("法则").click();
  await page.getByRole("button", { name: /^跨岛玩法包/ }).click();
  await b("新建示范岛 · 星灯港").click();
  await page.getByText("星灯港", { exact: true }).first().waitFor();
  if (await page.getByRole("dialog", { name: "跨岛玩法包" }).isVisible())
    await page.keyboard.press("Escape");
  await open();
  await sheet.getByLabel("观察分钟数").fill("0");
  check(await b("保存起点和目标", sheet).isDisabled(),"invalid duration enabled");
  await sheet.getByLabel("观察分钟数").press("Enter");
  check(!!(await sheet.count()) && !(await card.count()), "invalid duration");
  await page.keyboard.press("Escape");
  for (const [width, height] of [
    [1440, 900],
    [844, 390],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await open();
    check((await sheet.getByLabel("观察分钟数").inputValue()) === "30", "reused draft");
    await b("再加一项", sheet).press("Enter");
    check((await sheet.getByRole("combobox").count()) === 3, "three terms");
    check(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "goal sheet overflow");
    await b("移除第 3 项", sheet).click();
    if (width !== 320) await page.keyboard.press("Escape");
  }
  await confirm();
  await see("当前符合 1 / 2", "还剩 30 分钟");
  await b("观察到 19:30", card).click();
  await b("暂停目标观察", card).click();
  await b("5 倍速").click();
  await card.getByText("未全部达成", { exact: true }).waitFor({ timeout: 6500 });
  await see("19:27 已到家", "还差 1 个百分点", "73%");
  check(await b("播放").isVisible(), "not paused");
  await card.locator(".goal-history summary").click();
  await see("菇篮 未运行","让位给星灯");
  await b("查看这条足迹", card).click();
  await page
    .locator(".trace-meta")
    .getByText(/鲜度下降/)
    .waitFor();
  await b("收起侧栏").click();
  await b("法则").click();
  await b("从起点重试", card).click();
  await b("取消", card).click();
  await see("未全部达成");
  await b("从起点重试", card).click();
  await b("另开分支重试", card).click();
  await card.getByText("上轮结束").waitFor();
  await see("还剩 30 分钟", "73%", "100%");
  await b("编辑照明和冷藏法则").click();
  await law.getByLabel("法则短句").fill("优先冷藏到 19:04，优先级 10");
  await b("预览法则", law).click();
  await b("未来 30 分钟", law).click();
  await law.getByText(/晚到 3 分钟/).waitFor();
  await b("确认法则", law).click();
  await b("关闭法则编辑器", law).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await b("20 倍速").click();
  await card.getByText("目标达成", { exact: true }).waitFor({ timeout: 6500 });
  await see("19:27 已到家", "19:30 已到家", "73%", "74%");
  await page.waitForTimeout(300);
  await page.reload();
  await page.locator("canvas[data-painted=yes]").waitFor();
  await b("法则").click();
  await see("目标达成", "73%", "74%");
  await b("我的世界").click();
  await page
    .locator(".world-row button.row")
    .filter({ has: page.getByText("星灯港", { exact: true }) })
    .click();
  await b("法则").click();
  await see("未全部达成", "73%");
  await b("结束目标", card).click();
  await b("确认结束", card).click();
  await open();
  await b("10 分钟", sheet).click();
  await sheet.getByLabel("菇篮 · 鲜度目标值").fill("77");
  await confirm();
  await see("77%", "还剩 10 分钟");
  await b("时间与天气").click();
  await b("夜里").click();
  await b("法则").click();
  await see("观察中断");
  check(!errors.length && !requests.length, JSON.stringify({ errors, requests }));
  return { viewports: 4, original: 73, retry: 74 };
}
