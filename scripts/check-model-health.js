// Run with playwright-cli run-code on a loopback lite build in a temporary profile.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use an independent test port.");
  const profile = "health-" + Date.now();
  await page.addInitScript((id) => {
    if (new URLSearchParams(location.search).get("profile") !== id) return;
    localStorage.setItem("guji-audio-" + id, JSON.stringify({ muted: true }));
    const Real = window.Worker;
    const probe = (window.modelProbe = { starts: 0, ticks: 0, drop: false });
    window.Worker = class extends Real {
      constructor(url, options) {
        super(url, options);
        if (!String(url).includes("vm.worker")) return;
        probe.starts++;
        const post = this.postMessage.bind(this);
        this.postMessage = (data, ...rest) => {
          if (data.t !== undefined) {
            probe.ticks++;
            if (probe.drop) return;
          }
          post(data, ...rest);
        };
      }
    };
  }, profile);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const inspect = async () => {
    await page.locator("canvas[data-painted=yes]").waitFor();
    await button("万物").click();
  };
  await page.goto(base + "?profile=" + profile + "#play");
  await inspect();
  await page
    .getByText(/从造物库添加/)
    .first()
    .click();
  await button("添加星空鲸宝宝").click();
  await page.waitForFunction(() => window.modelProbe.ticks >= 4);
  await inspect();
  await button("隐藏Sky whale").click();
  await page.locator(".model-health summary").click();
  await page
    .getByText(/休眠 1/)
    .first()
    .waitFor();
  const slept = await page.evaluate(() => window.modelProbe.ticks);
  await page.waitForTimeout(500);
  if ((await page.evaluate(() => window.modelProbe.ticks)) !== slept)
    throw Error("Hidden animation still ticking");
  await page.reload();
  await inspect();
  await page.locator(".model-health summary").click();
  await page
    .getByText(/休眠 1/)
    .first()
    .waitFor();
  if (await page.evaluate(() => window.modelProbe.starts)) throw Error("Hidden model eagerly loaded");
  await button("显示Sky whale").click();
  await page.waitForFunction(() => window.modelProbe.ticks >= 4);
  await page.evaluate(() => {
    window.modelProbe.drop = true;
  });
  await page
    .getByText(/响应较慢/)
    .first()
    .waitFor({ timeout: 3200 });
  await page
    .getByText(/查看异常/)
    .first()
    .click({ timeout: 5000 });
  await page.locator(".model-health").filter({ hasText: "动画计算超时" }).waitFor();
  return { sleeping: true, deferred: true, resumed: true, timeout: true };
}
