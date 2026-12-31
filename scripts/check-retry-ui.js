// Start with a disposable browser and the built night.html on a dedicated port.
async (page) => {
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/night\.html$/.test(page.url()))
    throw Error("Use a separate port with the synthetic night page.");
  const check = (ok, msg) => {
    if (!ok) throw Error(msg);
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const status = page.getByRole("status");
  const stats = () => page.locator(".night-stats").innerText();
  const box = page.getByLabel("重试时刻");
  await page.reload();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByLabel("播放速度").selectOption("8");
  await button("开始这一晚").click();
  await button("这一晚结束了").waitFor({ timeout: 8500 });
  const result = await stats();
  check(result.includes("19:15") && result.includes("0%"), "baseline");
  await button("记录").click();
  await button("保存本轮").click();
  check((await status.innerText()).includes("已保存"), "save");
  await button("关闭").click();
  await button("查看鲜度变化").press("Enter");
  check((await dialog.innerText()).includes("已变质"), "last loss");
  await box.selectOption("26");
  await page.setViewportSize({ width: 390, height: 844 });
  check(
    await box.evaluate((el) => {
      const label = el.closest("label");
      return label && label.getBoundingClientRect().height <= el.getBoundingClientRect().height + 2;
    }),
    "minute label wrapped vertically",
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  const text = await dialog.innerText();
  check(
    text.includes("风力减弱") && text.includes("让位给路灯") && text.includes("冷藏箱 未运行"),
    "causes",
  );
  await box.selectOption("12");
  await button("副本重试").click();
  const expected = await dialog.locator("table").innerText();
  check(expected.includes("晚到 4 分钟") && expected.includes("多 52 个百分点"), "comparison");
  await page.getByLabel("回看分钟").press("Home");
  check((await dialog.innerText()).includes("共同起点"), "start");
  await page.getByLabel("回看分钟").press("ArrowRight");
  await button("原局").click();
  check((await dialog.innerText()).includes("让位给照明"), "original bill");
  await button("副本").click();
  check((await dialog.innerText()).includes("让位给冷藏"), "alternate bill");
  for (const [width, height] of [
    [1440, 900],
    [844, 390],
    [390, 844],
    [360, 640],
    [320, 520],
  ]) {
    await page.setViewportSize({ width, height });
    await button("保存对比").scrollIntoViewIfNeeded();
    check(
      await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      "modal overflow at " + width,
    );
    check(
      await button("保存对比").evaluate((e) => {
        const r = e.getBoundingClientRect();
        return (
          r.bottom <= innerHeight + 1 &&
          e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        );
      }),
      "modal scroll at " + width,
    );
  }
  await button("保存对比").click();
  check((await status.innerText()).includes("原局存档未变"), "save comparison");
  const pending = page.waitForEvent("download");
  await button("导出对比").click();
  const data = await pending;
  check(data.suggestedFilename() === "windmill.json", "download");
  await button("放弃副本").click();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  check((await stats()) === result, "discard changed original");

  await page.reload();
  await button("记录").click();
  await button("读取对比").click();
  await button("确认读取").click();
  check((await dialog.locator("table").innerText()) === expected, "reload both");
  await button("关闭").click();
  await button("记录").click();
  await button("读取本轮").click();
  await button("确认读取").click();
  check(!(await dialog.count()) && (await stats()) === result, "independent original");
  await button("重置").click();
  await button("确认重置").click();
  await button("记录").click();
  const input = dialog.locator("input[type=file]");
  await input.evaluate((el) => {
    const files = new DataTransfer();
    files.items.add(new File(['{"version":2,"fresh":100}'], "bad.json", { type: "application/json" }));
    el.files = files.files;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.getByText(/记录无效/).waitFor();
  check(!(await button("确认读取").count()), "invalid save enabled");
  await input.setInputFiles(await data.path());
  await button("确认读取").click();
  check((await dialog.locator("table").innerText()) === expected, "exported record");
  await button("关闭").click();
  return { result, expected };
}
