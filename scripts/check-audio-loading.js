// Run with playwright-cli run-code --filename=scripts/check-audio-loading.js on an isolated lite build.
async (page) => {
  const base = await page.evaluate(() => location.origin);
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || base.endsWith(":4397"))
    throw Error("Use an isolated port");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const profile = "mixer-" + Date.now();
  const arrival = page.locator(".island-arrival");
  await page.addInitScript(() => {
    window.requests = [];
    window.played = [];

    const Real = Worker;
    window.Worker = class {
      constructor(url, options) {
        if (!String(url).includes("voice.worker")) return new Real(url, options);
        window.voice = this;
        setTimeout(() => this.onmessage({ data: { download: 37 } }), 10);
      }
      terminate() {}
      postMessage({ id, line, cancel }) {
        if (cancel) return;
        window.requests.push(line);
        setTimeout(() => this.onmessage({ data: { id, samples: new Float32Array(24000) } }), 900);
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.played.push([this.buffer.duration, performance.now()]);
      this.disconnect();
      return start.apply(this, args);
    };
    document.addEventListener(
      "click",
      (e) => {
        if (e.target.closest(".listen")) window.clickTime = performance.now();
      },
      true,
    );
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/assets/cove-*.mp3", (route) => route.abort(), { times: 1 });
  await page.goto(base + "/?profile=" + profile);
  await button("进入小岛").click();
  await arrival.locator("progress[value='37']").waitFor({ timeout: 5000 });
  await page.waitForTimeout(2300);
  if (!(await arrival.isVisible())) throw Error("Timer hid the loading screen");
  await button("重试声音").click();
  await page.evaluate(() => window.voice.onmessage({ data: { progress: 100 } }));
  await arrival.waitFor({ state: "hidden", timeout: 6000 });
  await button("暂停").click();
  const box = page.locator(".compose textarea");
  const command = async (text) => {
    await box.fill(text);
    await box.press("Enter");
  };
  await command("Add an elephant.");
  await page.waitForFunction(() => window.requests.some((s) => /elephant/i.test(s)), null, {
    timeout: 5000,
  });
  await page.waitForTimeout(1100);
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.played.some(([d]) => d === 1), null, { timeout: 700 });
  const delay = await page.evaluate(() => window.played.find(([d]) => d === 1)[1] - window.clickTime);
  await button("停止朗读").click();
  await command("Add a sky whale.");
  await page.waitForFunction(() => window.requests.some((s) => /whale/i.test(s)), null, {
    timeout: 5000,
  });
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.played.filter(([d]) => d === 1).length === 2);
  const lines = await page.evaluate(() => window.requests);
  if (lines.filter((s) => /whale/i.test(s)).length !== 1) throw Error("Duplicated a pending job");
  await button("声音管理").click();
  await button("关闭风声").click();
  await page.getByLabel("雨声音量").fill("8");
  await button("关闭所有声音").click();
  await page.reload();
  await button("声音管理").click();
  await button("打开风声").waitFor();
  await button("打开声音").waitFor();
  if ((await page.getByLabel("雨声音量").inputValue()) !== "8") throw Error("Volume reset");
  if (await page.evaluate(() => window.voice || window.played.length))
    throw Error("Muted reload started sound");
  return { delay, lines };
}
