// End-to-end real-UI regression across all three delivery entry points:
// 1. Full edition (dist/ via guji_island.py): reply follow-up, New topic, save/pause/resume/update memory.
// 2. Lite custom AI (dist-lite/): provider disclosure, reply follow-up, provider switch isolation, pause memory.
// 3. Lite hosted site v1 (temp VITE_WORLD_SERVICE=v1 build): opt-in consent, strict replyTo-only, no memories.
// Uses only synthetic replies via Chrome DevTools Protocol interception. Never calls external AI services.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const shotsIndex = args.indexOf("--shots");
const SHOTS_DIR = shotsIndex >= 0 && args[shotsIndex + 1] ? resolve(args[shotsIndex + 1]) : "";
if (SHOTS_DIR) mkdirSync(SHOTS_DIR, { recursive: true });

function findChrome() {
  const candidates = [
    process.env.CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw Error("Chrome/Chromium binary not found. Set CHROME=/path/to/chrome.");
  return found;
}

const CHROME = findChrome();
const PYTHON = process.env.PYTHON || "python3";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextPort = 4520 + Math.floor(Math.random() * 200);
const pickPort = () => ++nextPort;

async function startServer(cmd, cmdArgs, env, readyText) {
  const proc = spawn(cmd, cmdArgs, {
    cwd: ROOT,
    env: { ...process.env, PYTHONUNBUFFERED: "1", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "", err = "";
  await new Promise((resolveReady, rejectReady) => {
    const timer = setTimeout(() => {
      proc.kill("SIGTERM");
      rejectReady(Error(`Server did not become ready:\n${out}\n${err}`));
    }, 15000);
    const check = () => {
      if ((out + err).includes(readyText)) {
        clearTimeout(timer);
        resolveReady();
      }
    };
    proc.stdout.on("data", (d) => {
      out += d.toString();
      check();
    });
    proc.stderr.on("data", (d) => {
      err += d.toString();
      check();
    });
    proc.on("exit", (code) => {
      clearTimeout(timer);
      rejectReady(Error(`Server exited early (${code}):\n${out}\n${err}`));
    });
  });
  return proc;
}

async function connectCDP(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data.toString());
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(Error(msg.error.message));
      else res(msg.result);
    } else if (msg.method) {
      for (const fn of listeners.get(msg.method) || []) fn(msg.params);
    }
  });
  return {
    send(method, params = {}) {
      const id = ++seq;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((res, rej) => pending.set(id, { res, rej }));
    },
    on(method, fn) {
      if (!listeners.has(method)) listeners.set(method, []);
      listeners.get(method).push(fn);
    },
    close() {
      ws.close();
    },
  };
}

