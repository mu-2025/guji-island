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
      options.signal.addEventListener("abort", () => { window.aborted = true; });
      if (window.noQuota) return new Response(null, { status: 429 });
      if (options.headers["X-Island-Reader"] !== "v2") throw Error("Wrong protocol");
      // Split a sample between packets. Withhold the tail until playback starts.
      const bytes = new Uint8Array(new Int16Array(24000).fill(1024).buffer);
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.slice(0, 12001));
          window.finishSpeech = () => {
            controller.enqueue(bytes.slice(12001));
            controller.close();
          };
        },
      }), { headers: { "Content-Type": "audio/pcm;rate=24000" } });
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
      if (this.buffer.duration > 40) window.music = this.context;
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
  // Hold the first requests until the island is interactive, then fail music
  // once and the prompt sheet twice. Waves must play independently.
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  let music = 0, prompts = 0;
  await page.route("**/assets/*.mp3", async (route) => {
    const url = route.request().url();
    const fail = (url.includes("/cove-") && ++music === 1) ||
      (url.includes("/prompts-") && ++prompts <= 2);
    await pending;
    return fail ? route.abort() : route.continue();
  });
  await page.goto(base + "/?profile=" + profile);
  await button("进入小岛").click();
  await page.locator("canvas[data-painted=yes]").waitFor();
  await arrival.waitFor({ state: "hidden", timeout: 5000 });
  await button("暂停").click();
  await button("播放").waitFor();
  if (await page.evaluate(() => window.played.length)) throw Error("Audio escaped the hold");
  release();
  await page.waitForFunction(() => window.played.some(([d]) => d > 40));
  if (!(await page.evaluate(() => window.played.some(([d]) => d === 13))))
    throw Error("Waves blocked by failed music");
  await button("声音管理").click();
  await button("重试声音").waitFor();
  await page.waitForTimeout(1500);
  if (music !== 2 || prompts !== 2 || (await arrival.isVisible()))
    throw Error("Unbounded retry or blocked entry");
  await button("重试声音").click();
  await button("重试声音").waitFor({ state: "hidden" });
  await button("关闭").click();
  if (await page.evaluate(() => window.music.state !== "suspended"))
    throw Error("Loading or retrying audio resumed a paused island");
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
  if (music !== 2 || prompts !== 3) throw Error("Did not reuse recovered music and clips");
  const delay = await page.evaluate(() => window.played.find(([d]) => d < 3)[1] - window.clickTime);
  await button("停止朗读").click();
  await command("What time is it?");
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.fallback.length === 1);
  if (await page.evaluate(() => window.requests.length || window.questions.length !== 1))
    throw Error("No consent");
  await button("声音管理").click();
  await page.getByRole("combobox").selectOption("click");
  await button("关闭").click();
  await page.waitForTimeout(100);
  if (await page.evaluate(() => window.requests.length)) throw Error("Unrequested cloud synthesis");
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.played.some(([d]) => d === 0.25));
  const firstPacket = await page.evaluate(() => {
    window.finishSpeech();
    return window.played.find(([d]) => d === 0.25)[1] - window.clickTime;
  });
  await page.waitForFunction(() => window.played.some(([d]) => d === 0.75));
  await button("停止朗读").click();
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.played.some(([d]) => d === 1));
  await button("停止朗读").click();
  const lines = await page.evaluate(() => window.requests);
  if (lines.length !== 1) throw Error("Duplicate server synthesis");
  await button("声音管理").click();
  await page.getByRole("combobox").selectOption("device");
  await page.getByRole("combobox").selectOption("click");
  await button("关闭").click();
  await page.evaluate(() => { window.aborted = false; });
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.played.filter(([d]) => d === 0.25).length === 2);
  await button("停止朗读").click();
  await page.waitForFunction(() => window.aborted);
  await page.evaluate(() => window.finishSpeech());
  await page.waitForTimeout(100);
  if (await page.evaluate(() => window.played.filter(([d]) => d === 0.75).length !== 1))
    throw Error("Stopped speech resumed");
  await page.evaluate(() => (window.noQuota = true));
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.fallback.length === 2);
  const depleted = await page.evaluate(() => window.requests.length);
  await button("听咕叽说").click();
  await page.waitForFunction(() => window.fallback.length === 3);
  if ((await page.evaluate(() => window.requests.length)) !== depleted)
    throw Error("Repeated request during quota cooldown");
  await button("声音管理").click();
  await button("关闭风声").click();
  await page.getByLabel("雨声音量").fill("8");
  await button("关闭所有声音").click();
  await page.evaluate((id) => localStorage.setItem("guji-cloud-voice-v1-" + id, "auto"), profile);
  await page.reload();
  await button("声音管理").click();
  if ((await page.getByRole("combobox").inputValue()) !== "click")
    throw Error("Legacy auto synthesis was not migrated");
  await button("打开风声").waitFor();
  await button("打开声音").waitFor();
  if ((await page.getByLabel("雨声音量").inputValue()) !== "8") throw Error("Volume reset");
  if (await page.evaluate(() => window.requests.length || window.played.length))
    throw Error("Muted reload started sound");
  return { delay, firstPacket, lines };
}
