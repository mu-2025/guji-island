async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate lite test port.");
  await page.route("**/api/asr", (r) => r.abort());
  await page.addInitScript(() => {
    const profile = new URLSearchParams(location.search).get("profile");
    localStorage.setItem("guji-audio-" + profile, JSON.stringify({ muted: true }));
    const stats = (window.stats = { prompts: 0, tracks: 0, starts: 0, stops: 0 });
    window.permission = "prompt";
    navigator.permissions.query = async () => ({ state: window.permission });
    navigator.mediaDevices.getUserMedia = async () => {
      stats.prompts++;
      await new Promise((resolve) => {
        window.grant = resolve;
      });
      stats.tracks++;
      return { getTracks: () => [{ stop: () => stats.tracks-- }] };
    };
    window.SpeechRecognition = class {
      start() {
        stats.starts++;
        this.onresult({ results: [{ 0: { transcript: "Make it rain." }, isFinal: true }] });
      }
      stop() {
        stats.stops++;
        this.onend();
      }
      abort() {
        this.onend();
      }
    };
  });
  const cdp = await page.context().newCDPSession(page);
  const input = page.locator(".compose textarea");
  const mic = page.locator(".mic");
  const wave = page.locator(".voice-wave");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const check = async (prompts, starts, stops) => {
    const s = await page.evaluate(() => window.stats);
    if (s.prompts !== prompts || s.starts !== starts || s.stops !== stops || s.tracks)
      throw Error(JSON.stringify(s));
  };
  for (const mobile of [false, true]) {
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
    await page.goto(base + "?profile=speech-" + Date.now() + "#play");
    await button("暂停").click();
    let x, y;
    const pointer = async (type, dy = 0, dx = 0) => {
      if (mobile)
        return cdp.send("Input.dispatchTouchEvent", {
          type: "touch" + type,
          touchPoints: type === "End" ? [] : [{ x: x + dx, y: y - dy, id: 1 }],
        });
      if (type === "End") return page.mouse.up();
      await page.mouse.move(x + dx, y - dy);
      if (type === "Start") await page.mouse.down();
    };
    const down = async (el, edge = false) => {
      const box = await el.boundingBox();
      x = box.x + box.width / 2;
      y = box.y + (edge ? 3 : box.height / 2);
      await pointer("Start");
    };
    const cursor = () => mic.evaluate((node) => getComputedStyle(node).cursor);
    const overBin = async () => {
      const bin = await page.locator(".voice-bin").boundingBox();
      const button = await mic.boundingBox();
      if (!bin || bin.width < 44 || bin.height < 44 ||
          Math.abs(bin.x + bin.width / 2 - button.x - button.width / 2) > 4)
        throw Error("Cancel target must be above the microphone");
      const before = await cursor();
      await pointer("Move", y - bin.y - bin.height / 2, bin.x + bin.width / 2 - x);
      await page.getByText("松开取消", { exact: true }).waitFor();
      if (!mobile && await page.evaluate(() => matchMedia("(any-pointer: fine)").matches) &&
          (!before.includes("url(") || before === await cursor()))
        throw Error("The recording cursor did not switch on drop");
      if (await page.locator(".voice-face svg").first().isVisible()) throw Error("Stale listening face");
    };
    const up = () => pointer("End");
    const long = async (el) => {
      await down(el);
      await page.waitForTimeout(380);
    };
    await down(mic);
    await up();
    await down(input);
    await up();
    await page.waitForFunction(() => document.activeElement?.tagName === "TEXTAREA");
    await long(input);
    await up();
    await input.fill("typing");
    await long(input);
    await up();
    if ((await input.inputValue()) !== "typing" || !(await button("发送").isVisible()))
      throw Error("Native editing interrupted");
    await input.fill("");
    await input.blur();
    await down(input);
    await pointer("Move", 36);
    await page.waitForTimeout(380);
    await up();
    await check(0, 0, 0);
    if (await page.getByRole("dialog").count()) throw Error("Unintended setup");
    await long(input);
    await up();
    await page.getByRole("radio", { name: "浏览器听写" }).check();
    await button("同意使用").click();
    await button("取消授权等待").waitFor();
    await check(1, 0, 0);
    await button("取消授权等待").click();
    await page.evaluate(() => window.grant());
    await check(1, 0, 0);
    await long(mic);
    await up();
    await button("取消授权等待").waitFor();
    await page.evaluate(() => {
      window.permission = "granted";
      window.grant();
    });
    await page.getByPlaceholder("已就绪，按住说话").waitFor();
    await check(2, 0, 0);
    await down(page.locator(".voice-field"), true);
    await wave.waitFor();
    await pointer("Move", 90);
    await page.locator(".voice-face svg").first().waitFor();
    if (await page.getByText("松开取消", { exact: true }).count())
      throw Error("A vertical move outside the bin selected cancel");
    await overBin();
    await up();
    await input.waitFor();
    await check(2, 1, 0);
    await down(input);
    await wave.waitFor();
    await overBin();
    await pointer("Move", 10);
    await page.locator(".voice-face svg").first().waitFor();
    await page.locator(".voice-transcript").filter({ hasText: "Make it rain." }).waitFor();
    if (await page.getByText("松开取消", { exact: true }).count()) throw Error("Stale cancel");
    await up();
    await button("撤销").waitFor();
    await input.waitFor();
    await check(2, 2, 1);
    await page.evaluate(() => {
      window.permission = "denied";
    });
    await long(mic);
    await up();
    await page.getByText(/麦克风已被禁用/).waitFor();
    await check(2, 2, 1);
    await page.evaluate(() => {
      window.permission = "granted";
    });
    await mic.focus();
    await page.keyboard.down("Space");
    await wave.waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.up("Space");
    await input.waitFor();
    await check(2, 3, 1);
    await down(input);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.waitForTimeout(350);
    await up();
    await check(2, 3, 1);
    await page.evaluate(() => {
      navigator.permissions.query = async () => {
        throw new TypeError();
      };
    });
    await down(input);
    await wave.waitFor();
    await overBin();
    const target = await page.locator(".voice-bin").boundingBox();
    const dropX = target.x + target.width / 2, dropY = target.y + target.height / 2;
    await up();
    await input.waitFor();
    await check(2, 4, 1);

    await page.evaluate(() => {
      navigator.permissions.query = () => new Promise((resolve) => {
        window.resumeQuery = () => resolve({ state: "granted" });
      });
    });
    await down(mic);
    await page.waitForFunction(() => window.resumeQuery !== undefined);
    await pointer("Move", y - dropY, dropX - x);
    await page.evaluate(() => window.resumeQuery());
    await wave.waitFor();
    const cancel = page.getByText("松开取消", { exact: true });
    await cancel.waitFor({ timeout: 2000 });
    const size = page.viewportSize();
    await page.setViewportSize({ ...size, width: size.width + 120 });
    await cancel.waitFor({ state: "hidden", timeout: 2000 });
    await wave.waitFor();
    await overBin();
    await up();
    await input.waitFor();
    await check(2, 5, 1);
    console.log(mobile ? "touch" : "mouse", "input and permissions passed");
  }
};
