// Run on a local lite home page with playwright-cli run-code. No live provider.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Open the lite home page on a separate test port.");
  const calls = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const intro = '@@reply {"en":"Here it is!","cn":"做好了"}\n';
  const mesh =
    "const m=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());root.add(m);";
  const broken = mesh + "m.position.x=NaN;";
  const valid = mesh + "return t=>{m.rotation.y=t}";
  const answer = (kind, source, fix = false) =>
    intro +
    "@@asset " +
    JSON.stringify({ kind, title: "积木", en: "Block", role: "object", radius: 0.3, height: 1 }) +
    "\n" +
    source +
    "\n@@world\n" +
    JSON.stringify(fix ? [] : [{ op: "create", kind }]);
  const answers = [
    answer("boxOne", broken),
    answer("boxOne", valid, true),
    answer("boxTwo", broken),
    answer("boxTwo", mesh + "return t=>{if(t>0)throw Error('failed animation')}", true),
    answer("boxThree", broken),
    answer("boxThree", valid, true),
    answer("boxFour", mesh + "return t=>{if(t>1.8 && t<2.9)throw Error('live pose')}"),
    answer("boxFour", valid, true),
  ];
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url === "https://api.openai.com/v1/chat/completions") {
      const payload = route.request().postDataJSON();
      calls.push(payload.messages.at(-1).content);
      const content = answers.shift();
      if (calls.length % 2 === 0) await page.waitForTimeout(700);
      return route.fulfill({ json: { choices: [{ finish_reason: "stop", message: { content } }] } });
    }
    if (url.startsWith(base) || url.startsWith("blob:") || url.startsWith("data:"))
      return route.continue();
    return route.abort();
  });
  await page.addInitScript(() => {
    const profile = new URLSearchParams(location.search).get("profile");
    if (/^ui-\d+$/.test(profile))
      localStorage.setItem("guji-audio-" + profile, JSON.stringify({ muted: true }));
  });
  await page.goto(base + "?profile=ui-" + Date.now() + "#play");
  const b = (name) => page.getByRole("button", { name, exact: true });
  await b("暂停").click();
  await b("AI 配置").click();
  await page.getByRole("button", { name: "OpenAI", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("[name=key]").fill("synthetic");
  await dialog.locator("[name=model]").fill("test-only");
  if (await dialog.getByRole("checkbox").count()) throw Error("Unexpected key settings checkbox");
  if (await dialog.locator(".ai-form details").count()) throw Error("Unexpected API details");
  for (const [width, height] of [
    [844, 390],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await dialog.getByText(/密钥仅保存在当前浏览器/).scrollIntoViewIfNeeded();
    await b("保存并启用").scrollIntoViewIfNeeded();
    if (await dialog.evaluate((el) => el.scrollWidth > el.clientWidth)) throw Error("AI sheet overflow");
  }
  await b("保存并启用").click();
  await dialog.getByRole("button", { name: "OpenAI", exact: true, pressed: true }).waitFor();
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  const input = page.locator(".compose textarea");
  const create = async (n) => {
    await input.fill("Design toy number " + n);
    await b("发送").click();
    await page.locator(".jobs").filter({ hasText: "正在调整造型" }).waitFor({ timeout: 8000 });
    if (await page.locator(".warning").count()) throw Error("Raw error shown during repair");
  };
  const check = async (count = 1) => {
    await page.locator(".jobs").waitFor({ state: "detached", timeout: 8000 });
    await b("万物").click();
    await page
      .locator(".island-capacity")
      .filter({ hasText: "自创 " + count + "/120" })
      .waitFor({ timeout: 3500 });
    await b("隐藏Block").waitFor();
    await b("收起侧栏").click();
  };
  await create(1);
  await check();
  await page.setViewportSize({ width: 844, height: 390 });
  await create(2);
  await page.locator(".warning").filter({ hasText: "原来的世界已保留" }).waitFor({ timeout: 8000 });
  if ((await input.inputValue()) !== "Design toy number 2") throw Error("Missing draft");
  await b("收起提示").click();
  await check();
  await page.setViewportSize({ width: 390, height: 844 });
  await create(3);
  await page.locator(".jobs .cancel-creation").click();
  await check();
  // This failure occurs between sampled poses on the actual stage.
  await input.fill("Design toy number 4");
  await b("发送").click();
  await check(2);
  await b("播放").click();
  await page.locator(".jobs").filter({ hasText: "正在调整动画" }).waitFor({ timeout: 10000 });
  await page.getByText("动画已恢复", { exact: true }).first().waitFor({ timeout: 8000 });
  if (await page.locator(".warning").count()) throw Error("Live repair failed");
  await page.reload();
  await check(2);
  if (errors.length || calls.length !== 8) throw Error(JSON.stringify({ errors, calls: calls.length }));
  for (const request of [calls[1], calls[3], calls[5]]) {
    if (!request.includes("NaN") || /Design toy number|conversation|editableModels/.test(request))
      throw Error("Unexpected repair context");
  }
  return {
    calls: calls.length,
    verified: true,
    failedSafely: true,
    cancelled: true,
    live: true,
    reloaded: true,
  };
}
