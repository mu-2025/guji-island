// Open /docs/ui/memory-controls/ on the local Vite server, then run with
// playwright-cli run-code --filename=docs/ui/memory-controls/check.js
async (page) => {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/docs\/ui\/memory-controls\/$/.test(page.url()))
    throw Error("Open the local memory controls preview first.");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const cards = page.getByRole("article");
  const check = (result, message) => {
    if (!result) throw Error(message);
  };
  async function expectCards(...texts) {
    const rows = await cards.allTextContents();
    check(rows.length === texts.length && texts.every((s, i) => rows[i].includes(s)), "Expected " + texts);
  }
  async function focused(target) {
    check(await target.evaluate((el) => el === document.activeElement), "Lost keyboard focus");
  }

  await page.getByRole("heading", { name: "咕叽记住的事" }).waitFor({ timeout: 4000 });
  await button("重置样例").click();
  const purple = "屋顶喜欢紫色", blue = "屋顶喜欢蓝色", sunset = "下次一起看日落";
  await expectCards(purple, sunset);
  await expectCards("小岛 A · 第 1 天 · 玩家说过", "小岛 A · 第 2 天 · 对话确认");
  const original = await cards.last().innerText();
  const edit = button("更正颜色");
  const chooseBlue = async () => {
    await edit.press("Enter");
    await dialog.getByRole("radio", { name: "蓝色" }).check();
  };
  await chooseBlue();
  await button("取消").click();
  await focused(edit);
  await expectCards(purple, sunset);
  await edit.press("Enter");
  check(await button("确认更正").isDisabled(), "Unchanged preference can be committed");
  await dialog.getByRole("radio", { name: "紫色" }).press("ArrowRight");
  await button("确认更正").press("Enter");
  await focused(edit);
  await expectCards(blue, sunset);
  check((await cards.last().innerText()) === original, "Correcting a preference changed the plan");

  const remove = button("删除约定");
  await remove.press("Space");
  await page.keyboard.press("Escape");
  await focused(remove);
  await expectCards(blue, sunset);
  await button("暂停记忆").press("Enter");
  await expectCards(blue, sunset);
  check(await edit.isDisabled(), "Editing available while paused");
  await button("恢复记忆").press("Space");
  check(await edit.isEnabled(), "Editing still disabled after resuming");
  await expectCards(blue, sunset);

  await button("删除失败").click();
  await remove.click();
  await button("取消").click();
  await expectCards(purple, sunset);
  await remove.click();
  await button("确认删除").click();
  await dialog.getByRole("alert").waitFor();
  await expectCards(purple, sunset);
  await button("重试删除").click();
  await expectCards(purple);
  await button("删除偏好").click();
  await button("确认删除").click();
  await expectCards();
  await page.getByText("还没有记住的事").waitFor();

  await button("来源未知").click();
  await expectCards("来源未知", sunset);
  await button("长文本").click();
  check((await cards.last().innerText()).length > 100, "Missing long plan");
  await remove.click();
  await button("取消").click();
  await expectCards(purple, sunset);
  await button("空列表").click();
  await expectCards();
  await button("删除失败").click();
  await button("删除偏好").click();
  await button("确认删除").click();
  await dialog.getByRole("alert").waitFor();
  await button("取消").click();
  await expectCards(purple, sunset);

  await button("已暂停").click();
  check(await edit.isDisabled(), "Expected paused sample");
  await remove.click();
  await button("确认删除").click();
  await expectCards(purple);
  check(await edit.isDisabled(), "Removing an item resumed memory");
  await button("重置样例").click();
  await expectCards(purple, sunset);
  check(await edit.isEnabled(), "Reset left the sample paused");
}
