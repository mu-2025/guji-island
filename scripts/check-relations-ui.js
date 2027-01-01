// Exercise a standalone synthetic night on a disposable local port.
async (page) => {
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/night\.html$/.test(page.url()))
    throw Error("Use a separate port with the synthetic night page.");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog", { name: "编辑法则" });
  const check = (ok, name) => {
    if (!ok) throw Error(name);
  };
  const select = (name, value) => dialog.getByRole("combobox", { name, exact: true }).selectOption(value);
  const see = async (text) => check((await dialog.innerText()).includes(text), "Missing " + text);
  const preview = async (raw) => {
    await b("离线短句").click();
    await page.getByLabel("法则短句").fill(raw);
    await b("预览法则").click();
  };
  await page.reload();
  await b("编辑法则").press("Enter");
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [844, 390],
    [390, 844],
    [360, 640],
    [320, 520],
  ]) {
    await page.setViewportSize({ width, height });
    await select("作用目标", "catch.chilled");
    await select("触发条件", "always");
    await select("以下情况除外", "nightOutside");
    await select("生效期限", "clock");
    await b("预览法则").click();
    await see("天黑且有人在外");
    await see("19:09");
    await b("确认法则").scrollIntoViewIfNeeded();
    check(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1), "width " + width);
    check(
      await b("确认法则").evaluate((e) => {
        const r = e.getBoundingClientRect();
        return (
          r.bottom <= innerHeight + 1 &&
          e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        );
      }),
      "access " + width,
    );
    await b("取消").press("Space");
    await see("现有法则 · 0");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await preview("Keep food cold unless someone is outside after dark.");
  await b("确认法则").click();
  await see("现有法则 · 1");
  await preview("Only for the next two nights.");
  await see("仅夜间");
  await b("确认法则").click();
  await b("修改").click();
  await dialog.getByLabel("截止时间").fill("19:09");
  await b("预览法则").click();
  await b("确认法则").click();
  await preview("改到 19:06");
  await see("19:09");
  await see("19:06");
  check((await dialog.locator("[data-changed=true]").count()) === 1, "more than one clause changed");
  await b("确认法则").click();
  await b("撤销上次修改").click();
  await see("19:09");
  await b("停用").click();
  await b("确认法则").click();
  await see("已停用");
  await b("启用").click();
  await b("确认法则").click();
  await preview("暂停冷藏");
  await see("同时触发时");
  check(!(await dialog.innerText()).includes("command1"),"internal conflict id");
  await b("确认法则").click();
  await preview("改到 19:06");
  await see("多个匹配项");
  check(!(await b("确认法则").count()), "ambiguous confirmation");
  const named = dialog.getByRole("button", {name:/停止冷藏/});
  check(await named.count()===1 && !/command\d+|\.chilled/.test(await dialog.innerText()),"unreadable selection");
  await named.click();
  await see("停止冷藏");
  await see("19:06");
  check((await dialog.locator("[data-changed=true]").count())===1,"wrong target");
  await b("确认法则").click();
  await preview("请给我无限电力");
  await see("还不能完整表达");
  await page.keyboard.press("Escape");
  check((await page.locator(".night-book details").count()) === 0, "editor advanced clock");
  await b("走 1 分钟").click();
  const text = await page.locator(".night-book").innerText();
  check(text.includes("例外成立") && text.includes("已暂停用电"), "rule status in bill");
  await b("记录").click();
  await b("保存本轮").click();
  await page.reload();
  await b("记录").click();
  await b("读取本轮").click();
  await b("确认读取").click();
  check((await page.locator(".night-book").innerText()) === text, "offline restore");
  await b("编辑法则").click();
  await see("现有法则 · 2");
  await b("关闭法则编辑器").click();
  return { viewports: 6, confirmed: 2 };
}
