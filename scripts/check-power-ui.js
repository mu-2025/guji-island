// Run against the standalone night.html built by pnpm build:habitat on a disposable port.
async (page) => {
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/night\.html$/.test(page.url()))
    throw Error("Use a separate port with the synthetic night page.");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const combo = (name) => page.getByRole("combobox", { name, exact: true });
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const clock = () => page.locator(".night-clock").innerText();
  const latest = () => page.locator(".night-book details").first().innerText();
  const advance = () => button("走 1 分钟").click();
  await page.reload();
  await button("开始这一晚").waitFor();
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [844, 390],
    [390, 844],
    [360, 640],
    [320, 520],
  ]) {
    await page.setViewportSize({ width, height });
    await button("冷藏优先").press("Enter");
    check(await button("开始这一晚").isDisabled(), "preview must pause the world");
    check((await clock()).includes("19:00"), "preview spent time");
    await button("确认调整").scrollIntoViewIfNeeded();
    check(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "overflow at " + width,
    );
    check(
      await button("确认调整").evaluate((e) => {
        const r = e.getBoundingClientRect();
        return (
          r.bottom <= innerHeight + 1 &&
          e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        );
      }),
      "confirmation hidden at " + width,
    );
    await button("取消").press("Space");
    check((await button("照明优先").getAttribute("aria-pressed")) === "true", "cancel changed priority");
  }
  await advance();
  check((await latest()).includes("让位给照明"), "missing original decision");
  await combo("照明接线").selectOption("");
  await button("确认调整").click();
  await advance();
  check((await latest()).includes("已断开"), "disconnected device");
  await combo("照明接线").selectOption("beacon");
  await button("确认调整").press("Enter");
  await advance();
  check((await latest()).includes("让位给照明"), "replacement");
  await combo("风力").selectOption("0");
  await button("确认调整").click();
  await advance();
  check((await latest()).includes("没有供电"), "manual outage");
  await combo("风力").selectOption("2");
  await button("确认调整").click();
  await advance();
  check((await latest()).includes("供给 2"), "manual restart");
  await button("重置").click();
  await page.keyboard.press("Escape");
  check((await clock()).includes("19:05"), "dismiss reset");
  await button("重置").click();
  await button("确认重置").click();
  check((await clock()).includes("19:00"), "reset");
  await button("冷藏优先").click();
  await button("确认调整").click();
  await combo("播放速度").selectOption("8");
  await button("开始这一晚").click();
  await page.locator(".night-book details").first().waitFor();
  await button("暂停").click();
  const stopped = await clock();
  await page.waitForTimeout(360);
  check((await clock()) === stopped, "pause");
  await button("继续").click();
  await button("这一晚结束了").waitFor({ timeout: 9000 });
  check((await page.locator(".night-book details").count()) === 32, "each minute billed once");
  const result = await page.locator(".night-stats").innerText();
  check(result.includes("19:25") && result.includes("80%"), "outcome");
  await page.locator(".night-book summary").last().click();
  check(
    await page.locator(".night-book details").last().locator(".power-bill").isVisible(),
    "first bill",
  );
  await button("实验场").click();
  await button("无风之夜").click();
  await button("开始这一晚").waitFor();
  return { result, viewports: 6 };
}
