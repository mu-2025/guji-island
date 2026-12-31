// Start on a fresh local port serving builds/habitat. No player profiles or remote services.
async (page) => {
  const base = page.url().match(/^(http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/)playtest\.html$/)?.[1];
  if (!base) throw Error("Open the standalone playtest on a dedicated test port.");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const check = (ok, msg) => {
    if (!ok) throw Error(msg);
  };
  const wind = page.getByRole("combobox", { name: "风力", exact: true });
  const header = page.locator(".night-clock");
  const stats = page.locator(".night-stats");
  const save = async () => {
    await b("记录").click();
    await b("保存本轮").click();
    await b("关闭").click();
  };
  await page.goto(base + "night.html");
  await wind.selectOption("2");
  await b("确认调整").click();
  await b("走 1 分钟").click();
  await save();
  await page.goto(base + "playtest.html");
  for (const [width, height] of [
    [1440, 900],
    [844, 390],
    [390, 844],
    [360, 640],
    [320, 520],
  ]) {
    await page.setViewportSize({ width, height });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "overflow");
    check(
      !(await wind.count()) && (await page.getByText("自然天气").isVisible()),
      "manual weather exposed",
    );
  }
  await b("走 1 分钟").click();
  await save();
  await b("记录").click();
  const file = page.locator("input[type=file]");
  await file.evaluate((e) => {
    const transfer = new DataTransfer();
    const journal = {
      version: 1,
      minute: 1141,
      actions: [{ minute: 1140, change: { op: "wind", level: 2 } }],
    };
    transfer.items.add(
      new File([JSON.stringify(journal)], "sandbox.json", { type: "application/json" }),
    );
    e.files = transfer.files;
    e.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.getByText(/调整过风力/).waitFor();
  check(!(await b("确认读取").count()), "invalid import");
  await page.keyboard.press("Escape");
  check((await header.innerText()).includes("19:01"), "rejected import changed clock");
  await b("重置").click();
  await b("确认重置").click();
  await b("记录").click();
  await b("读取本轮").click();
  await b("确认读取").click();
  check((await stats.innerText()).includes("96%"), "trial slot not isolated");
  await b("冷藏优先").click();
  await b("确认调整").click();
  await page.getByLabel("播放速度").selectOption("8");
  await b("继续").click();
  await b("这一晚结束了").waitFor({ timeout: 9000 });
  await b("查看鲜度变化").click();
  await page.getByLabel("重试时刻").selectOption("6");
  await b("副本重试").click();
  const table = page.locator(".wind-results");
  const result = await table.innerText();
  await b("保存对比").click();
  await page.reload();
  await b("记录").click();
  await b("读取对比").click();
  await b("确认读取").click();
  check((await table.innerText()) === result, "playtest comparison changed");
  await b("关闭").click();
  await page.goto(base + "night.html");
  await b("记录").click();
  await b("读取本轮").click();
  await b("确认读取").click();
  check(
    (await wind.inputValue()) === "2" && (await stats.innerText()).includes("100%"),
    "old sandbox slot lost",
  );
  return result;
}
