// Open the root of a local full or lite build using a temporary Playwright profile.
async (page) => {
  const root = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(root))
    throw Error("Use an isolated local server.");
  const b = (name, area = page) => area.getByRole("button", { name, exact: true });
  const panel = page.locator("section.lift-editor");
  const config = panel.locator("summary").filter({ hasText: "调整动力" });
  const view = panel.locator(".lift-confirm");
  const goals = view.locator(".goal-projection");
  const observed = panel.locator(".lift-objective td[data-met=true]");
  const card = page.locator("section.island-goal");
  const motor = panel.getByLabel("选择动力");
  const gear = panel.getByLabel("传动比", { exact: true });
  const errors = [],
    remote = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(root)) remote.push(r.url().split("/")[2]);
  });
  const check = (ok, reason) => {
    if (!ok) throw Error(reason);
  };
  const see = async (el, ...words) => {
    const text = await el.innerText();
    for (const word of words) check(text.includes(word), word + " missing in " + text);
  };
  const choose = async (ratio) => {
    await motor.selectOption({
      label: (await motor.locator("option").filter({ hasText: "风轮" }).innerText()).trim(),
    });
    await gear.selectOption(ratio);
    await b("预演传动", panel).press("Enter");
    await goals.waitFor({ timeout: 7000 });
  };
  const finish = async (n) => {
    await b(n === 1 ? "20 倍速" : "5 倍速").click();
    const score = b("达成 " + n + "/3 · 查看结果或重试", panel);
    await score.waitFor({ timeout: 8000 });
    check(await b("播放").isVisible(), "time did not stop");
    await score.click();
    await card.waitFor();
    await see(card, "13:26");
  };
  const create = async () => {
    await b("我的世界").click();
    await b("新建").click();
    await page.getByRole("button", { name: /^最后两份电/ }).click();
    await panel.waitFor();
  };
  const checkFocus = async () => {
    await page.waitForFunction(
      () => {
        const box = document.querySelector(".lift-objective");
        const buttons = box?.nextElementSibling;
        const pane = box?.closest(".shelf-body");
        if (!pane || !buttons) return false;
        const rect = pane.getBoundingClientRect();
        return (
          box.getBoundingClientRect().top >= rect.top - 1 &&
          buttons.getBoundingClientRect().bottom <= rect.bottom + 1
        );
      },
      undefined,
      { timeout: 4000 },
    );
  };
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(root + "?profile=ui-charge-" + Date.now() + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor();
  await b("暂停").click();
  await create();
  await checkFocus();
  await page.setViewportSize({ width: 1440, height: 900 });
  await panel.evaluate((el) => el.closest(".shelf-body").scrollTo(0, 0));
  await page.setViewportSize({ width: 360, height: 640 });
  await checkFocus();
  await page.setViewportSize({ width: 1440, height: 900 });
  await see(panel, "13:26", "还剩 27 分钟", "全园果实", "芋圆", "余 2 份");
  check((await observed.count()) === 0, "initial readings");
  await config.press("Enter");
  await choose("1");
  await see(view, "负载过重", "原 1/3 → 新 2/3", "取电 1 份", "还差 2 m");
  await b("返回调整", panel).click();
  await see(panel, "余 2 份");
  await choose("2");
  await see(goals, "原 1/3 → 新 3/3");
  check((await observed.count()) === 0, "preview changed the score");
  await config.click();
  await view.waitFor({ state: "detached" });
  await config.click();
  check((await gear.inputValue()) === "2", "collapsed draft lost");
  await choose("2");
  await b("走 1 分钟", panel).click();
  await view.getByRole("alert").waitFor();
  check((await observed.count()) === 1, "battery allocation");
  check(!(await goals.count()) && !(await b("确认传动", panel).count()), "stale proposal survived");
  await b("返回调整", panel).click();
  await config.click();
  await finish(1);
  await see(card, "0.14 m", "2 颗", "0 份", "未全部达成");
  await b("从起点重试", card).click();
  await b("另开分支重试", card).click();
  await card.getByText("上轮结束", { exact: true }).waitFor();
  await b("调整蓝矿台的传动", card).click();
  await see(panel, "还剩 27 分钟", "余 2 份");
  await config.click();
  for (const [width, height] of [
    [1440, 900],
    [844, 390],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await choose("2");
    await see(
      view,
      "原 1/3 → 新 3/3",
      "原设置 0.14 m → 新设置 2 m",
      "原设置 2 颗 → 新设置 2 颗",
      "原设置 0 份 → 新设置 1 份",
    );
    check(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "wide panel at " + width);
    const submit = b("确认传动", panel);
    await submit.scrollIntoViewIfNeeded();
    check(
      await submit.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }),
      "blocked confirmation at " + width,
    );
    if (width !== 320) await b("返回调整", panel).click();
  }
  await b("确认传动", panel).click();
  await view.waitFor({ state: "detached" });
  await see(panel, "风轮", "2 倍", "还剩 27 分钟");
  await checkFocus();
  await b("走 1 分钟", panel).click();
  await panel.locator(".lift-bill").waitFor();
  await see(panel, "还剩 26 分钟", "0.076 m");
  check((await observed.count()) === 2, "wrong first-minute receipts");
  await finish(3);
  await see(card, "目标达成", "上轮结束", "0.14 m", "2 m", "1 份", "2 颗");
  await page.waitForTimeout(350);
  await page.reload();
  await page.locator("canvas[data-painted=yes]").waitFor();
  await b("法则").click();
  await see(card, "目标达成", "0.14 m", "2 m");
  await b("我的世界").click();
  await page
    .locator(".world-row button.row")
    .filter({ has: page.getByText("最后两份电", { exact: true }) })
    .click();
  await b("法则").click();
  await see(card, "未全部达成", "0.14 m", "还差 1 份");
  check(!errors.length && !remote.length, JSON.stringify({ errors, remote }));
  return { viewports: 4, baseline: 1, wind: 2, retry: 3, stop: "13:26" };
}
