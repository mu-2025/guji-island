// Run on the local lite home page with playwright-cli run-code --filename=scripts/check-dictation.js
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate lite test port.");
  await page.addInitScript(() => {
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
  const start = () => button("用英语听写").click();
  const stop = button("结束并发送");
  const input = page.locator(".compose textarea");
  const send = button("发送");
  const rain = () => page.evaluate(() => window.speechTest.result("Make it rain."));
  await button("暂停").click();
  if (await send.isEnabled()) throw Error("Empty send is enabled");
  await input.fill("My draft");
  if (!(await send.isEnabled())) throw Error("Typed send is disabled");
  await start();
  await button("仅用浏览器听写").click();
  if ((await input.count()) || (await send.count())) throw Error("Keyboard controls in voice mode");
  if ((await stop.innerText()).trim()) throw Error("Stop should be icon-only");
  const preview = page.locator(".voice-transcript");
  if (!(await preview.innerText()).includes("录音中")) throw Error("Missing recording status");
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
  await stop.click();
  await button("撤销").waitFor();
  if (!(await button("撤销").isEnabled()) || (await input.inputValue()) !== "My draft")
    throw Error("Early result was lost or replaced the typed draft");
  // A pause can finalize the first segment before the last one arrives.
  await start();
  await page.evaluate(() => window.speechTest.result("Make it"));
  await stop.click();
  if (await stop.isEnabled()) throw Error("Stop was not debounced");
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
  await stop.click();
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
  await stop.click();
  if ((await field.inputValue()) !== "Make it sunny.") throw Error("Lost provisional tail");
  await field.fill("  ");
  if (await button("确认发送").isEnabled()) throw Error("Empty review can be sent");
  await field.fill("Make it rain.");
  await page.evaluate(() => window.speechTest.result("Late result."));
  await button("确认发送").click();
  if ((await input.inputValue()) !== "My draft") throw Error("Review replaced the typed draft");
  await input.fill("");
  await start();
  await rain();
  await stop.click();
  await page.evaluate(() => window.speechTest.onerror({ error: "network" }));
  await review.getByRole("button", { name: "放弃听写" }).click();
  await start();
  await rain();
  await button("取消听写").click();
  await start();
  await stop.click();
  await page.keyboard.press("Escape");
  await rain();
  await start();
  await page.evaluate(() => window.speechTest.onerror({ error: "no-speech" }));
  await rain();
  await start();
  await page.evaluate(() => window.speechTest.onend());
  await start();
  await page.evaluate(() => {
    window.speechTest.result("Could you invent a purple star ship?");
    window.speechTest.onend();
  });
  await stop.click();
  if ((await input.inputValue()) || (await send.isEnabled()))
    throw Error("Dictation leaked into the draft");
  await button("对话记录").click();
  const history = await page.locator(".shelf .turn-preview b").allTextContents();
  if (history.join("|") !== "Make it rain.|Make it sunny.|Make it rain.")
    throw Error(JSON.stringify(history));
  return history;
}
