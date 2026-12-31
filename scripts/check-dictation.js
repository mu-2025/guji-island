// Run on the local lite home page with playwright-cli run-code --filename=scripts/check-dictation.js
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate lite test port.");
  await page.addInitScript(() => {
    navigator.permissions.query = async () => ({ state: "granted" });
    window.SpeechRecognition = class {
      start() {
        window.speechTest = this;
      }
      stop() {
        this.stopped = true;
      }
      abort() {
        this.onend();
      }
      result(transcript, isFinal = true) {
        this.onresult({ results: [{ 0: { transcript }, isFinal }] });
      }
    };
  });
  // The layout and input checks do not need a voice model or audible playback.
  await page.addInitScript(() => {
    const profile = new URLSearchParams(location.search).get("profile");
    if (/^(ui|speech|lifecycle)-\d+$/.test(profile))
      localStorage.setItem("guji-audio-" + profile, JSON.stringify({ muted: true }));
  });
  await page.goto(base + "?profile=speech-" + Date.now() + "#play");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const start = async () => {
    await mic.hover();
    await page.mouse.down();
    await page.locator(".voice-wave").waitFor();
  };
  const cancelHold = async () => {
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await input.waitFor();
  };
  const input = page.locator(".compose textarea");
  const send = button("发送");
  const rain = () => page.evaluate(() => window.speechTest.result("Make it rain."));
  await button("暂停").click();
  const mic = button("用英语听写");
  const idle = await mic.boundingBox();
  if (await send.count() || !idle) throw Error("Empty input should only offer voice");
  await input.fill("My draft");
  const typed = await send.boundingBox();
  if (!(await send.isEnabled()) || (await mic.count()) || (await input.inputValue()) !== "My draft")
    throw Error("Typing should switch to a single send button");
  if (Math.abs(idle.x - typed.x) > 1 || idle.width !== typed.width)
    throw Error("Primary action moved");
  await input.fill("  ");
  if (await send.count() || !(await mic.isVisible())) throw Error("Whitespace should restore voice");
  await mic.click();
  if (await page.getByRole("dialog").count()) throw Error("Tap opened setup");
  await mic.click({ delay: 380 });
  await page.getByRole("radio", { name: "浏览器听写" }).check();
  await button("同意使用").click();
  if (await page.evaluate(() => !!window.speechTest)) throw Error("Consent started dictation");
  await start();
  if ((await input.count()) || (await send.count())) throw Error("Keyboard controls in voice mode");
  if ((await mic.innerText()).trim()) throw Error("Stop should be icon-only");
  const preview = page.locator(".voice-transcript");
  if (await preview.innerText() !== "正在听你说…") throw Error("Missing recording status");
  await cancelHold();
  const box = await button("用英语听写").boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart", touchPoints: [{ x, y }],
  });
  await page.waitForTimeout(700);
  if (!(await preview.isVisible()) || (await page.getByRole("tooltip").count()))
    throw Error("Long press must show only the recording feedback");
  await session.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await input.waitFor();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(350);
  if (!(await preview.isVisible())) throw Error("Holding did not start dictation");
  await rain();
  const bin = await page.locator(".voice-bin").boundingBox();
  const dragToBin = () => page.mouse.move(bin.x + bin.width / 2, bin.y + bin.height / 2);
  await dragToBin();
  await page.getByText("松开取消", { exact: true }).waitFor();
  if (await preview.innerText() !== "Make it rain.") throw Error("Drag discarded live text");
  await page.mouse.up();
  await input.waitFor();
  if (await button("撤销").isEnabled()) throw Error("Cancelled command executed");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(350);
  await dragToBin();
  await page.getByText("松开取消", { exact: true }).waitFor();
  await page.mouse.move(x, y - 10);
  await page.mouse.up();
  if (!(await page.evaluate(() => window.speechTest.stopped))) throw Error("Release did not stop");
  await page.evaluate(() => window.speechTest.onend());
  await input.waitFor();
  await start();
  await page.evaluate(() => {
    if (!window.speechTest.continuous) throw Error("Pauses end dictation");
    if (!window.speechTest.interimResults) throw Error("Live results disabled");
    window.speechTest.result("Make it", false);
  });
  await preview.filter({ hasText: "Make it" }).waitFor();
  await rain();
  await page.evaluate(() => window.speechTest.onend());
  if ((await preview.innerText()) !== "Make it rain.") throw Error("Stale interim text");
  if (await button("撤销").isEnabled()) throw Error("Sent without a stop");
  await page.mouse.up();
  await button("撤销").waitFor();
  if (!(await button("撤销").isEnabled()) || (await input.inputValue()) !== "  ")
    throw Error("Early result was lost or replaced the typed draft");
  const echo = page.locator(".chat-echo");
  await echo.filter({ hasText: "Make it rain." }).waitFor();
  if (!(await echo.getAttribute("aria-label"))?.includes("已识别")) throw Error("Missing voice receipt");
  // A pause can finalize the first segment before the last one arrives.
  await start();
  await page.evaluate(() => window.speechTest.result("Make it"));
  await page.mouse.up();
  if (await mic.isEnabled()) throw Error("Stop was not debounced");
  await page.evaluate(() => {
    const rec = window.speechTest;
    if (!rec.stopped) throw Error("Sent the first segment without stopping");
    const first = { 0: { transcript: "Make it" }, isFinal: true };
    const last = { 0: { transcript: " sunny." }, isFinal: true };
    rec.onresult({ results: [first, { 0: { transcript: "sun" }, isFinal: false }] });
    rec.onresult({ results: [first, last] });
    rec.onresult({ results: [first, last] });
    rec.onend();
    rec.onend();
  });
  // An unfinished preview may be edited or discarded, never sent automatically.
  const review = page.getByRole("dialog", { name: "核对听写" });
  const field = review.getByRole("textbox");
  await start();
  await page.evaluate(() => window.speechTest.result("Make it rain.", false));
  await page.mouse.up();
  await page.evaluate(() => {
    window.speechTest.onresult({ results: [] });
    window.speechTest.onend();
  });
  await review.waitFor();
  if ((await field.inputValue()) !== "Make it rain.") throw Error("Lost retracted preview");
  await page.keyboard.press("Escape");
  await review.waitFor({ state: "hidden" });
  await start();
  await page.evaluate(() => {
    window.speechTest.onresult({
      results: [
        { 0: { transcript: "Make it" }, isFinal: true },
        { 0: { transcript: "sunny." }, isFinal: false },
      ],
    });
    window.speechTest.onend();
  });
  if (await review.count()) throw Error("Review opened before stop");
  await page.mouse.up();
  if ((await field.inputValue()) !== "Make it sunny.") throw Error("Lost provisional tail");
  await field.fill("  ");
  if (await button("确认发送").isEnabled()) throw Error("Empty review can be sent");
  await field.fill("Make it rain.");
  await page.evaluate(() => window.speechTest.result("Late result."));
  await button("确认发送").click();
  if ((await input.inputValue()) !== "  ") throw Error("Review replaced the typed draft");
  await input.fill("");
  await start();
  await rain();
  await page.mouse.up();
  await page.evaluate(() => window.speechTest.onerror({ error: "network" }));
  await review.getByRole("button", { name: "放弃听写" }).click();
  await start();
  await rain();
  await cancelHold();
  await start();
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await rain();
  await start();
  await page.evaluate(() => window.speechTest.onerror({ error: "no-speech" }));
  await page.mouse.up();
  await rain();
  await start();
  await page.evaluate(() => window.speechTest.onend());
  await page.mouse.up();
  await start();
  await page.evaluate(() => {
    window.speechTest.result("Could you invent a purple star ship?");
    window.speechTest.onend();
  });
  await page.mouse.up();
  if ((await input.inputValue()) || (await send.count()) || !(await mic.isVisible()))
    throw Error("Dictation leaked into the draft");
  await page.locator(".warning").filter({ hasText: "purple star ship" }).waitFor();
  await button("收起提示").click();
  await button("展开对话").click();
  const log = page.getByRole("log");
  const history = await log.locator("article .mine").allTextContents();
  if (history.join("|") !== "Make it rain.|Make it sunny.|Make it rain.") throw Error(JSON.stringify(history));
  const suggestion = button("自然表达").last();
  if (await log.locator(".contrast").count()) throw Error("Suggestions should start closed");
  await suggestion.click();
  await log.locator(".model-line").waitFor();
  await suggestion.click();
  if ((await button("对话记录").count()) || (await button("操作记录").count()))
    throw Error("Duplicate history entry");
  await button("收起对话").click();
  await button("展开对话").click();
  await input.fill("What time is it?");
  await input.press("Enter");
  await log.locator(".mine").filter({ hasText: "What time is it?" }).waitFor();
  if (await page.locator(".shelf").count()) throw Error("Chat opened in a sidebar");
  for (const [width, height] of [
    [568, 320],
    [320, 568],
    [390, 844],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      () => {
        const el = document.querySelector(".chat-scroll");
        return el.scrollHeight - el.scrollTop - el.clientHeight < 2;
      },
      undefined,
      { timeout: 2000 },
    );
    await input.fill("");
    await start();
    await page.evaluate(() => window.speechTest.result("Make it rain.", false));
    await preview.filter({ hasText: "Make it rain." }).waitFor();
    await page.locator(".voice-preview").evaluate(async (bubble) => {
      await Promise.all(bubble.getAnimations().map((a) => a.finished));
      const r = bubble.getBoundingClientRect();
      const center = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      const chat = document.querySelector(".chat").getBoundingClientRect();
      if (!bubble.contains(center) || r.top < 0 || r.bottom > innerHeight ||
          r.left < 0 || r.right > innerWidth || chat.bottom > r.top)
        throw Error("Recording bubble clipped or covered in chat");
    });
    await cancelHold();
    await log.waitFor();
    const result = await log.evaluate((el) => {
      const last = el.querySelector("article:last-of-type");
      const me = last.querySelector(".mine").getBoundingClientRect();
      const guji = last.querySelector(".theirs").getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const input = document.querySelector(".compose").getBoundingClientRect();
      return (
        el.scrollWidth <= el.clientWidth &&
        me.right > guji.right &&
        box.top >= 0 &&
        box.bottom <= input.top &&
        input.bottom <= innerHeight &&
        guji.bottom <= box.bottom + 1
      );
    });
    if (!result) throw Error("Chat layout failed at " + width + "x" + height);
  }
  await page.keyboard.press("Escape");
  await button("展开对话").waitFor();
  if (await echo.count()) throw Error("Typed reply kept a stale voice transcript");
  await button("足迹").click();
  await button("操作").click();
  if ((await button("操作").getAttribute("aria-pressed")) !== "true")
    throw Error("Operation history is unavailable");
  return history;
}
