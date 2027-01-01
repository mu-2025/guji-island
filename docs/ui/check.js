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
  check(await clear.isDisabled() && await b("撤销").isDisabled(), "Expected empty state");
  const sw = page.getByRole("switch", { name: "性能监测" });
  await sw.press("Space");
  check(await sw.isChecked(), "Space failed");
  await sw.press("Enter");
  check(!(await sw.isChecked()), "Enter failed");
  await save.click();
  await clear.click();
  const waitForFocus = async (control) =>
    page.waitForFunction((el) => document.activeElement === el, await control.elementHandle());
  await page.keyboard.press("Escape");
  await waitForFocus(clear);
  check(await focused(clear) && await clear.isEnabled(), "Escape lost the sample");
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
  await b("重置样例").click();
}
