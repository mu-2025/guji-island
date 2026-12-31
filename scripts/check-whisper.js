// Isolated lite build only. Both recognition services and the microphone are synthetic.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate lite test port.");
  await page.route("**/api/asr", (route) => route.abort());
  await page.addInitScript(() => {
    const profile = new URLSearchParams(location.search).get("profile");
    localStorage.setItem("guji-audio-" + profile, JSON.stringify({ muted: true }));
    const stats = (window.stats = { checks: 0, clips: 0, mics: 0, browser: 0 });
    const fetch = window.fetch.bind(window);
    const slot = crypto.randomUUID();
    window.fetch = async (url, options) => {
      if (url !== "/api/asr") return fetch(url, options);
      const id = options.headers["X-Island-Dictation"];
      if (id === "check") {
        stats.checks++;
        if (options.body) throw Error("Audio before stop");
        if (window.empty) return new Response(null, { status: 429 });
        return new Response(null, { status: 204, headers: { "X-Speech-Slot": slot } });
      }
      stats.clips++;
      if (id !== slot || !(options.body instanceof Uint8Array) || !options.body.some(Boolean))
        throw Error("Missing synthetic audio or reservation");
      if (options.credentials !== "omit" || options.redirect !== "error") throw Error("Unsafe upload");
      if (window.hold)
        return new Promise((resolve) => {
          window.late = () => resolve(Response.json({ text: "Make it sunny." }));
          options.signal.addEventListener("abort", () => { stats.aborted = true; });
        });
      return Response.json({ text: "Make it rain." });
    };
    navigator.permissions.query = async () => ({ state: "granted" });
    navigator.mediaDevices.getUserMedia = async () => {
      stats.mics++;
      const ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.resume();
      const node = ctx.createOscillator();
      const dest = ctx.createMediaStreamDestination();
      node.connect(dest);
      node.start();
      const track = dest.stream.getTracks()[0];
      window.testTrack = track;
      const stop = track.stop.bind(track);
      track.stop = () => { stop(); node.stop(); void ctx.close(); };
      return dest.stream;
    };
    window.SpeechRecognition = class {
      start() { stats.browser++; }
      stop() {
        this.onresult({ results: [{ 0: { transcript: "Make it sunny." }, isFinal: true }] });
        this.onend();
      }
      abort() {}
    };
  });
  await page.goto(base + "?profile=speech-" + Date.now() + "#play");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const mic = button("用英语听写");
  const hold = async () => {
    await mic.hover();
    await page.mouse.down();
    await page.locator(".voice-wave").waitFor();
  };
  const cancelHold = async () => {
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await input.waitFor();
  };
  const cancel = button("取消听写");
  const preview = page.locator(".voice-transcript");
  const listening = async () => {
    if (await preview.innerText() !== "正在听你说…") throw Error("Unexpected provider in recording hint");
  };
  const input = page.locator(".compose textarea");
  const stats = () => page.evaluate(() => window.stats);
  await button("暂停").click();
  await input.fill("My draft");
  if ((await button("用英语听写").count()) || !(await button("发送").isEnabled()))
    throw Error("Voice and text must share one action");
  await input.fill("  ");
  await mic.click({ delay: 380 });
  await button("继续打字").click();
  if (Object.values(await stats()).some(Boolean)) throw Error("Activity before consent");
  await mic.click({ delay: 380 });
  const sheet = page.getByRole("dialog", { name: "选择英语听写方式" });
  for (const [width, height] of [[1280, 720], [390, 844], [320, 520], [568, 320]]) {
    await page.setViewportSize({ width, height });
    await button("继续打字").scrollIntoViewIfNeeded();
    if (await sheet.evaluate((el) => el.scrollWidth > el.clientWidth)) throw Error("Consent overflow");
  }
  if (!(await page.getByRole("radio", { name: "Cloudflare Whisper" }).isChecked()))
    throw Error("Expected the default cloud choice");
  await button("同意使用").click();
  if (Object.values(await stats()).some(Boolean)) throw Error("Activity immediately after consent");
  await hold();
  await listening();
  if ((await stats()).checks !== 1 || (await stats()).mics !== 1) throw Error("Expected cloud capture");
  await cancelHold();
  if ((await stats()).clips || (await page.evaluate(() => testTrack.readyState)) !== "ended")
    throw Error("Mic not released or clip uploaded on cancel");
  await page.setViewportSize({ width: 1280, height: 720 });
  const speak = async () => {
    await hold();
    await listening();
    await page.waitForFunction(() => {
      const wave = document.querySelector(".voice-wave path");
      return wave && wave.getBoundingClientRect().height > 10;
    });
    await page.waitForTimeout(650);
    await page.mouse.up();
  };
  await speak();
  await mic.waitFor();
  if ((await input.inputValue()) !== "  " || !(await button("撤销").isEnabled()))
    throw Error("Lost command or draft");
  await page.evaluate(() => { window.hold = true; });
  await speak();
  await page.waitForFunction(() => window.late);
  await cancel.click();
  await page.evaluate(() => { window.late(); window.empty = true; });
  await hold();
  await listening();
  await page.mouse.up();
  const result = await stats();
  if (result.checks !== 4 || result.clips !== 2 || result.browser !== 1 || result.mics !== 3 || !result.aborted)
    throw Error(JSON.stringify(result));
  await button("声音管理").click();
  const mixer = page.getByRole("dialog", { name: "声音管理" });
  if (await mixer.getByText(/听写/).count()) throw Error("Dictation still in sound settings");
  await mixer.getByRole("button", { name: "关闭", exact: true }).click();
  await button("我的世界").click();
  await button("设置").click();
  const setting = button("英语听写");
  if (!(await setting.innerText()).includes("Cloudflare Whisper")) throw Error("Missing current service");
  await setting.click();
  await button("下次使用时询问").click();
  await button("收起侧栏").click();
  await mic.click({ delay: 380 });
  await page.getByRole("radio", { name: "浏览器听写" }).check();
  await button("同意使用").click();
  await hold();
  await cancelHold();
  if ((await stats()).browser !== 2 || (await stats()).mics !== 3) throw Error("Choice not reset");
  await button("展开对话").click();
  const history = await page.locator(".chat article .mine").allTextContents();
  if (history.join("|") !== "Make it rain.|Make it sunny.") throw Error(JSON.stringify(history));
  return { result, history };
}
