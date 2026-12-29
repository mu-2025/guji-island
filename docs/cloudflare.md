# 咕叽岛轻量版

[在线试玩咕叽岛](https://island.musama.tech/) · 官方轻量版的分享链接和发布验收统一使用 `https://island.musama.tech/`。

轻量版和本机完整版共用世界引擎、造物库、法则沙箱及存档格式。用同一份源码构建两个版本，分别部署。

| | 轻量版 | 本机完整版 |
| --- | --- | --- |
| 构建 | `pnpm build:lite` → `dist-lite/` | `pnpm build` → `dist/` |
| 启动 | HTTPS 静态站点 | `python3 guji_island.py` |
| 创作 | 英语指令、造物库、组合、浏览器语音、可选 AI 接口 | 还可使用本机模型、Agent、翻译、修复及短片回放 |
| 存档 | 当前站点的 IndexedDB | 本机服务地址的 IndexedDB |

## 在本机验证

按 [README](../README.md) 准备 Node.js 和 pnpm。静态版不需要 Python、密钥或 AI 服务。

```sh
pnpm install --frozen-lockfile
pnpm build:lite
npx wrangler@4 dev --local --ip 127.0.0.1 --port 8787
```

打开 [本地轻量版](http://127.0.0.1:8787/)，点击「进入小岛」，从输入框旁的「指令」试试 `Make it rain.`。在「万物 → 从造物库添加 → 组合」选择「星空鲸的金色雨」，到「法则」查看触发记录。刷新页面后检查世界和造物。用「我的世界」导出，再在另一个浏览器档案中导入副本。

轻量版在构建时关闭 Python 服务入口。构建脚本检查产物文件和服务调用，并写入 [静态响应头](../deploy/_headers)。可在开发者工具里确认没有请求 `/status`、`/imagine`、`/english`、`/voice`、`/speak`。首次听写须先同意语音提示。加载造型时按需下载公开的脚本、图像和 WebAssembly，游戏逻辑在浏览器中运行。

## 浏览器语音和 AI

点麦克风，阅读提示后同意听写并授权麦克风。一次说一句英语，点方块结束，点 × 或按 Esc 取消。文字会追加到输入框，核对后再发送。游戏不保存或转发录音，浏览器可能把音频发给它的识别服务。识别支持情况与设备、语言和网络有关，无法听写时可以打字或点「指令」。参见 [MDN 的语音识别说明](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)。

点击咕叽回复、对话或足迹旁的喇叭朗读，再点一次停止。优先使用[设备本地的英语音色](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService)。没有检测到本地英语音色时，会先询问是否允许浏览器使用可能联网的朗读服务。

AI 默认关闭。可以从首页「AI 配置」、游戏输入框旁的星光或「我的世界」打开设置。

1. 先选择服务商，粘贴该平台的 API Key。咕叽岛不保存密钥，浏览器仅在调用时向所选服务商发送密钥用于鉴权。[预设](../src/bridge/aiProviders.ts)已填好接口和默认模型，可按账号权限修改模型 ID。千问预设使用阿里云百炼北京地域，其他地域或专属域名请选择「自定义接口」，填写可信的兼容 OpenAI Chat Completions 的 HTTPS 地址、模型 ID 和所需的 Bearer 密钥。可填以 `/v1` 结尾的地址，也可填完整的 `/chat/completions` 地址。服务需支持非流式文本回答和游戏的造物协议。
2. 由浏览器直接请求该地址。服务商需要[允许站点跨域访问](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)，包括 POST、Content-Type、Authorization 和相应的预检请求。请求不携带站点 Cookie，不跟随重定向。如果服务商按来源设置白名单，官方站点的来源是 `https://island.musama.tech`。不要在地址中填写密钥。不要在共享设备或不可信站点输入密钥。建议用限额、可撤销的临时密钥。
3. 了解发送范围后勾选同意，点击「启用 AI」。启用时不发测试请求，首次创作才知道接口是否可用。优先执行内置指令。其余英语输入和主动回复会连同当前场景、对象、法则、相关造型代码和所引用的对话一起发给所填服务，可能被留存和计费。未使用的造物、其他世界、完整历史、录音和备份文件不会作为上下文发送。
4. 「关闭 AI 并清除配置」可断开。页面内存中的地址、模型和密钥不写入游戏存档，刷新或关闭页面即清除。对话和造物结果仍会随世界保存在本机，导出备份可能包含这些内容。

构建时 [模拟服务检查](../scripts/check-browser-ai.mjs) 验证地址限制、上下文和切换配置后的队列隔离，不消耗模型额度。在干净副本中运行 `pnpm exec vite --mode lite --host 127.0.0.1`，打开 [配图工具](../scripts/cover.html) 对应的 `/scripts/cover.html`，可从固定种子的空白测试档案重新渲染首页配图。

## 发布到 Cloudflare

官方站点使用 [GitHub Actions 主线构建](https://github.com/mu-2025/guji-island/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush) 的轻量版 ZIP。推送只触发构建。发布者在本机使用 GitHub CLI、Python 3.11+ 和 Node.js 24，无需安装项目依赖或重新构建。Cloudflare 凭据留在本机。

### 预检

在官方仓库根目录运行。确保 `gh` 已登录且能下载产物。将 `RUN_ID` 替换为成功运行链接 `/actions/runs/RUN_ID` 末尾的数字，注意与页面显示的构建序号区分。

```sh
git fetch origin main
python3 -m scripts.deploy_lite RUN_ID
```

[发布脚本](../scripts/deploy_lite.py)只接受官方仓库由 main 推送触发、已成功的 CI 构建。脚本校验 GitHub 产物摘要、版本记录和轻量版 ZIP 的 SHA256，只解出允许的静态资源，检查响应头，并从本机 Git 对象库读取目标提交的 Wrangler 配置。临时目录与本机已有的 `dist-lite/` 隔离。默认仅执行 Wrangler 预检，不会发布。

产物保留 30 天。产物过期、校验失败或本机缺少对应提交时，脚本中止。可补全 Git 历史或选择另一份通过检查的主线构建，重新核对版本。不要用本机编译结果替代缺失的发布包。

### 确认并发布

核对预检输出的完整提交号、变更范围和目标 Worker `guji-island`。用 `npx wrangler@4 whoami` 核对 Cloudflare 账户，登录失效时由发布者本人执行 `npx wrangler@4 login`。**取得该版本的单独发布确认后**，使用相同的运行 ID，将 `FULL_SHA` 替换为已确认的 40 位提交号。

```sh
python3 -m scripts.deploy_lite RUN_ID --publish FULL_SHA
```

脚本再次核验版本和产物，预检通过后在同一临时目录用 Wrangler 发布。仅上传轻量版静态资源。发布后按[发布清单](releases.md#单独发布-cloudflare)验收 [island.musama.tech](https://island.musama.tech/) 并记录版本。

### 自行托管

自行托管可按上方本机验证步骤构建，在 [Wrangler 配置](../wrangler.jsonc) 中改用自己的项目名和账户，核对 `dist-lite/` 后使用 Wrangler 预检和部署。官方[自定义域名](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) 在 Cloudflare 控制台绑定，仓库配置不包含域名。

## 存档和域名

- 无需账户。每个浏览器档案可以有多个世界。同一档案里的使用者共享这个站点的世界和造物库。显示偏好等少量设置留在浏览器本地。
- 清理网站数据、浏览器回收存储空间或退出隐私窗口都可能导致存档丢失。定期从「我的世界」逐个导出。导出文件可能包含对话和个人造物，请私下保管。

以前在 `workers.dev` 玩过？新域名无法直接读取旧域名的 IndexedDB。请保留旧站点数据，按以下步骤迁移。

1. 用原来的浏览器和用户档案打开[旧站点](https://guji-island.422920870.workers.dev/)。
2. 进入小岛，点左上角「我的世界」，切换到想保留的世界，点「导出」。多个世界请分别导出。
3. 打开[官方轻量版](https://island.musama.tech/)，进入小岛，在「我的世界」选择「导入副本」，逐个导入并核对。

迁移期间请保留旧站点的访问入口，避免强制跳转导致玩家无法导出。

## 世界地图

点输入框左边的地球，或从「我的世界」进入。当前只展示岛名和示意图，「同步到世界地图」不可点击。没有上传、公开索引、其他玩家数据或互动接口。

后续联接应由岛主逐个世界主动选择，先预览将公开的造物和玩法，再确认发布，并可随时取消。公开内容应单独生成，排除私人备份、世界标识、录音、对话、回放和未选择的造物。浏览其他岛屿和玩家互动分别设计权限。