async function withBrowser(fn) {
  const userDataDir = mkdtempSync(join(tmpdir(), "guji-dialogue-ui-"));
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu-sandbox",
      "--use-gl=angle",
      "--use-angle=swiftshader-webgl",
      "--enable-unsafe-swiftshader",
      "--window-size=1280,800",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let stderr = "";
  const wsUrl = await new Promise((res, rej) => {
    const timer = setTimeout(() => rej(Error("Chrome did not start:\n" + stderr)), 15000);
    chrome.stderr.on("data", (c) => {
      stderr += c.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        res(m[1]);
      }
    });
    chrome.on("exit", (code) => {
      clearTimeout(timer);
      rej(Error(`Chrome exited early (${code}):\n${stderr}`));
    });
  });
  let page;
  try {
    const port = new URL(wsUrl).port;
    const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
    const target = targets.find((t) => t.type === "page");
    assert(target, "No page target found");
    page = await connectCDP(target.webSocketDebuggerUrl);
    const errors = [];
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Log.enable");
    page.on("Runtime.exceptionThrown", (p) => {
      errors.push("exception: " + (p.exceptionDetails?.text || JSON.stringify(p)));
    });
    page.on("Runtime.consoleAPICalled", (p) => {
      if (p.type === "error")
        errors.push("console.error: " + (p.args || []).map((a) => a.value ?? a.description).join(" "));
    });

    const evalJs = async (expression) => {
      const r = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw Error("Eval error: " + JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    const waitFor = async (expression, timeoutMs = 15000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeoutMs) {
        const v = await evalJs(expression);
        if (v) return v;
        await sleep(120);
      }
      throw Error("Timed out waiting for: " + expression);
    };
    const clickButton = async (label, scope = "document") => {
      await waitFor(`Array.from((${scope}).querySelectorAll('button')).some(b => !b.disabled && (b.textContent.trim() === ${JSON.stringify(label)} || b.getAttribute('aria-label') === ${JSON.stringify(label)}))`);
      await evalJs(`Array.from((${scope}).querySelectorAll('button')).find(b => !b.disabled && (b.textContent.trim() === ${JSON.stringify(label)} || b.getAttribute('aria-label') === ${JSON.stringify(label)})).click()`);
    };
    const setField = async (selector, value) => {
      await waitFor(`!!document.querySelector(${JSON.stringify(selector)})`);
      await evalJs(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
    };
    const sendLine = async (text) => {
      await setField(".composer textarea", text);
      await waitFor(`!!document.querySelector('.composer button.send') && !document.querySelector('.composer button.send').disabled`);
      await evalJs(`document.querySelector('.composer button.send').click()`);
    };
    const setViewport = (width, height, mobile = false) =>
      page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile });
    const shot = async (name) => {
      if (!SHOTS_DIR) return;
      await sleep(250);
      const { data } = await page.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(SHOTS_DIR, name), Buffer.from(data, "base64"));
    };
    const openMemoriesFromSettings = async () => {
      await evalJs(`document.querySelector('header .brand')?.click()`);
      await clickButton("设置");
      await waitFor(`Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('咕叽记住的事'))`);
      await evalJs(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('咕叽记住的事')).click()`);
      await waitFor(`!!document.querySelector('dialog[open] .island-notes')`);
    };
    const closeSettingsAndDialog = async () => {
      if (await evalJs(`!!document.querySelector('dialog[open]')`)) {
        await clickButton("关闭", `document.querySelector('dialog[open]')`);
        await waitFor(`!document.querySelector('dialog[open]')`);
      }
      if (await evalJs(`!!document.querySelector('.shelf')`)) {
        await evalJs(`document.querySelector('.shelf .pane-head .fold, .shelf button[aria-label*="收起"], .shelf button[aria-label*="关闭"]')?.click()`);
        await waitFor(`!document.querySelector('.shelf')`);
      }
    };

    await setViewport(1280, 800, false);
    await fn({ page, evalJs, waitFor, clickButton, setField, sendLine, setViewport, shot, openMemoriesFromSettings, closeSettingsAndDialog, errors });
    assert.equal(errors.length, 0, "Unexpected browser errors: " + errors.join("; "));
  } finally {
    page?.close();
    chrome.kill("SIGKILL");
    await sleep(250);
    rmSync(userDataDir, { recursive: true, force: true });
  }
}

function fulfillJson(page, requestId, body, contentType = "application/json; charset=utf-8") {
  return page.send("Fetch.fulfillRequest", {
    requestId,
    responseCode: 200,
    responseHeaders: [
      { name: "Content-Type", value: contentType },
      { name: "Access-Control-Allow-Origin", value: "*" },
      { name: "Access-Control-Allow-Headers", value: "*" },
      { name: "Access-Control-Allow-Methods", value: "GET, POST, OPTIONS" },
    ],
    body: Buffer.from(body).toString("base64"),
  });
}

// ---------------------------------------------------------------------------
// Entry 1: Full edition (dist/ via guji_island.py)
// ---------------------------------------------------------------------------
async function checkFull() {
  assert(existsSync(join(ROOT, "dist/index.html")), "Run `pnpm build` before check-dialogue-ui.mjs");
  const port = pickPort();
  const server = await startServer(
    PYTHON,
    ["guji_island.py"],
    { GENESIS_PORT: String(port), GENESIS_PROVIDER: "agent", GENESIS_AGENT: '["true"]', GENESIS_ALLOW_AUDIO: "0" },
    String(port),
  );
  try {
    await withBrowser(async (b) => {
      const requests = [];
      const script = [
        { reply: { en: "Which color?", cn: "哪种颜色？" }, ops: [] },
        { reply: { en: "Purple is lovely!", cn: "紫色真好看！" }, ops: [] },
        { reply: { en: "Painted purple!", cn: "刷成紫色了！" }, ops: "PAINT_NEST_PURPLE" },
        { reply: { en: "Sunlight scatters in the air.", cn: "阳光在空气中散射。" }, ops: [] },
        { reply: { en: "The island is calm.", cn: "小岛很安静。" }, ops: [] },
        { reply: { en: "Teal is calm and fresh!", cn: "蓝绿色很清爽！" }, ops: [] },
        { reply: { en: "You like teal.", cn: "你喜欢蓝绿色。" }, ops: [] },
      ];
      await b.page.send("Fetch.enable", {
        patterns: [{ urlPattern: `http://127.0.0.1:${port}/imagine`, requestStage: "Request" }],
      });
      b.page.on("Fetch.requestPaused", async (p) => {
        const idx = requests.length;
        const payload = JSON.parse(p.request.postData);
        requests.push(payload);
        const step = script[idx] ?? { reply: { en: "Okay.", cn: "好。" }, ops: [] };
        let ops = step.ops;
        if (ops === "PAINT_NEST_PURPLE") {
          const nest = payload.world.entities.find((e) => e.name === "Nest");
          ops = nest ? [{ op: "change", id: nest.id, data: { color: "#b288ef" } }] : [];
        }
        const finalText = `@@reply ${JSON.stringify(step.reply)}\n@@world\n${JSON.stringify(ops)}`;
        await fulfillJson(
          b.page,
          p.requestId,
          JSON.stringify({ done: true, final: finalText }) + "\n",
          "application/x-ndjson; charset=utf-8",
        );
      });

      await b.page.send("Page.navigate", { url: `http://127.0.0.1:${port}/?profile=ui-full-${Date.now()}#play` });
      await b.waitFor(`!!document.querySelector('canvas[data-painted=yes]') && !!document.querySelector('.composer textarea')`);
      await sleep(500);

      // 1. Plain reply -> follow-up without needing any checkbox or re-click!
      await b.sendLine("Paint Nest.");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('Which color')`);
      assert.deepEqual(requests[0].world.conversation, []);
      assert.equal(requests[0].world.memories, undefined);

      await b.evalJs(`Array.from(document.querySelectorAll('.answer button.compare')).find(x => x.textContent.includes('回复')).click()`);
      await b.waitFor(`!!document.querySelector('.reply-context')`);
      const banner = await b.evalJs(`(() => {
        const box = document.querySelector('.reply-context');
        return {
          small: box.querySelector('small')?.textContent?.trim(),
          strong: box.querySelector('strong')?.textContent?.trim(),
          checkboxes: box.querySelectorAll('input[type=checkbox]').length,
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
        };
      })()`);
      assert.equal(banner.small, "回复咕叽");
      assert.equal(banner.strong, "Which color?");
      assert.equal(banner.checkboxes, 0);
      assert.equal(banner.overflowX, false);
      await b.shot("reply-landscape.png");

      await b.sendLine("Purple, please.");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('Purple is lovely')`);
      assert.equal(requests[1].world.replyTo?.answer, "Which color?");
      assert.deepEqual(requests[1].world.conversation, []);

      // Follow-up directly in composer (continuous 6-turn sliding window): paints Nest purple!
      await b.sendLine("Use that color for the roof.");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes("Nest's roof is now purple")`);
      assert.equal(requests[2].world.conversation.length, 2);
      assert.equal(requests[2].world.conversation[1].request, "Purple, please.");

      // 2. Save purple to L2 memories + click New topic in Chat head!
      await b.clickButton("展开对话");
      await b.waitFor(`!!document.querySelector('#conversation .chat-head button[aria-label="新话题"]')`);
      await b.shot("chat-new-topic.png");
      await b.waitFor(`Array.from(document.querySelectorAll('#conversation button')).some(x => x.textContent.includes('让咕叽记住'))`);
      await b.evalJs(`Array.from(document.querySelectorAll('#conversation button')).find(x => x.textContent.includes('让咕叽记住')).click()`);
      await b.clickButton("记住这一条", `document.querySelector('dialog[open]')`);
      await b.waitFor(`document.querySelector('dialog[open] .island-notes')?.textContent?.includes('已记住你喜欢紫色')`);
      await b.clickButton("关闭", `document.querySelector('dialog[open]')`);
      await b.waitFor(`!document.querySelector('dialog[open]')`);

      await b.clickButton("新话题", `document.querySelector('#conversation .chat-head')`);
      await b.waitFor(`!document.querySelector('#conversation .chat-head button[aria-label="新话题"]')`);
      await b.clickButton("收起对话", `document.querySelector('#conversation')`);
      await b.waitFor(`!document.querySelector('#conversation')`);

      // After New topic: conversation & recent are empty, unpaused L2 memories ARE projected.
      await b.sendLine("Why is the sky blue?");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('Sunlight scatters')`);
      assert.deepEqual(requests[3].world.conversation, []);
      assert.deepEqual(requests[3].world.recent, []);
      assert.deepEqual(requests[3].world.memories, { favoriteColor: "purple" });

      // 3. Pause memories -> stops sending memories immediately!
      await b.openMemoriesFromSettings();
      await b.clickButton("暂停记忆", `document.querySelector('dialog[open]')`);
      await b.waitFor(`document.querySelector('dialog[open] .note-paused')?.textContent?.includes('暂停期间不会发送给 AI')`);
      await b.closeSettingsAndDialog();

      await b.sendLine("How is the island?");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('island is calm')`);
      assert.equal(requests[4].world.memories, undefined, "Paused memories must not be sent");

      // 4. Resume memories -> conflict color triggers non-intrusive update pill -> explicit confirm updates L2!
      await b.openMemoriesFromSettings();
      await b.clickButton("恢复记忆", `document.querySelector('dialog[open]')`);
      await b.waitFor(`!document.querySelector('dialog[open] .note-paused')`);
      await b.closeSettingsAndDialog();

      await b.sendLine("Actually, teal instead.");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('Teal is calm')`);
      assert.deepEqual(requests[5].world.memories, { favoriteColor: "purple" });
      await b.waitFor(`!!document.querySelector('.memory-update')`);
      await b.shot("memory-update-landscape.png");

      await b.setViewport(390, 844, true);
      await sleep(300);
      const pill = await b.evalJs(`(() => ({
        text: document.querySelector('.memory-update')?.textContent?.trim(),
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
      }))()`);
      assert(pill.text.includes("已记住紫色") && pill.text.includes("蓝绿色"));
      assert.equal(pill.overflowX, false);
      await b.shot("memory-update-portrait.png");

      await b.clickButton("更新记忆", `document.querySelector('.memory-update')`);
      await b.clickButton("确认更正", `document.querySelector('dialog[open]')`);
      await b.waitFor(`document.querySelector('dialog[open] .island-notes')?.textContent?.includes('已更正为蓝绿色')`);
      await b.clickButton("关闭", `document.querySelector('dialog[open]')`);
      await b.waitFor(`!document.querySelector('dialog[open]')`);
      assert.equal(await b.evalJs(`!!document.querySelector('.memory-update')`), false);

      await b.sendLine("What color do I like?");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('teal')`);
      assert.deepEqual(requests[6].world.memories, { favoriteColor: "teal" });

      await b.evalJs(`Array.from(document.querySelectorAll('.answer button.compare')).find(x => x.textContent.includes('回复')).click()`);
      await b.waitFor(`!!document.querySelector('.reply-context')`);
      assert.equal(await b.evalJs(`document.documentElement.scrollWidth > window.innerWidth`), false);
      await b.shot("reply-portrait.png");
    });
    console.log("UI Entry 1 (Full edition): reply follow-up, New topic, pause/resume/update memory passed.");
  } finally {
    server.kill("SIGTERM");
  }
}

// ---------------------------------------------------------------------------
// Entry 2: Lite custom AI (dist-lite/)
// ---------------------------------------------------------------------------
async function checkLiteCustom() {
  assert(existsSync(join(ROOT, "dist-lite/index.html")), "Run `pnpm build:lite` before check-dialogue-ui.mjs");
  const port = pickPort();
  const server = await startServer(
    PYTHON,
    ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", "dist-lite"],
    {},
    "Serving HTTP",
  );
  try {
    await withBrowser(async (b) => {
      const seen = [];
      const replies = [
        { en: "Which color?", cn: "哪种颜色？", ops: [] },
        { en: "Purple is great!", cn: "紫色很棒！", ops: [] },
        { en: "Painted Nest purple!", cn: "刷紫了！", ops: "PAINT_NEST_PURPLE" },
        { en: "You like purple.", cn: "你喜欢紫色。", ops: [] },
        { en: "Fresh provider B!", cn: "切换后的新回复！", ops: [] },
        { en: "Quiet after pause.", cn: "暂停后很安静。", ops: [] },
      ];
      await b.page.send("Fetch.enable", {
        patterns: [
          { urlPattern: "https://provider-a.invalid/*", requestStage: "Request" },
          { urlPattern: "https://provider-b.invalid/*", requestStage: "Request" },
        ],
      });
      b.page.on("Fetch.requestPaused", async (p) => {
        if (p.request.method === "OPTIONS") {
          await fulfillJson(b.page, p.requestId, "");
          return;
        }
        const idx = seen.length;
        const body = JSON.parse(p.request.postData);
        const scene = JSON.parse(body.messages.at(-1).content.split("\n")[1]);
        seen.push({ url: p.request.url, scene });
        const step = replies[idx] ?? { en: "Okay.", cn: "好。", ops: [] };
        let ops = step.ops;
        if (ops === "PAINT_NEST_PURPLE") {
          const nest = scene.entities.find((e) => e.name === "Nest");
          ops = nest ? [{ op: "change", id: nest.id, data: { color: "#b288ef" } }] : [];
        }
        const output = `@@reply ${JSON.stringify({ en: step.en, cn: step.cn })}\n@@world\n${JSON.stringify(ops)}`;
        await fulfillJson(
          b.page,
          p.requestId,
          JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: output } }] }),
        );
      });

      await b.page.send("Page.navigate", { url: `http://127.0.0.1:${port}/?profile=ui-lite-${Date.now()}#play` });
      await b.waitFor(`!!document.querySelector('canvas[data-painted=yes]') && !!document.querySelector('.composer textarea')`);
      await sleep(400);

      // 1. Configure Provider A and verify memory disclosure copy & short-landscape fit.
      await b.clickButton("AI 配置");
      await b.clickButton("自定义服务商", `document.querySelector('dialog[open]')`);
      const scopeText = await b.evalJs(`document.querySelector('#provider-scope')?.textContent?.trim() || ''`);
      for (const word of ["计费", "指令", "对话", "颜色偏好、小屋约定与共同改色", "场景", "代码", "修复"])
        assert(scopeText.includes(word), "Missing disclosure word in #provider-scope: " + word);
      await b.setField(`dialog[open] [name=endpoint]`, "https://provider-a.invalid/v1");
      await b.setField(`dialog[open] [name=key]`, "synthetic-key");
      await b.setField(`dialog[open] [name=model]`, "mock-a");
      await b.shot("ai-disclosure-landscape.png");
      await b.clickButton("保存并启用", `document.querySelector('dialog[open]')`);
      await b.waitFor(`!!document.querySelector('dialog[open] .ai-disclosure')`);
      const switchText = await b.evalJs(`document.querySelector('dialog[open] .ai-disclosure')?.textContent?.trim() || ''`);
      for (const word of ["切换", "清空当前对话窗口", "颜色偏好、小屋约定与共同改色", "计费"])
        assert(switchText.includes(word), "Missing switch disclosure word: " + word);
      await b.clickButton("关闭", `document.querySelector('dialog[open]')`);
      await b.waitFor(`!document.querySelector('dialog[open]')`);

      // 2. Reply follow-up + verified roof paint on Lite Custom AI.
      await b.sendLine("Paint Nest.");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('Which color')`);
      assert.deepEqual(seen[0].scene.conversation, []);
      assert.deepEqual(seen[0].scene.recent, []);
      assert.equal(seen[0].scene.name, undefined);

      await b.evalJs(`Array.from(document.querySelectorAll('.answer button.compare')).find(x => x.textContent.includes('回复')).click()`);
      await b.waitFor(`!!document.querySelector('.reply-context')`);
      await b.sendLine("Purple, please.");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('Purple is great')`);
      assert.equal(seen[1].scene.replyTo?.answer, "Which color?");

      await b.sendLine("Use that color for the roof.");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes("Nest's roof is now purple")`);
      assert.equal(seen[2].scene.conversation.length, 2);
      assert.equal(seen[2].scene.conversation[1].request, "Purple, please.");
      assert.deepEqual(seen[2].scene.recent, []);

      // 3. Save memory -> verify sent to Provider A -> switch to Provider B -> conversation resets!
      await b.openMemoriesFromSettings();
      await b.clickButton("选一种颜色", `document.querySelector('dialog[open]')`);
      await b.clickButton("紫色", `document.querySelector('dialog[open]')`);
      await b.clickButton("记住这一条", `document.querySelector('dialog[open]')`);
      await b.waitFor(`document.querySelector('dialog[open] .island-notes')?.textContent?.includes('已记住你喜欢紫色')`);
      await b.closeSettingsAndDialog();

      await b.sendLine("What color do I like?");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('purple')`);
      assert.match(seen[3].url, /provider-a\.invalid/);
      assert.deepEqual(seen[3].scene.memories, { favoriteColor: "purple" });

      // Switch to Provider B via actual AI 配置 dialog!
      await b.clickButton("AI 配置");
      await b.clickButton("自定义服务商", `document.querySelector('dialog[open]')`);
      await b.setField(`dialog[open] [name=endpoint]`, "https://provider-b.invalid/v1");
      await b.setField(`dialog[open] [name=key]`, "synthetic-key-b");
      await b.setField(`dialog[open] [name=model]`, "mock-b");
      await b.clickButton("保存并启用", `document.querySelector('dialog[open]')`);
      await b.waitFor(`Array.from(document.querySelectorAll('dialog[open] button')).some(x => x.getAttribute('aria-label') === 'provider-b.invalid' && x.getAttribute('aria-pressed') === 'true')`);
      await b.clickButton("关闭", `document.querySelector('dialog[open]')`);
      await b.waitFor(`!document.querySelector('dialog[open]')`);

      await b.sendLine("Fresh turn on provider B?");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('Fresh provider B')`);
      assert.match(seen[4].url, /provider-b\.invalid/);
      assert.deepEqual(seen[4].scene.conversation, [], "Switching AI must clear prior provider conversation");
      assert.deepEqual(seen[4].scene.recent, []);
      assert.deepEqual(seen[4].scene.memories, { favoriteColor: "purple" });

      // Pause memory -> Provider B stops receiving memories immediately.
      await b.openMemoriesFromSettings();
      await b.clickButton("暂停记忆", `document.querySelector('dialog[open]')`);
      await b.waitFor(`!!document.querySelector('dialog[open] .note-paused')`);
      await b.closeSettingsAndDialog();

      await b.sendLine("After pause?");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('Quiet after pause')`);
      assert.equal(seen[5].scene.memories, undefined, "Paused memories must stop sending to custom AI");
    });
    console.log("UI Entry 2 (Lite custom AI): disclosure, reply follow-up, provider switch isolation and memory pause passed.");
  } finally {
    server.kill("SIGTERM");
  }
}

