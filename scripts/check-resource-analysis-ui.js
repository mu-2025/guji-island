// Run with playwright-cli on an isolated game build. All service replies below are synthetic.
async (page) => {
  const root = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(root)) throw Error("Use an isolated local build.");
  const b = (name, p = page) => p.getByRole("button", { name, exact: true });
  const check = (yes, why) => {
    if (!yes) throw Error(why);
  };
  const sheet = page.getByRole("dialog", { name: "资源分析", exact: true });
  const card = page.locator("section.island-goal");
  const goal = page.getByRole("dialog", { name: "给小岛定目标" });
  const send = b("同意并分析一次", sheet);
  const errors = [],
    outbound = [],
    queries = [];
  const capture = (e) => errors.push(e.message);
  const monitor = (req) => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(root)) outbound.push(req.method());
  };
  const api = root + "api/world-insights/v1";
  let behavior = "reply",
    release;
  const mock = async (route) => {
    const req = route.request();
    const q = req.postDataJSON(),
      w = q.observation;
    queries.push(q);
    if (behavior === "wait") await new Promise((done) => (release = done));
    if (behavior === "offline") {
      await route.fulfill({ status: 503, body: "" });
      return;
    }
    const { worldRef, branchRef, revision, minute, serial, metric, unit, samples, evidence } = w;
    const gap = { kind: "insufficient", code: "unknown", evidence: [] };
    const result = {
      version: 1,
      kind: "analysis",
      requestId: q.requestId,
      asOf: {
        worldRef,
        branchRef,
        revision,
        minute,
        serial,
        through: evidence.through,
        deadline: q.deadline,
        horizon: q.horizon,
      },
      facts: {
        kind: "observation",
        metric,
        unit,
        from: samples[0].minute,
        before: samples[0].value,
        value: samples.at(-1).value,
      },
      explanation: gap,
      prediction: gap,
      suggestion: { kind: "suggestion", text: "Example." },
    };
    if (behavior === "wrong") result.asOf.serial++;
    await route.fulfill({ json: result }).catch(() => {});
  };
  page.on("pageerror", capture);
  page.on("request", monitor);
  await page.route(api, mock);
  const resize = (width, height) => page.setViewportSize({ width, height });
  const open = async () => {
    await b("资源分析", card).click();
    await sheet.waitFor();
  };
  const close = async () => {
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
  };
  const step = async (n, value) => {
    await b("走 " + n + " 分钟", sheet).click();
    await sheet.getByText(value, { exact: true }).waitFor();
  };
  const fits = async () => {
    check(
      await sheet.evaluate(
        (d) =>
          d.scrollWidth <= d.clientWidth + 1 &&
          d.getBoundingClientRect().top >= 0 &&
          d.getBoundingClientRect().bottom <= innerHeight + 1,
      ),
      "dialog overflow",
    );
    const last = sheet.getByRole("button").last();
    await last.scrollIntoViewIfNeeded();
    check(
      await last.evaluate((el) => {
        const node = el.getBoundingClientRect();
        const hit = document.elementFromPoint(node.left + node.width / 2, node.top + node.height / 2);
        return !!hit && el.contains(hit);
      }),
      "last action not reachable",
    );
  };
  try {
    await resize(1440, 900);
    await page.goto(root + "?profile=ui-reads-" + Date.now() + "#play");
    await page.locator("canvas[data-painted=yes]").waitFor();
    await b("法则").click();
    await page.getByRole("button", { name: /^跨岛玩法包/ }).click();
    await b("新建示范岛 · 星灯港").click();
    await page.getByText("星灯港", { exact: true }).first().waitFor();
    if (await page.getByRole("dialog", { name: "跨岛玩法包" }).isVisible())
      await page.keyboard.press("Escape");
    await b("给小岛定目标").click();
    await b("10 分钟", goal).click();
    await goal.getByLabel("菇篮 · 鲜度目标值").fill("94");
    await b("保存起点和目标", goal).click();
    await open();
    await step(3, "97%");
    check((await sheet.innerText()).includes("让位给星灯"), "missing receipt");
    const optional = await send.isVisible();
    check(queries.length === 0, "sent without consent");
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [360, 640],
      [320, 568],
      [844, 390],
    ]) {
      await resize(width, height);
      await fits();
      await sheet.locator("summary").click();
      await fits();
      check(!(await sheet.locator(".resource-record ol").innerText()).includes("guide.lit"), "raw port");
      check((await sheet.locator(".resource-record li").count()) > 1, "no events");
      await sheet.locator("summary").click();
    }
    await resize(1440, 900);
    if (optional) {
      const retry = b("同意并重新分析", sheet);
      behavior = "offline";
      await send.click();
      await retry.waitFor();
      behavior = "wrong";
      await retry.click();
      await retry.waitFor();
      check(!(await sheet.locator(".resource-answer").count()), "wrong response displayed");
      behavior = "wait";
      const pending = page.waitForRequest(api);
      await retry.click();
      await pending;
      await b("停止等待", sheet).click();
      await sheet.getByText(/已停止等待/).waitFor();
      release?.();
      behavior = "reply";
      await send.click();
      await sheet.getByText(/记录不足/).waitFor();
      check(queries.length === 4, "retry count");
      check(new Set(queries.map((q) => q.requestId)).size === 4, "request reused");
      for (const q of queries) {
        check(
          Object.keys(q).sort().join() === "deadline,horizon,observation,requestId,version",
          "extra data",
        );
        check(q.deadline === 1150 && q.horizon === 7 && q.observation.samples.length === 4, "time");
        check(
          !/basket|星灯|菇篮|小橙|archive|goal|name|minimum|recording|script/.test(JSON.stringify(q)),
          "unnecessary data",
        );
      }
      await step(1, "96%");
      await sheet.getByText(/上次分析已过期/).waitFor();
      check(!(await sheet.locator(".resource-answer").count()), "stale result");
    } else await step(1, "96%");
    await close();
    check(await b("资源分析", card).evaluate((e) => document.activeElement === e), "focus not restored");
    await open();
    check(!(await sheet.locator("svg[role=img]").count()), "reopened with old samples");
    await step(3, "93%");
    await b("去预演照明和冷藏法则", sheet).click();
    await page.getByRole("dialog", { name: "编辑法则" }).waitFor();
    await b("关闭法则编辑器").click();
    await open();
    await step(3, "90%");
    await b("已到目标时刻，查看结果", sheet).click();
    await card.getByText("未全部达成", { exact: true }).waitFor();
    check((await card.innerText()).includes("19:10"), "missed deadline");
    await b("万物").click();
    await page.locator("button.row").filter({ hasText: "菇篮" }).first().click();
    const detail = page.locator("details.object-observation");
    await detail.locator("summary").first().click();
    await b("资源分析", detail).click();
    await sheet.getByLabel("观察哪项资源").selectOption({ label: "菇篮 · 食物" });
    await sheet.getByText("1 份", { exact: true }).waitFor();
    await step(1, "1 份");
    await close();
    check(queries.length === (optional ? 4 : 0), "reused consent");
    check(!errors.length && !outbound.length, "unexpected error or remote access");
    return { optional, requests: queries.length, viewports: 5, actual: 90, errors, outbound };
  } finally {
    release?.();
    page.off("pageerror", capture);
    page.off("request", monitor);
    await page.unroute(api, mock);
  }
}
