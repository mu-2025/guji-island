// Run with playwright-cli run-code --filename=scripts/check-targeting.js on a separate lite home page.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate lite test port.");
  const requests = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.url().startsWith(base)) return route.continue();
    if (request.url() !== "https://api.openai.com/v1/chat/completions") return route.abort();
    const message = request.postDataJSON().messages.at(-1).content;
    const world = JSON.parse(message.split("\n")[1]);
    const target = world.entities.find((e) => e.id === world.selected);
    requests.push({ name: target?.name, reply: !!world.replyTo });
    const content = '@@reply {"en":"Which color?","cn":"什么颜色？"}\n@@world\n[]';
    await route.fulfill({ json: { choices: [{ finish_reason: "stop", message: { content } }] } });
  });
  await page.addInitScript(() => {
    const profile = new URLSearchParams(location.search).get("profile");
    if (!/^ui-\d+$/.test(profile)) return;
    localStorage.setItem("guji-audio-" + profile, JSON.stringify({ muted: true }));
    navigator.permissions.query = async () => ({ state: "granted" });
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [{ 0: { transcript: "Name it Plum." }, isFinal: true }] });
      }
      stop() {
        this.onend();
      }
      abort() {}
    };
  });
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const target = page.locator(".target-name b");
  const input = page.locator(".compose textarea");
  const send = async (text) => {
    await input.fill(text);
    await button("发送").click();
  };
  await page.locator("canvas[data-painted=yes]").waitFor();
  await button("暂停").click();
  // The seeded garden can be mirrored. Pick a real mesh on the canvas in either case.
  const pick = async () => {
    for (const [x, y] of [
      [600, 395],
      [370, 260],
      [830, 260],
      [600, 420],
    ]) {
      await page.mouse.click(x, y);
      if (await target.isVisible()) return [x, y];
    }
    throw Error("Could not pick an object on the canvas");
  };
  const [x, y] = await pick();
  const drag = async (x, y) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 44, y - 18, { steps: 4 });
    await page.mouse.up();
  };
  if (await page.locator(".shelf,.lift-grip").count()) throw Error("Selection opened editor");
  await drag(x, y);
  await page.keyboard.down("Shift");
  await drag(x, y);
  await page.keyboard.up("Shift");
  if (await button("撤销").isEnabled()) throw Error("Accidental move in play mode");
  await button("编辑画布").click();
  const handle = page.locator(".lift-grip");
  await handle.waitFor();
  const box = await page.locator(".tag-name").boundingBox();
  await drag(box.x + box.width / 2, box.y + box.height / 2);
  if (!(await button("撤销").isEnabled())) throw Error("Edit did not move the object");
  await button("完成编辑").click();
  if (await handle.count()) throw Error("Height handle remained active");
  await page.mouse.click(90, 300);
  if (await target.count()) throw Error("Empty tap retained target");
  await pick();
  await send("Name it Peachy.");
  await target.filter({ hasText: "Peachy" }).waitFor();
  await button("用英语听写").click({ delay: 400 });
  await page.getByRole("radio", { name: "浏览器听写" }).check();
  await button("同意使用").click();
  const mic = await button("用英语听写").boundingBox();
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart", touchPoints: [{ x: mic.x + 15, y: mic.y + 15 }],
  });
  await page.locator(".voice-wave").waitFor();
  await page.mouse.click(90, 300);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await target.filter({ hasText: "Plum" }).waitFor();
  await button("AI 配置").click();
  await page.getByRole("button", { name: "OpenAI", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("[name=key]").fill("synthetic");
  await dialog.locator("[name=model]").fill("test-only");
  if (await dialog.getByRole("checkbox").count()) throw Error("Unexpected key settings checkbox");
  await button("保存并启用").click();
  await dialog.getByRole("button", { name: "OpenAI", exact: true, pressed: true }).waitFor();
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await send("Give it a scarf.");
  await button("回复").click();
  await send("Purple, please.");
  await button("回复").click();
  await page.mouse.click(90, 300);
  if (await page.locator(".reply-context,.command-target").count()) throw Error("Stale reply");
  if (requests.length !== 2 || requests.some((q, i) => q.name !== "Plum" || q.reply !== !!i))
    throw Error(JSON.stringify(requests));
  await button("万物").click();
  await page.locator(".entity-line .row").filter({ hasText: "Pip" }).first().click();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator(".shelf-body .values").scrollIntoViewIfNeeded();
  await button("对它下指令").click();
  if (!(await input.isVisible()) || !(await target.isVisible())) throw Error("Missing mobile input");
  await button("英语助手").click();
  await page.locator(".more-commands > summary").click();
  await page.getByText("Make it bigger.", { exact: true }).click();
  if ((await input.inputValue()) !== "Make it bigger.") throw Error("Missing targeted example");
  await button("发送").click();
  if (requests.length !== 2) throw Error("Local edit sent to provider");
  await button("取消选择").click();
  if (await target.count()) throw Error("Clear selection failed");
  return { requests, offline: true, drag: true };
}
