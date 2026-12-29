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

    const original = window.fetch.bind(window);
    window.fetch = async (url, options) => {
      if (url !== "/api/tts") return original(url, options);
      window.requests.push(options.body);
      if (window.noQuota) return new Response(null, { status: 429 });
      await new Promise((resolve) => setTimeout(resolve, 700));
      return original(
        performance.getEntriesByType("resource").find((r) => r.name.includes("/prompts-")).name,
      );
    };
    window.fallback = [];
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
    speechSynthesis.speak = (u) => {
      window.fallback.push(u.text);
      u.onend();
    };
    speechSynthesis.getVoices = () => [{ name: "Samantha", lang: "en-US", localService: true }];
    window.questions = [];
    window.confirm = (msg) => {
      window.questions.push(msg);
      return false;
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
  await button("重试声音").waitFor();
  await page.waitForTimeout(2300);
  if (!(await arrival.isVisible())) throw Error("Timer hid an error");
  await button("重试声音").click();
  await arrival.waitFor({ state: "hidden" });
  await button("暂停").click();
  const box = page.locator(".compose textarea");
  const command = async (text) => {
    const prev = await page.locator(".answer strong").innerText();
    await box.fill(text);
    await box.press("Enter");
    await page.waitForFunction(
      (old) => document.querySelector(".answer strong")?.innerText !== old,
      prev,
      { timeout: 4000 },
    );
  };
  await command("Add an elephant.");
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.played.some(([d]) => d < 3));
  const delay = await page.evaluate(() => window.played.find(([d]) => d < 3)[1] - window.clickTime);
  await button("停止朗读").click();
  await command("What time is it?");
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.fallback.length === 1);
  if (await page.evaluate(() => window.requests.length || window.questions.length !== 1))
    throw Error("No consent");
  await button("声音管理").click();
  await page.getByRole("combobox").selectOption("auto");
  await button("关闭").click();
  await page.waitForFunction(() => window.requests.length === 1);
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.played.some(([d]) => d > 90));
  await button("停止朗读").click();
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.played.filter(([d]) => d > 90).length === 2);
  await button("停止朗读").click();
  const lines = await page.evaluate(() => window.requests);
  if (lines.length !== 1) throw Error("Duplicate server synthesis");
  await button("声音管理").click();
  await page.getByRole("combobox").selectOption("click");
  await button("关闭").click();
  await page.evaluate(() => (window.noQuota = true));
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.fallback.length === 2);
  await button("声音管理").click();
  await button("关闭风声").click();
  await page.getByLabel("雨声音量").fill("8");
  await button("关闭所有声音").click();
  await page.reload();
  await button("声音管理").click();
  await button("打开风声").waitFor();
  await button("打开声音").waitFor();
  if ((await page.getByLabel("雨声音量").inputValue()) !== "8") throw Error("Volume reset");
  if (await page.evaluate(() => window.requests.length || window.played.length))
    throw Error("Muted reload started sound");
  return { delay, lines };
}
