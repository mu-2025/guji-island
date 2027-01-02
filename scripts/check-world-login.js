// Playwright, opt-in Lite build on a loopback port and a disposable profile.
// Synthetic transport only. No real email, OTP, player data or cloud writes.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(base)) throw Error("Use an isolated local build");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const check = (ok, label) => {
    if (!ok) throw Error(label);
  };
  const me = { userId: "example", email: "island@example.test" };
  let signedIn = false,
    sends = 0,
    writes = 0,
    held,
    failed = false;
  await page.route(base + "api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const reply = (status, json = {}) => route.fulfill({ status, json });
    if (path === "/api/saas/v1/me") return failed ? reply(503) : signedIn ? reply(200, me) : reply(401);
    if (path === "/api/auth/email-otp/send-verification-otp") {
      sends++;
      if (sends === 1)
        return new Promise((resolve) => {
          held = () => resolve(reply(200));
        });
      if (sends === 2) return reply(403);
      return reply(200);
    }
    if (path === "/api/auth/sign-in/email-otp") {
      if (request.postDataJSON().otp !== "123456") return reply(400);
      signedIn = true;
      return reply(200);
    }
    if (path === "/api/auth/sign-out") {
      signedIn = false;
      return reply(200);
    }
    if (request.method() !== "GET") writes++;
    return reply(404);
  });
  await page.reload();
  await button("进入小岛").waitFor();
  check(!(await page.getByRole("button", { name: /登录|注册/ }).count()), "Home exposed sign-in");
  await button("进入小岛").click();
  await page.locator("canvas[data-painted]").waitFor();
  await button("暂停").click();
  check(!sends && !(await page.locator("dialog[open]").count()), "Unsolicited prompt");
  const url = page.url();
  const dialog = page.getByRole("dialog");
  await button("我的世界").click();
  const login = button("登录 / 注册");
  await page.getByText("未登录", { exact: true }).waitFor();
  await login.press("Enter");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  check(await login.evaluate((el) => el === document.activeElement), "Focus did not return to login");
  await login.click();
  const address = dialog.getByLabel("邮箱地址");
  await address.fill(me.email);
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [320, 568],
    [844, 390],
    [594, 368],
    [834, 1194],
    [1366, 850],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(220);
    check((await address.inputValue()) === me.email, "Draft lost on resize");
    check(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "Horizontal overflow");
    check(
      await dialog.getByRole("button", { name: "关闭" }).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
      "Close not reachable",
    );
  }
  await button("发送验证码").click();
  await page.getByText("请稍候…").waitFor();
  await dialog.getByRole("button", { name: "关闭" }).click();
  await dialog.waitFor({ state: "hidden" });
  check(!!held, "Expected intercepted send");
  held();
  await login.click();
  await address.fill(me.email);
  await button("发送验证码").click();
  await dialog.getByRole("alert").waitFor();
  await button("发送验证码").click();
  const otp = dialog.getByLabel("邮箱验证码");
  await otp.fill("000000");
  const submit = dialog.getByRole("button", { name: "登录 / 注册" });
  await submit.click();
  await dialog.getByText(/验证码有误/).waitFor();
  await page.mouse.click(4, 4);
  await dialog.waitFor({ state: "hidden" });
  await login.click();
  check((await otp.inputValue()) === "", "OTP retained on dismissal");
  await otp.fill("123456");
  await submit.click();
  await button("同步这座岛").click();
  await button("取消").click();
  check(!writes && sends === 3 && page.url() === url, "Unexpected upload, resend or navigation");
  await button("退出登录").click();
  await page.getByText("未登录", { exact: true }).waitFor();
  failed = true;
  await button("收起侧栏").click();
  await button("我的世界").click();
  await page.getByText("离线模式").waitFor();
  failed = false;
  await button("重新连接").click();
  await page.getByText("未登录", { exact: true }).waitFor();
  await button("世界备份").click();
  await button("导出").waitFor();
  check(page.url() === url && !writes && !(await dialog.count()), "Unexpected automatic prompt");
};
