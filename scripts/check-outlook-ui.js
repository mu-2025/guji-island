// Run with Playwright on an isolated, freshly built full or lite server.
async (page) => {
  const u = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(u))
    throw Error("Use the root of a disposable local server.");
  const advanced = async () => {
    const settings=page.locator("details.law-advanced");
    await settings.waitFor();
    if(!await settings.evaluate(d=>d.open))await settings.locator(":scope > summary").click();
  };
  const b = (name, owner = page) => owner.getByRole("button", { name, exact: true });
  const check = (v, label) => {
    if (!v) throw Error(label);
  };
  const desk = page.getByRole("dialog", { name: "编辑法则" }),
    pack = page.getByRole("dialog", { name: "跨岛玩法包" });
  const submit = b("确认法则", desk),
    input = desk.getByLabel("法则短句"),
    cancel = b("取消", desk);
  const open = b("编辑照明和冷藏法则");
  const play = async (text) => {
    await input.fill(text);
    await b("预览法则", desk).press("Enter");
  };
  const rows = desk.locator(".law-outlook tbody");
  const forward = async () => {
    await b("未来 30 分钟", desk).click();
    await desk.locator("caption").filter({ hasText: "19:30" }).waitFor({ timeout: 4500 });
    return rows.innerText();
  };
  const count = () => desk.locator(".active-relation").count();
  const checkView = async () => {
    check(await desk.evaluate((d) => d.scrollWidth <= d.clientWidth + 1), "preview wider than dialog");
    await submit.scrollIntoViewIfNeeded();
    check(
      await submit.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.bottom <= innerHeight + 1 &&
          el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        );
      }),
      "confirmation not reachable",
    );
  };
  const errors = [],
    outbound = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url().startsWith("http") && !r.url().startsWith(u)) outbound.push(r.url().split("/")[2]);
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(u + "?profile=ui-rules-" + Date.now() + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor();
  await b("暂停").click();
  await b("法则").click();
  await advanced();
  await page.getByRole("button", { name: /^跨岛玩法包/ }).click();
  await b("新建示范岛 · 星灯港").click();
  await page.getByText("星灯港", { exact: true }).first().waitFor();
  if (await pack.isVisible()) await page.keyboard.press("Escape");
  await advanced();
  await open.press("Enter");
  check((await count()) === 2, "initial laws");
  await play("优先冷藏，再改动小屋");
  check(!(await submit.count()), "partial parse");
  await play("优先级改为 8");
  check(!(await submit.count()), "ambiguous patch");
  check(!/command\d+|basket\.chilled|guide\.lit/.test(await desk.innerText()),"raw decision target");
  await desk.getByRole("button", { name: /菇篮.*冷藏/ }).click();
  check(
    (await desk.innerText()).includes("与现有法则相同") && !(await submit.count()),
    "no-op submitted",
  );
  await cancel.click();
  await play("优先冷藏");
  check((await desk.innerText()).includes("电先给了星灯"), "missing effective priority");
  await forward();
  await b("试用优先级 10 再预演", desk).press("Enter");
  await desk.getByText(/鲜度高 27 个百分点/).waitFor({ timeout: 4500 });
  check((await rows.innerText()).includes("尚未到家"), "a missing arrival is not a zero");
  await b("继续改写", desk).click();
  check((await input.inputValue()).endsWith("优先级 10"), "draft priority");
  let example;
  for (const [width, height] of [
    [1440, 900],
    [844, 390],
    [390, 844],
    [320, 520],
  ]) {
    await page.setViewportSize({ width, height });
    await play("Keep food cold until 19:04, priority 10.");
    example = await forward();
    check(
      example.includes("73%") &&
        example.includes("74%") &&
        example.includes("19:27") &&
        example.includes("19:30"),
      "baseline and draft",
    );
    await checkView();
    await b("继续改写", desk).click();
  }
  await page.keyboard.press("Escape");
  await open.click();
  check((await input.inputValue()) === "" && (await count()) === 2, "stale draft");
  await b("手动设置", desk).click();
  const select = (name, value) => desk.getByRole("combobox", { name, exact: true }).selectOption(value);
  await select("作用目标", "basket.chilled");
  await select("触发条件", "always");
  await desk.getByRole("button", { name: /更多设置/ }).click();
  await select("优先级", "10");
  await select("生效期限", "clock");
  await desk.getByLabel("截止时间").fill("19:04");
  await b("预览法则", desk).click();
  check(example === (await forward()), "manual versus phrase");
  await submit.click();
  check((await count()) === 3, "confirm once");
  await b("撤销上次修改", desk).click();
  check((await count()) === 2, "undo");
  await page.setViewportSize({ width: 1440, height: 900 });
  await b("离线短句", desk).click();
  await play("优先冷藏到 19:04，优先级 10");
  await submit.click();
  await b("关闭法则编辑器").click();
  await b("我的世界").click();
  await b("俯视这座岛").click();
  const chart = page.getByRole("dialog", { name: "岛屿俯视图" });
  await chart.locator("select").selectOption("basket");
  check(
    (await chart.innerText()).includes("19:00") && (await chart.innerText()).includes("鲜度 100%"),
    "preview advanced time",
  );
  for (let i = 0; i < 30; i++) await b("走 1 分钟", chart).click();
  const actual = await chart.innerText();
  check(actual.includes("19:30") && actual.includes("鲜度 74%"), "confirmed result");
  check(!errors.length && !outbound.length, JSON.stringify({ errors, outbound }));
  return { viewports: 4, minute: "19:30", fresh: 74 };
}