// ---------------------------------------------------------------------------
// Entry 3: Lite hosted site v1 (temp VITE_WORLD_SERVICE=v1 build)
// ---------------------------------------------------------------------------
async function checkLiteSiteV1() {
  const outDir = mkdtempSync(join(tmpdir(), "guji-site-v1-"));
  const port = pickPort();
  let server;
  try {
    execFileSync(
      "pnpm",
      ["exec", "vite", "build", "--mode", "lite", "--outDir", outDir, "--emptyOutDir"],
      {
        cwd: ROOT,
        env: { ...process.env, VITE_WORLD_SERVICE: "v1" },
        stdio: "pipe",
      },
    );
    server = await startServer(
      PYTHON,
      ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", outDir],
      {},
      "Serving HTTP",
    );
    await withBrowser(async (b) => {
      const seen = [];
      const replies = [
        { en: "Purple noted.", cn: "记下紫色了。" },
        { en: "The wind feels cool.", cn: "风很凉爽。" },
        { en: "Because the sea breeze blows in.", cn: "因为海风吹过来。" },
      ];
      await b.page.send("Fetch.enable", {
        patterns: [{ urlPattern: `http://127.0.0.1:${port}/api/world/v1`, requestStage: "Request" }],
      });
      b.page.on("Fetch.requestPaused", async (p) => {
        const idx = seen.length;
        const body = JSON.parse(p.request.postData);
        const scene = JSON.parse(body.scene);
        seen.push({ body, scene });
        const step = replies[idx] ?? { en: "Okay.", cn: "好。" };
        const output = `@@reply ${JSON.stringify(step)}\n@@world\n[]`;
        await fulfillJson(b.page, p.requestId, JSON.stringify({ version: 1, output }));
      });

      await b.page.send("Page.navigate", { url: `http://127.0.0.1:${port}/?profile=ui-site-${Date.now()}#play` });
      await b.waitFor(`!!document.querySelector('canvas[data-painted=yes]') && !!document.querySelector('.composer textarea')`);
      await sleep(400);

      // Enable Hosted Site AI via actual UI consent flow.
      await b.clickButton("AI 配置");
      await b.evalJs(`document.querySelector('dialog[open] details.ai-site summary').click()`);
      await b.waitFor(`!!document.querySelector('dialog[open] details.ai-site input[type=checkbox]')`);
      const detailsText = await b.evalJs(`document.querySelector('dialog[open] details.ai-site .ai-details')?.textContent || ''`);
      assert(detailsText.includes("不含多轮旧对话与本岛记忆"), "Hosted site disclosure must state no conversation or memories");
      await b.evalJs(`document.querySelector('dialog[open] details.ai-site input[type=checkbox]').click()`);
      await b.clickButton("启用本站 AI", `document.querySelector('dialog[open]')`);
      await b.waitFor(`!document.querySelector('dialog[open]')`);

      // Save an unpaused L2 memory -> must STILL never be sent to hosted site v1!
      await b.openMemoriesFromSettings();
      await b.clickButton("选一种颜色", `document.querySelector('dialog[open]')`);
      await b.clickButton("紫色", `document.querySelector('dialog[open]')`);
      await b.clickButton("记住这一条", `document.querySelector('dialog[open]')`);
      await b.waitFor(`document.querySelector('dialog[open] .island-notes')?.textContent?.includes('已记住你喜欢紫色')`);
      await b.closeSettingsAndDialog();

      await b.sendLine("My favorite color is purple.");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('Purple noted')`);
      await b.sendLine("Tell me about the wind.");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('wind feels cool')`);
      await b.evalJs(`Array.from(document.querySelectorAll('.answer button.compare')).find(x => x.textContent.includes('回复')).click()`);
      await b.waitFor(`!!document.querySelector('.reply-context')`);
      await b.sendLine("Why is it breezy?");
      await b.waitFor(`document.querySelector('.answer .lines strong')?.textContent?.includes('sea breeze')`);

      assert.equal(seen.length, 3);
      for (const [i, item] of seen.entries()) {
        assert.deepEqual(item.scene.conversation, [], `site v1 turn ${i} must omit conversation`);
        assert.deepEqual(item.scene.recent, [], `site v1 turn ${i} must omit recent`);
        assert.equal(item.scene.memories, undefined, `site v1 turn ${i} must never receive memories`);
      }
      assert.equal(seen[0].scene.replyTo, undefined);
      assert.equal(seen[1].scene.replyTo, undefined);
      assert.equal(seen[2].scene.replyTo?.request, "Tell me about the wind.");
      assert.equal(seen[2].scene.replyTo?.answer, "The wind feels cool.");
    });
    console.log("UI Entry 3 (Lite hosted site v1): consent, strict replyTo-only and zero memory leakage passed.");
  } finally {
    server?.kill("SIGTERM");
    await sleep(150);
    rmSync(outDir, { recursive: true, force: true });
  }
}

await checkFull();
await checkLiteCustom();
await checkLiteSiteV1();
console.log("ALL 3-ENTRY DIALOGUE & MEMORY UI REGRESSIONS PASSED.");
