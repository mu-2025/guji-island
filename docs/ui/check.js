// Run on the offline export or the local /docs/ui/ preview.
async (page) => {
  const url = new URL(page.url());
  if (url.protocol !== "file:" && !(url.hostname === "127.0.0.1" && url.port && url.port !== "4397"
      && url.pathname === "/docs/ui/")) throw Error("Open an isolated component preview");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const focused = (control) => control.evaluate((el) => document.activeElement === el);
  const clear = b("清空示例书签"), save = b("保存此刻");
  await b("重置样例").click();
  check(await b("法则").isVisible(), "Missing real toolbar");
  await b("法则").press("Enter");
  check(await b("法则").getAttribute("aria-pressed") === "true", "Missing pressed state");
  await b("编辑画布").click();
  await b("完成编辑").click();
  check(await clear.isDisabled() && await b("撤销").isDisabled(), "Expected empty state");
  const sw = page.getByRole("switch", { name: "性能监测" });
  const switches = page.getByRole("switch");
  const checkSkin = async (skin) => {
    const list = await switches.evaluateAll((els) => els.map((el) => el.dataset.skin));
    check(list.length >= 4 && list.every((value) => value === skin), "Wrong switch skin: " + skin);
    check(await b("法则").getAttribute("data-skin") === skin, "Unchanged toolbar skin");
    check(await page.getByRole("switch", { name: "对象已移除" }).isDisabled(), "Disabled state lost");
  };
  await checkSkin("companion");
  await sw.press("Space");
  check(await sw.isChecked(), "Space failed");
  await b("经典原版").click();
  await checkSkin("classic");
  check(await sw.isChecked() && await clear.isDisabled(), "Changing skins changed sample data");
  await b("小岛伙伴").press("Enter");
  await checkSkin("companion");
  check(await sw.isChecked(), "Companion reset the preference");
  await sw.press("Enter");
  check(!(await sw.isChecked()), "Enter failed");
  await save.click();
  await b("撤销").press("Enter");
  check(await focused(save) && (await page.locator("output").innerText()).includes("撤销"), "Stale undo state");
  await save.click();
  await clear.click();
  const waitForFocus = async (control) =>
    page.waitForFunction((el) => document.activeElement === el, await control.elementHandle());
  const remove = b("确认清空");
  await remove.dispatchEvent("pointerdown", { pointerType: "touch", isPrimary: true });
  await page.waitForTimeout(650);
  await remove.dispatchEvent("pointerup", { pointerType: "touch", isPrimary: true });
  await remove.dispatchEvent("click", { detail: 1 });
  check(await remove.isEnabled(), "Holding the action submitted deletion");
  const cancelBtn = b("取消");
  await cancelBtn.dispatchEvent("pointerdown", { pointerType: "touch", isPrimary: true });
  await page.waitForTimeout(650);
  await cancelBtn.dispatchEvent("pointerup", { pointerType: "touch", isPrimary: true });
  await cancelBtn.dispatchEvent("click", { detail: 1 });
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await waitForFocus(clear);
  await clear.click();
  await page.getByRole("dialog").evaluate((el) => el.close());
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await clear.click();
  check(await page.getByRole("dialog").isVisible(), "Native close must allow reopening");
  await page.keyboard.press("Escape");
  await waitForFocus(clear);
  check(await focused(clear) && await clear.isEnabled(), "Escape lost the sample");
  const initial = page.viewportSize();
  await b("经典原版").click();
  await page.setViewportSize({ width: 382, height: 580 });
  await b("首次失败").click();
  await b("长文案").click();
  await clear.click();
  check(await page.getByRole("dialog").getAttribute("data-skin") === "classic", "Wrong portal skin");
  await page.setViewportSize({ width: 594, height: 368 });
  await b("确认清空").click();
  await page.getByRole("alert").waitFor();
  await page.keyboard.press("Escape");
  await waitForFocus(clear);
  check(await clear.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.top >= 5 && r.bottom <= innerHeight - 5 &&
      el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), "Invisible cancel focus");
  if (initial) await page.setViewportSize(initial);
  await b("小岛伙伴").click();
  await b("长文案").click();
  await b("首次失败").click();
  await b("长文案").click();
  await clear.click();
  const detail = page.getByRole("dialog").locator(".repair-content");
  await detail.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  for (const name of ["取消", "确认清空"]) {
    check(await b(name).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth
        && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), "Unreachable action");
  }
  await b("取消").click();
  await waitForFocus(clear);
  check(await focused(clear) && await clear.isEnabled(), "Cancel lost the sample");
  await clear.press("Enter");
  await b("确认清空").evaluate((el) => { el.click(); el.click(); });
  check(await b("处理中…").isDisabled() && await b("取消").isDisabled(), "Pending actions enabled");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").getByRole("alert").waitFor();
  check(await focused(b("取消")), "Lost retry focus");
  await b("确认清空").press("Enter");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await waitForFocus(save);
  check(await clear.isDisabled() && await focused(save), "Missing reset focus");
  await page.getByText("成功清空 1 次", { exact: true }).waitFor();
  await b("经典原版").click();
  await b("重置样例").click();
  await checkSkin("companion");
}
