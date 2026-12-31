async (page) => {
  const base = page.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base) || base.endsWith(":4397/"))
    throw Error("Use a separate full test port.");
  await page.route("**/status", (route) =>
    route.fulfill({
      json: { provider: "off", allowAudio: false, localSpeech: true },
    }),
  );
  let clips = 0;
  await page.route("**/voice", (route) => {
    clips++;
    return route.fulfill({ json: { heard: "Make it rain." } });
  });
  await page.addInitScript(() => {
    const profile = new URLSearchParams(location.search).get("profile");
    localStorage.setItem("guji-audio-" + profile, JSON.stringify({ muted: true }));
    window.permission = "prompt";
    navigator.permissions.query = async () => ({ state: window.permission });
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.resume();
      const node = ctx.createOscillator();
      const dest = ctx.createMediaStreamDestination();
      node.connect(dest);
      node.start();
      const track = (window.track = dest.stream.getTracks()[0]);
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        node.stop();
        void ctx.close();
      };
      if (window.delayMic)
        await new Promise((resolve) => {
          window.allow = resolve;
        });
      return dest.stream;
    };
  });
  await page.goto(base + "?profile=speech-" + Date.now() + "#play");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("暂停").click();
  const input = page.locator(".compose textarea");
  await input.fill("My draft");
  if ((await button("开始用英语说话").count()) || !(await button("发送").isEnabled()))
    throw Error("Voice and text must share one action");
  await input.fill("  ");
  const mic = button("开始用英语说话");
  await mic.click();
  if ((await page.evaluate(() => !!window.track)) || !(await input.isVisible()))
    throw Error("A short tap started recording");
  const box = await mic.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const hold = async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(400);
  };
  const released = async () => {
    await input.waitFor();
    await page.waitForFunction(() => window.track.readyState === "ended");
    if ((await input.inputValue()) !== "  ") throw Error("Draft lost");
  };
  await hold();
  await page.mouse.up();
  await released();
  if (clips || (await page.locator(".voice-wave").count())) throw Error("Grant started recording");
  await page.evaluate(() => {
    window.permission = "granted";
    window.delayMic = true;
  });
  await hold();
  await page.waitForFunction(() => window.allow);
  await page.mouse.up();
  await page.evaluate(() => {
    window.delayMic = false;
    window.allow();
  });
  await released();
  await hold();
  await page.locator(".voice-wave").waitFor();
  await page.mouse.move(x + 90, y - 96);
  await page.getByText("松开取消", { exact: true }).waitFor();
  await page.mouse.up();
  await released();
  if (clips) throw Error("Cancelled audio sent");
  await hold();
  await page.locator(".voice-wave").waitFor();
  await page.waitForFunction(() => {
    const wave = document.querySelector(".voice-wave path");
    return wave && wave.getBoundingClientRect().height > 10;
  });
  await page.waitForTimeout(500);
  await page.mouse.up();
  await released();
  await page.getByRole("button", { name: "撤销", exact: true, disabled: false }).waitFor();
  if (clips !== 1) throw Error("Expected a single clip");
  await hold();
  await page.locator(".voice-wave").waitFor();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await released();
  if (clips !== 1) throw Error("Escape sent audio");
};
