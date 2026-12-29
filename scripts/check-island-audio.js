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
    window.voiceEvents = [];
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
      window.starts.push({
        rate: this.buffer.sampleRate,
        duration: this.buffer.duration,
        loop: this.loop,
      });
      return start.apply(this, args);
    };
    const Original = Worker;
    window.Worker = class extends Original {
      constructor(url, options) {
        super(url, options);
        if (String(url).includes("voice.worker"))
          this.addEventListener("message", ({ data }) => {
            if(!data.download)window.voiceEvents.push(data.progress || data.samples?.length || "failed");
          });
      }
    };
  });
  await page.setViewportSize({ width: 1152, height: 768 });
  await page.goto(profile);
  await button("进入小岛").click();
  await page.locator(".island-arrival").waitFor();
  await page.locator(".island-arrival").waitFor({ state: "hidden", timeout: 180000 });
  await page.waitForFunction(
    () => window.voiceEvents.includes(100) || window.voiceEvents.includes("failed"),
    null,
    { timeout: 60000 },
  );
  const status = () => page.evaluate(() => [window.voiceEvents, window.starts]);
  if ((await status())[0].includes("failed")) throw Error(JSON.stringify(await status()));
  const command = async (text) => {
    const box = page.locator(".compose textarea");
    await box.fill(text);
    await box.press("Enter");
    await button("听咕叽说").waitFor();
  };
  await command("Make it rain.");
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.starts.some((s) => s.duration < 3));
  await button("停止朗读").click();
  await command("Add an elephant.");
  await page
    .locator(".answer strong")
    .filter({ hasText: /elephant/i })
    .waitFor({ timeout: 5000 });
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.starts.some((s) => s.rate === 24000));
  await button("声音管理").click();
  await button("关闭所有声音").click();
  await button("打开声音").waitFor();
  const downloads = requests.filter((name) => name.endsWith(".bin")).length;
  await page.reload();
  await page.locator(".island-arrival").waitFor({ state: "hidden" });
  if ((await status()).flat().length) throw Error("Muted reload started audio");
  await button("声音管理").click();
  await button("打开声音").click();
  await button("关闭").click();
  await page.waitForFunction(() => window.voiceEvents.includes(100));
  await button("时间与天气").click();
  await page.locator(".choices button").filter({ hasText: /雪/ }).click();
  await button("强风").click();
  await button("夜里").click();
  await page.waitForFunction(
    () =>
      window.starts.some((s) => s.loop && s.duration > 40) &&
      window.starts.some((s) => s.loop && s.duration < 9),
  );
  for (const track of ["rain", "weather", "dusk", "wind", "snow"])
    if (!requests.some((name) => name.includes("/" + track + "-"))) throw Error("Missing " + track);
  if (requests.filter((name) => name.endsWith(".bin")).length !== downloads)
    throw Error("Model cache miss");
  await button("声音管理").click();
  await button("关闭所有声音").click();
  return [await status(), requests.filter((s) => /mp3|bin/.test(s))];
}
