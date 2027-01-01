// Use an isolated local production build with a disposable browser profile.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(base)) throw Error("Use a local test port");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const check = (ok, label) => { if (!ok) throw Error(label); };
  await page.setViewportSize({ width: 382, height: 580 });
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  await page.locator("canvas[data-painted=yes]").waitFor();
  if (await b("暂停").isVisible()) await b("暂停").click();
  const close = b("收起侧栏");
  const full = await page.getByRole("textbox", { name: "创造指令或问题" }).count() > 0;
  await b("游玩指南").click();
  const read = async (id) => {
    const toggle = page.locator('[aria-controls="help-' + id + '-panel"]');
    if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
    return page.locator("#help-" + id + "-panel").innerText();
  };
  const start = await read("start");
  const phrase = await page.locator("#help-start-panel em").first().innerText();
  check(phrase === "Add a sky whale." && start.includes("输入 " + phrase) &&
    !start.includes("选句型补全"), "First instruction must work offline");
  if (!full) check(/英语助手.*灵感.*更多指令/.test(start), "Missing fallback for selected objects");
  check((await read("rules")).includes("法则 → 高级设置 → 基础生态"), "Wrong ecology entry");
  const ai = await read("ai");
  check(ai.includes("30 秒") && (!await b("AI 配置").count() || !ai.includes("120 秒")), "Dictation limit");
  check(ai.includes("对话听写") && ai.includes("创作指令") && ai.includes("联网"), "Ambiguous timeout");
  if (!full) check(ai.includes("普通发送不带历史对话") && ai.includes("引用"), "History scope");
  const film = await read("film");
  check(film.includes("补录这句") && film.includes("下载") && !film.includes("系统分享"), "Film controls");
  await close.click();
  await b("法则").click();
  await page.getByText("高级设置", { exact: true }).click();
  await page.getByRole("switch", { name: "风与天气" }).waitFor();
  await close.click();
  const input = page.locator(".compose textarea");
  const requests = [];
  page.on("request", (r) => { if (r.method() === "POST") requests.push(r.url()); });
  if (full) {
    await input.fill(phrase);
  } else {
    await b("英语助手").click();
    await page.locator(".example-fill").filter({ hasText: phrase }).click();
  }
  check(await input.inputValue() === phrase, "Example must only fill");
  await b("发送").click();
  await page.getByText("Meet our new sky whale!", { exact: true }).first().waitFor();
  await page.locator(".target-name b").filter({ hasText: "Sky whale" }).waitFor();
  check(requests.length === 0, "First creation must not call a service");
  if (!full) {
    await b("英语助手").click();
    await page.locator(".more-commands > summary").click();
    await page.locator(".more-commands button.row").filter({ hasText: phrase }).click();
    check(await input.inputValue() === phrase, "Selected object fallback");
    await input.fill("");
  }
  await b("展开对话").click();
  await page.getByRole("button", { name: /^回放创作 / }).first().click();
  await b("补录这句").waitFor();
  await b("返回对话").click();
  await b("收起对话").waitFor();
}
