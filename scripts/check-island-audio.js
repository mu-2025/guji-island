// Run with playwright-cli run-code --filename=scripts/check-island-audio.js on a packaged lite build.
async (page) => {
  const base = await page.evaluate(() => location.origin);
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || base.endsWith(":4397"))
    throw Error("Use an isolated local port");
  const profile = base + "/?profile=sound-" + Date.now();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const requests = [];

  page.on("request", (r) => requests.push(r.url().slice(base.length)));
  await page.addInitScript(() => {
    if (window.starts) return;
    window.starts = [];
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest instanceof AudioDestinationNode) {
        const quiet = this.context.createGain();
        quiet.gain.value = 0;
        connect.call(quiet, dest);
        return connect.call(this, quiet, ...args);
      }
      return connect.call(this, dest, ...args);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer.duration > 40) window.music = this.context;
      if (this.buffer.duration < 3) window.reader = this.context;
      window.starts.push({
        rate: this.buffer.sampleRate,
        duration: this.buffer.duration,
        loop: this.loop,
      });
      return start.apply(this, args);
    };
  });
  await page.setViewportSize({ width: 1152, height: 768 });
  await page.goto(profile);
  await button("进入小岛").click();
  await page.locator("canvas[data-painted=yes]").waitFor();
  await page.locator(".island-arrival").waitFor({ state: "hidden", timeout: 180000 });
  const status = () => page.evaluate(() => window.starts);
  await page.waitForFunction(() => window.music?.currentTime > 0 && window.starts.some((s) => s.loop));
  const clock = () => page.evaluate(() => window.music.currentTime);
  const switchTabs = () => page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const tracks = (await status()).length;
  await button("暂停").click();
  await button("播放").waitFor();
  const paused = await clock();
  await switchTabs();
  await button("声音管理").click();
  await button("关闭").click();
  await page.waitForTimeout(300);
  if ((await clock()) > paused + 0.05) throw Error("Island audio advanced while paused");
  await button("播放").click();
  await page.waitForFunction((time) => window.music.currentTime > time + 0.1, paused);
  if ((await status()).length !== tracks) throw Error("Resume restarted island tracks");
  const command = async (text) => {
    const box = page.locator(".compose textarea");
    await box.fill(text);
    await box.press("Enter");
    await button("听咕叽说").waitFor();
  };
  await command("Make it rain.");
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.starts.some((s) => s.duration < 3));
  await button("暂停").click();
  await page.waitForFunction(() => window.reader.state === "suspended");
  const speechTime = await page.evaluate(() => window.reader.currentTime);
  await switchTabs();
  await page.waitForTimeout(200);
  if ((await page.evaluate(() => window.reader.currentTime)) !== speechTime)
    throw Error("Reading advanced while paused");
  await button("播放").click();
  await page.waitForFunction((time) => window.reader.currentTime > time, speechTime);
  await button("停止朗读").click();
  await command("Add an elephant.");
  await page
    .locator(".answer strong")
    .filter({ hasText: /elephant/i })
    .waitFor({ timeout: 5000 });
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.starts.filter((s) => s.duration < 3).length === 2);
  await button("声音管理").click();
  await button("关闭所有声音").click();
  await button("打开声音").waitFor();

  await page.reload();
  await page.locator(".island-arrival").waitFor({ state: "hidden" });
  if ((await status()).flat().length) throw Error("Muted reload started audio");
  await button("声音管理").click();
  await button("打开声音").click();
  await button("关闭").click();

  await button("时间与天气").click();
  await page.locator(".choices button").filter({ hasText: /雪/ }).click();
  await button("强风").click();
  await button("夜里").click();
  await page.waitForFunction(
    () =>
      window.starts.some((s) => s.loop && s.duration > 40) &&
      window.starts.some((s) => s.loop && s.duration < 9),
  );
  await page.locator(".choices button").filter({ hasText: /雷雨/ }).click();
  await page.waitForFunction(
    () => window.starts.some((s) => !s.loop && Math.abs(s.duration - 6) < 0.01),
    undefined, { timeout: 20000 },
  );
  await page.waitForFunction(
    () => window.starts.some((s) => !s.loop && Math.abs(s.duration - 4) < 0.01),
    undefined, { timeout: 25000 },
  );
  for (const track of ["rain", "prompts", "dusk", "wind", "snow", "waves", "thunder", "bolt"])
    if (!requests.some((name) => name.includes("/" + track + "-"))) throw Error("Missing " + track);
  if (
    requests.some(
      (name) => name.endsWith(".bin") || name.includes("voice.worker") || name.includes("/api/tts"),
    )
  )
    throw Error("Unexpected model or synthesis request");
  await button("声音管理").click();
  await button("关闭所有声音").click();
  await button("关闭雷声").click();
  await button("关闭海浪声").click();
  return [await status(), requests.filter((s) => /mp3|bin/.test(s))];
}
