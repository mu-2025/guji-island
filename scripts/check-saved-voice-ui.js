// Local disposable production build only. Never grant a physical microphone.
async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:(?!4397\/)\d+\/$/.test(base)) throw Error("Use a local test port");
  const b = (name) => page.getByRole("button", { name, exact: true });
  const profile = "speech-" + Date.now();
  let clips = 0;
  let text = "Make it rain.";
  await page.route("**/api/asr**", (route) => {
    const request = route.request();
    if (request.method() === "GET")
      return route.fulfill({ json: { providers: [{ id: "demo", name: "演示听写" }] } });
    if (request.headers()["x-island-dictation"] === "check")
      return route.fulfill({ status: 204, headers: { "X-Speech-Slot": "12345678-1234-1234-1234-123456789abc" } });
    if (!request.postDataBuffer()?.some(Boolean)) throw Error("Missing test audio");
    clips++;
    return route.fulfill({ json: { text } });
  });
  await page.addInitScript(() => {
    navigator.permissions.query = async () => ({ state: "granted" });
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.resume();
      const tone = ctx.createOscillator(), dest = ctx.createMediaStreamDestination();
      tone.frequency.value = 997;
      tone.connect(dest);
      tone.start();
      const track = dest.stream.getAudioTracks()[0], stop = track.stop.bind(track);
      track.stop = () => { stop(); tone.stop(); void ctx.close(); };
      return dest.stream;
    };
  });
  const count = () => page.evaluate(async (id) => {
    const read = (req) => new Promise((ok, fail) => {
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    const db = await read(indexedDB.open("genesis-v1-" + id));
    try {
      const keys = await read(db.transaction("active").objectStore("active").getAllKeys());
      return keys.filter((k) => String(k).startsWith("sound/mic/")).length;
    } finally { db.close(); }
  }, profile);
  await page.goto(base + "?profile=" + profile + "#play");
  await b("暂停").click();
  await b("我的世界").click();
  await b("设置").click();
  const toggle = page.getByRole("switch", { name: "保留听写原声" });
  if ((await toggle.getAttribute("aria-checked")) !== "false") throw Error("Retention must be opt-in");
  await toggle.click();
  const mic = b("用英语听写");
  const full = await b("开始用英语说话").count();
  if (full) {
    await b("英语听写").click();
  } else {
    await b("收起侧栏").click();
    await mic.click({ delay: 400 });
  }
  await b("同意使用").click();
  if (await b("收起侧栏").isVisible()) await b("收起侧栏").click();
  const hold = async () => {
    await mic.hover();
    await page.mouse.down();
    await page.locator(".voice-wave").waitFor();
    await page.waitForTimeout(850);
  };
  await hold();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  if (clips || await count()) throw Error("Cancelled audio was sent or saved");
  await hold();
  await page.mouse.up();
  await page.getByRole("button", { name: "撤销", exact: true, disabled: false }).waitFor();
  for (let i = 0; i < 30 && !(await count()); i++) await page.waitForTimeout(100);
  if (clips !== 1 || await count() !== 1)
    throw Error("Expected one local recording, got " + clips + " submissions and " + await count() + " files");
  await page.reload();
  await b("展开对话").click();
  await b("原声").click();
  const listen = b("听原声");
  await listen.click();
  await b("停止").waitFor();
  const replay = page.getByRole("button", { name: /^回放创作 / }).first();
  await replay.click();
  await b("跳到高光").click({ timeout: 15000 });
  const sound = page.getByLabel("回放声音");
  if (await sound.inputValue() !== "original") throw Error("Missing original after reload");
  const checkAudio = async (label) => {
    await page.locator(".movie-foot").getByText(label, { exact: true }).waitFor();
  };
  await checkAudio("含录音");
  await sound.selectOption("silent");
  await checkAudio("不含录音");
  await b("返回对话").click();
  await b("删除这句原声").click();
  await b("确认删除这句原声").click();
  await b("原声").waitFor({ state: "hidden" });
  if (await count()) throw Error("Audio still present");
  await replay.click();
  await b("跳到高光").click({ timeout: 15000 });
  if (await sound.inputValue() !== "silent") throw Error("Deleted audio selected");
  await b("补录这句").click();
  await page.waitForTimeout(1100);
  await b("保存").click();
  await page.waitForFunction(() => document.querySelector('[aria-label="回放声音"]')?.value === "retake");
  await checkAudio("含录音");
  await b("返回对话").click();
  await b("收起对话").click();
  await b("我的世界").click();
  await b("设置").click();
  await b("清除本机录音").click();
  await b("确认清除所有世界的原声、补录和补录台词").click();
  await b("收起侧栏").click();
  await b("展开对话").click();
  await replay.click();
  await b("跳到高光").click({ timeout: 15000 });
  if (await sound.inputValue() !== "silent") throw Error("Retake survived cleanup");
  if (!full) return;

  // The full client offers a manual retry after a creation service failure.
  await page.route("**/status", (r) => r.fulfill({ json: { provider: "agent", allowAudio: false, localSpeech: true } }));
  let calls = 0;
  await page.route("**/imagine", (r) => {
    const body = r.request().postDataJSON();
    if (body.audio || /localClip|sound\/mic|[A-Za-z0-9+/]{1000}/.test(JSON.stringify(body)))
      throw Error("Dictation audio reached the creation service");
    if (++calls % 2) return r.fulfill({ status: 503, body: "" });
    const final = '@@reply {"en":"Here it is!","cn":"好呀"}\n@@world\n[]';
    return r.fulfill({ contentType: "text/plain", body: JSON.stringify({ done: true, final }) + "\n" });
  });
  for (const action of ["keep", "disable", "clear"]) {
    text = "Why do clouds look " + (action === "keep" ? "white" : action === "disable" ? "gray" : "pink") + "?";
    await page.reload();
    await b("我的世界").click();
    await b("设置").click();
    await b("英语听写").click();
    await b("同意使用").click();
    await b("收起侧栏").click();
    await hold();
    await page.mouse.up();
    await b("重试").waitFor();
    if (action !== "keep") {
      await b("我的世界").click();
      await b("设置").click();
      if (action === "disable") {
        await toggle.click();
        await toggle.click();
      } else {
        await b("清除本机录音").click();
        await b("确认清除所有世界的原声、补录和补录台词").click();
      }
      await b("收起侧栏").click();
    }
    const before = await count();
    await b("重试").click();
    await b("展开对话").click();
    await page.getByText(text, { exact: true }).first().waitFor();
    if (action === "keep") await b("原声").waitFor();
    await page.waitForTimeout(450);
    if (await count() !== before + Number(action === "keep"))
      throw Error("Unexpected recording after retry: " + action);
  }
  if (calls !== 6 || clips !== 4) throw Error("Retry resubmitted dictation or skipped a creation");
};
