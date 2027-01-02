// Run with Playwright on a disposable lite build. No real microphone or model.
async (page) => {
  const root = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(root))
    throw Error("An isolated lite build is required");
  const test = await page.context().newPage();
  const profile = root + "?profile=ui-laws-" + Date.now(),
    provider = "https://rule.invalid/v1/chat/completions";
  const errors = [],
    calls = [],
    leaks = [];
  const check = (yes, why) => {
    if (!yes) throw Error(why);
  };
  const b = (name, owner = test) => owner.getByRole("button", { name, exact: true });
  const form = test.locator(".write-law"),
    field = form.getByRole("textbox"),
    card = test.locator(".saved-rule");
  const send = () => b("同意并请 AI 理解", form).click();
  const stage = async (line) => {
    await field.fill(line);
    await b("看看法则", form).click();
  };
  const approve = async () => b("记下法则", form).click();
  let behavior = "valid",
    release;
  try {
    test.setDefaultTimeout(9000);
    test.on("pageerror", (e) => errors.push(e.message));
    await test.addInitScript(() => {
      window.SpeechRecognition = class {
        start() {
          window.testSpeechCount = (window.testSpeechCount || 0) + 1;
        }
        stop() {
          this.onresult({ results: [{ isFinal: true, 0: { transcript: "下雨时，点亮星灯" } }] });
          this.onend();
        }
        abort() {}
      };
    });
    await test.route("**/*", async (route) => {
      const r = route.request();
      if (r.url().startsWith(root) && r.method() === "GET") return route.continue();
      if (r.url() !== provider || r.method() !== "POST") {
        leaks.push(r.method());
        return route.abort();
      }
      const body = r.postDataJSON();
      const input = JSON.parse(body.messages[1].content);
      const keys = Object.keys(input).sort().join(",");
      if (
        (behavior === "edit"
          ? keys !== "conditions,edit,effects,now,rules,text" ||
            input.edit !== true ||
            input.rules.length !== 1
          : keys !== "conditions,effects,now,rules,text") ||
        /archive|outsideShelter|guide\.lit|basket|command\d|token|audio|history|recording|source|worldId|synthetic-key/.test(
          JSON.stringify(input),
        )
      )
        leaks.push("extra context");
      calls.push(input.text);
      const when = input.conditions.indexOf("天黑且小橙还在外面") + 1;
      const effect = input.effects.indexOf("点亮星灯") + 1;
      const reply =
        behavior === "invalid"
          ? { op: "add", effect, when, code: "denied" }
          : behavior === "badref"
            ? { op: "add", effect: 99999, when }
            : behavior === "ask"
              ? { op: "ask", need: "target" }
              : behavior === "edit"
                ? { op: "edit", rule: 1, patch: { priority: 8 } }
                : { op: "add", effect, when, priority: 10, duration: { kind: "clock", time: "19:20" } };
      if (behavior === "wait") await new Promise((done) => (release = done));
      await route
        .fulfill({
          json: { choices: [{ finish_reason: "stop", message: { content: JSON.stringify(reply) } }] },
        })
        .catch(() => {});
    });
    await test.goto(profile);
    await b("AI 配置").click();
    await b("自定义服务商").click();
    await test.locator("[name=endpoint]").fill("https://rule.invalid/v1");
    await test.locator("[name=key]").fill("synthetic-key");
    await test.locator("[name=model]").fill("test-model");
    await b("保存并启用").click();
    await b("rule.invalid").waitFor();
    await b("关闭", test.getByRole("dialog")).click();
    await test.goto(profile + "#play");
    await test.locator("canvas[data-painted=yes]").waitFor({ timeout: 15000 });
    if (await b("暂停").count()) await b("暂停").click();
    await b("法则").click();
    const advanced = test.locator(".law-advanced");
    await advanced.locator(":scope > summary").click();
    await test.getByRole("button", { name: /^跨岛玩法包/ }).click();
    await b("新建示范岛 · 星灯港").click();
    await test.getByText("星灯港", { exact: true }).first().waitFor();
    if (await test.getByRole("dialog", { name: "跨岛玩法包" }).isVisible())
      await test.keyboard.press("Escape");
    await card.first().waitFor();
    check(
      (await card.count()) === 2 && !(await advanced.evaluate((d) => d.open)),
      "panel must start with just the rules",
    );
    const forbid = /\.lit|\.chilled|\.outsideShelter|sky\.|command\d|\beq\b|\bgte\b|\btrue\b/;
    check(!forbid.test(await test.locator(".shelf-body").innerText()), "unreadable facts");
    await b("说出法则", form).click();
    check(!(await test.evaluate(() => window.testSpeechCount)), "speech started without consent");
    await b("开始听写", form).click();
    await b("结束听写", form).click();
    check(
      (await field.inputValue()).includes("下雨") && calls.length === 0 && (await card.count()) === 2,
      "speech acted automatically",
    );
    check((await test.evaluate(() => window.testSpeechCount)) === 1, "one spoken draft");
    await b("看看法则", form).click();
    await b("再改改", form).click();
    await stage("下雨时，点亮星灯");
    await approve();
    check((await card.count()) === 3 && !calls.length, "offline syntax or double commit");
    const sentence = "小橙摸黑还在外头的话，先照一照路，到晚上七点二十为止";
    await stage(sentence);
    await b("返回", form).click();
    check(calls.length === 0 && (await card.count()) === 3, "permission sent input");
    for (const mode of ["invalid", "badref", "ask", "wait", "valid"]) {
      behavior = mode;
      await stage(sentence);
      const waiting = mode === "wait" ? test.waitForRequest(provider) : null;
      await send();
      if (mode === "wait") {
        await waiting;
        await b("取消请求", form).click();
        release?.();
        await test.waitForTimeout(200);
      } else if (mode === "valid") {
        await b("记下法则", form).waitFor();
        const line = await form.innerText();
        check(
          line.includes("小橙") && line.includes("19:20") && line.includes("星灯") && !forbid.test(line),
          "unverified summary",
        );
      } else await form.getByText(mode === "ask" ? /你想让哪个物体/ : /没拿到可以执行/).waitFor();
      check((await card.count()) === 3, "changed before consent");
    }
    await approve();
    check((await card.count()) === 4, "real commit missing");
    await card.first().locator("summary").click();
    check(!forbid.test(await card.first().innerText()), "hidden identifiers");
    await b("移除关系", card.first()).click();
    await b("取消", card.first()).click();
    check((await card.count()) === 4, "cancelled removal");
    await b("改这条法则", card.first()).click();
    await form.locator(".editing-law").waitFor();
    behavior = "edit";
    await stage("把第一条灯的优先级调到八");
    await send();
    await b("确认修改", form).click();
    check((await card.count()) === 4, "patch created a duplicate");
    check(!(await form.locator(".editing-law").count()), "edit stayed selected");
    await b("改这条法则", card.first()).click();
    await stage("改到 19:11");
    await b("确认修改", form).click();
    check((await card.first().innerText()).includes("19:11"), "wrong rule updated");
    await test.reload();
    await test.locator("canvas[data-painted=yes]").waitFor({ timeout: 15000 });
    await b("法则").click();
    await card.first().waitFor();
    check(
      (await card.count()) === 4 && (await card.first().innerText()).includes("19:11"),
      "rule update lost on reload",
    );
    // Export the confirmed world and reload a distinct copy without a model request.
    await b("我的世界").click();
    await test.locator(".world-backup > summary").click();
    const pending = test.waitForEvent("download");
    await b("导出", test.locator(".world-backup")).click();
    const copy = await pending;
    await test.locator(".world-backup input[type=file]").setInputFiles(await copy.path());
    await test.getByText(/副本已打开/).waitFor();
    await b("法则").click();
    await card.first().waitFor();
    check(
      (await card.count()) === 4 && (await card.first().innerText()).includes("19:11"),
      "rule update lost on import",
    );
    check(
      calls.length === 6 && !errors.length && !leaks.length,
      JSON.stringify({ errors, leaks, count: calls.length }),
    );
    return { speech: 1, proposals: calls.length, visible: await card.count(), errors, leaks };
  } finally {
    release?.();
    await test.close();
  }
}
