// Open playtest.html on an isolated local port, no network services or player saves.
async (page) => {
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/playtest\.html$/.test(page.url()))
    throw Error("Use an isolated playtest build");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const modal = page.getByRole("dialog", { name: "编辑法则" });
  const input = page.getByLabel("法则短句");
  const level = page.getByLabel("选择挑战");
  const check = (ok, msg) => {
    if (!ok) throw Error(msg);
  };
  await page.reload();
  check((await page.locator(".evening-goal").innerText()).includes("19:22"), "arrival target");
  await level.selectOption("2");
  check(await button("开始这一晚").isDisabled(), "missing rule");
  await button("冷藏优先").click();
  await button("确认调整").click();
  await button("编辑法则").click();
  await button("手动设置").click();
  check((await modal.getByRole("combobox").count()) === 2, "compact form");
  await modal.getByRole("button", { name: /更多设置/ }).click();
  await modal.getByLabel("以下情况除外").waitFor();
  await button("离线短句").click();
  await button("优先照明到 19:08").click();
  check((await input.inputValue()) === "优先照明到 19:08", "example text");
  await input.fill("魔法发电");
  check((await modal.innerText()).includes("还没读懂"), "no silent acceptance");
  await input.fill("优先照明到 19:13");
  check((await modal.innerText()).includes("19:13 截止"), "interpretation");
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [844, 390],
    [390, 844],
    [360, 640],
    [320, 520],
  ]) {
    await page.setViewportSize({ width, height });
    await button("预览法则").click();
    check((await modal.innerText()).includes("96%"), "forecast cost");
    check((await page.locator(".night-clock").innerText()).includes("19:00"), "time spent");
    check(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth + 1), "dialog width " + width);
    await button("确认法则").scrollIntoViewIfNeeded();
    check(
      await button("确认法则").evaluate((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.bottom <= innerHeight + 1 &&
          el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        );
      }),
      "hidden confirmation " + width,
    );
    await button("继续改写").click();
    check((await input.inputValue()) === "优先照明到 19:13", "lost draft");
  }
  await button("预览法则").click();
  await button("确认法则").click();
  await button("关闭法则编辑器").click();
  await page.getByLabel("播放速度").selectOption("8");
  await button("开始这一晚").click();
  await page.locator(".night-book details").first().waitFor();
  check((await button("编辑法则").isDisabled()) && (await button("轮换").isDisabled()), "automatic run");
  await button("这一晚结束了").waitFor({ timeout: 9000 });
  check((await page.locator(".evening-goal").innerText()).includes("挑战成功"), "timed rule completion");
  check((await page.locator(".switchboard").innerText()).includes("法则已到期"), "expired rule status");
  await button("重置").click();
  await button("确认重置").click();
  check((await level.isEnabled()) && (await button("编辑法则").isEnabled()), "reset");
  return { viewports: 6, clock: await page.locator(".night-clock").innerText() };
}
