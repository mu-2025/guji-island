// Run with playwright-cli run-code --filename=scripts/check-lifecycle.js
// against a loopback-only lite build in a temporary Chromium profile.
async (page) => {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(page.url()) || page.url() === "http://127.0.0.1:4397/")
    throw Error("Use a test port and start on the home page.");
  const profile = "lifecycle-" + Date.now();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const session = await page.context().newCDPSession(page);
  const contexts = async () => {
    await session.send("HeapProfiler.collectGarbage");
    const objectGroup = "lifecycle";
    try {
      const proto = await session.send("Runtime.evaluate", {
        expression: "WebGL2RenderingContext.prototype",
        objectGroup,
      });
      const objects = await session.send("Runtime.queryObjects", {
        prototypeObjectId: proto.result.objectId,
        objectGroup,
      });
      const result = await session.send("Runtime.callFunctionOn", {
        objectId: objects.objects.objectId,
        functionDeclaration: "function(){return this.length}",
        returnByValue: true,
      });
      return result.result.value;
    } finally {
      await session.send("Runtime.releaseObjectGroup", { objectGroup });
    }
  };
  // The layout and input checks do not need a voice model or audible playback.
  await page.addInitScript(() => {
    const profile = new URLSearchParams(location.search).get("profile");
    if (/^(ui|speech|lifecycle)-\d+$/.test(profile))
      localStorage.setItem("guji-audio-" + profile, JSON.stringify({ muted: true }));
  });
  await page.goto(page.url() + "?profile=" + profile);
  await page.setViewportSize({ width: 850, height: 500 });
  const samples = [];
  for (let i = 1; i <= 20; i++) {
    await button("进入小岛").click();
    await page.locator('canvas[data-painted="yes"]').waitFor();
    await button("我的世界").click();
    await button("返回首页").click();
    await button("进入小岛").waitFor();
    if (i % 5 === 0) {
      // Allow browser context-loss events and React unmount cleanup to run first.
      await page.evaluate(() => new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))),
      ));
      const count = await contexts();
      samples.push(count);
      if (count > 1) throw Error("Retained WebGL contexts: " + count);
    }
  }
  await button("进入小岛").click();
  await button("暂停").click();
  const cmd = page.getByRole("textbox", { name: "英语指令" });
  for (let i = 0; i < 450; i++) {
    await cmd.fill(i % 2 ? "Make it sunny." : "Make it rain.");
    await cmd.press("Enter");
  }
  await button("我的世界").click();
  await button("设置").click();
  await button("存储管理").click();
  const action = page.locator(".storage-clean button");
  await action.waitFor();
  const measure = () =>
    page.evaluate(async (profile) => {
      const read = (r) =>
        new Promise((resolve, reject) => {
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
      const db = await read(indexedDB.open("genesis-v1-" + profile));
      const table = (name) => db.transaction(name).objectStore(name);
      const worlds = await read(table("worlds").getAll());
      const pins = await read(table("states").getAll());
      const keys = await read(table("active").getAllKeys());
      db.close();
      const takes = new Set(keys.filter((k) => k.startsWith("take/")));
      const refs = new Set(
        [...worlds, ...pins]
          .flatMap((s) => s.world.archive)
          .filter((a) => a.take)
          .map((a) => "take/" + a.take),
      );
      for (const key of refs) if (!takes.has(key)) throw Error("Lost replay");
      return { takes: takes.size, referenced: refs.size, snapshots: pins.length };
    }, profile);
  const before = await measure();
  if (before.referenced !== 65 || before.snapshots !== 36 || before.takes > 81)
    throw Error("Unbounded or missing history: " + JSON.stringify(before));
  if (await action.isEnabled()) {
    await action.click();
    await button("暂无可清理数据").waitFor();
  }
  await page.reload();
  await button("我的世界").waitFor();
  const after = await measure();
  if (after.takes !== 65 || after.referenced !== 65 || after.snapshots !== 36)
    throw Error("Unexpected retained data: " + JSON.stringify(after));
  return { samples, before, after };
}
