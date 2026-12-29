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

按 [README](../README.md) 准备 Node.js 和 pnpm。首次构建需 Python 3、curl 及访问 Hugging Face 的网络，静态站点运行时无需 Python 或密钥。

```sh
pnpm install --frozen-lockfile
pnpm build:lite
npx wrangler@4 dev --local --ip 127.0.0.1 --port 8787
```

打开 [本地轻量版](http://127.0.0.1:8787/)，点击「进入小岛」，从输入框旁的「指令」试试 `Make it rain.`。在「万物 → 从造物库添加 → 组合」选择「星空鲸的金色雨」，到「法则」查看触发记录。刷新页面后检查世界和造物。用「我的世界 → 世界备份」导出，再在另一个浏览器档案中导入副本。

轻量版在构建时关闭 Python 服务入口。构建脚本检查产物文件和服务调用，并写入 [静态响应头](../deploy/_headers)。可在开发者工具里确认没有请求 `/status`、`/imagine`、`/english`、`/voice`、`/speak`。首次听写须先同意语音提示。加载造型时按需下载公开的脚本、图像和 WebAssembly，游戏逻辑在浏览器中运行。

## 浏览器语音和 AI

点麦克风，阅读提示后同意听写并授权麦克风。一次说一句英语，支持实时识别时可以看到转写预览。点方块结束并发送最终识别文字，点 × 或按 Esc 取消。听写不会覆盖打字草稿。识别文字和打字使用同一套指令与 AI 设置。游戏不保存或转发录音，浏览器可能把音频发给它的识别服务。识别支持情况与设备、语言和网络有关，无法听写时可以打字或点「指令」。参见 [MDN 的语音识别说明](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)。

点击咕叽回复、对话或足迹旁的喇叭朗读，再点一次停止。常用天气语句预先合成，其余英文由 Kokoro Heart 在设备上合成。进岛时后台准备约 104 MB 的模型、音色和运行库，静音、节省流量模式或检测到 2G 时跳过预载。语音包来自游戏站点，缓存可能被浏览器回收。加载页分别检查首帧造物、当前配乐与天气声、语音包和首句朗读。百分比按模型与音色实际读取的字节数计算，读完后还需初始化。场景就绪后可选择先进入，让声音在后台准备。下载失败时可重试。字幕出现后自动准备首句，点击可复用缓存或正在合成的任务。首页或岛内工具栏的喇叭打开「声音管理」，可以全部静音，也可以调节朗读、音乐、雨、风、雪五路音量或单独静音。设置保存在当前浏览器档案。

模型加载或合成失败时，优先使用[设备本地的英语音色](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService)。没有检测到本地英语音色时，会先询问是否允许浏览器使用可能联网的朗读服务。

AI 默认关闭。可以从首页「AI 配置」、游戏输入框旁的星光或「我的世界 → 设置」打开配置。

「订阅授权」支持通过[本机 Codex 连接器](providers.md#官网连接本机-codex)使用 ChatGPT 账号额度。配对仅本页有效。Claude 和 Gemini 使用各自的 API 密钥。

1. 选择「API 密钥」和服务商，粘贴该平台的 API Key。Claude 预设直连 Messages API。浏览器仅在调用时向所选服务商发送密钥用于鉴权。[预设](../src/bridge/aiProviders.ts)已填好接口和默认模型，可按账号权限修改模型 ID。千问预设使用阿里云百炼北京地域，其他地域或专属域名请选择「自定义接口」，填写可信的兼容 OpenAI Chat Completions 的 HTTPS 地址、模型 ID 和所需的 Bearer 密钥。可填以 `/v1` 结尾的地址，也可填完整的 `/chat/completions` 地址。服务需支持非流式文本回答和游戏的造物协议。轻量版直连 DeepSeek 预设地址时默认关闭思考模式，以缩短等待时间。其他地址不发送这项参数。
2. 由浏览器直接请求该地址。服务商需要[允许站点跨域访问](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)，包括 POST、Content-Type、Authorization 和相应的预检请求。请求不携带站点 Cookie，不跟随重定向。如果服务商按来源设置白名单，官方站点的来源是 `https://island.musama.tech`。不要在地址中填写密钥。不要在共享设备或不可信站点输入密钥。建议用限额、可撤销的临时密钥。
3. 了解发送范围后勾选同意，点击「启用 AI」。启用时不发测试请求，首次创作才知道接口是否可用。优先执行内置指令。其余英语输入和主动回复会连同当前场景、对象、法则、相关造型代码和所引用的对话一起发给所填服务，可能被留存和计费。未使用的造物、其他世界、完整历史、录音和备份文件不会作为上下文发送。
4. 默认勾选「记住配置」。启用后，接口、模型和密钥一起加密保存在此浏览器的 IndexedDB 中，刷新或重新打开会自动恢复。取消勾选则仅本页有效。恢复配置不会发起模型请求。在「我的模型」中点「启用」即可切换，暂停会保留列表。可以单独删除或清除全部配置。相同接口的不同模型可共存，保存相同接口和模型会更新密钥。临时连接结束后保持暂停，避免自动换到其他服务商。
5. 浏览器同时保管解密用的 CryptoKey。能使用同一浏览器档案的人和同源脚本仍能使用该配置，请勿在共享设备上保存。导出世界不会带上 AI 配置或用户偏好。对话和造物结果仍会随世界保存在本机，导出备份可能包含这些内容。

构建时 [模拟服务检查](../scripts/check-browser-ai.mjs) 验证地址限制、上下文和切换配置后的队列隔离，不消耗模型额度。首页背景是用固定种子 342 的临时世界和公开造物库录制的 12 秒无声循环。封面取自同一机位。替换视频前须核对画面、音轨、来源和文件元数据，再更新 `scripts/check_public.py` 中的 SHA-256。

## 发布到 Cloudflare

官方站点通过 [Deploy Cloudflare](https://github.com/mu-2025/guji-island/actions/workflows/deploy.yml) 手动发布。推送到 main 只触发构建。部署工作流在 GitHub 托管的运行器上直接使用已保存的轻量版 ZIP，无需在本机下载、编译或登录 Cloudflare。

### 首次配置

在 GitHub 仓库 Settings → Environments 创建 `cloudflare-production`，将 Deployment branches and tags 设为 Selected branches and tags，只添加分支 `main`。在该环境的 Environment secrets 中配置两项。

- `CLOUDFLARE_ACCOUNT_ID` 为现有 Worker `guji-island` 所属的账户 ID。
- `CLOUDFLARE_API_TOKEN` 为该账户的专用令牌。按 [Cloudflare CI 指南](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) 限定目标账户，为现有静态 Worker 授予 Workers Scripts 编辑权限。域名绑定由控制台维护。

不要将令牌放在工作流输入、源码、日志或聊天中。仅正式发布步骤引用这两个环境密钥。常规构建和 PR 无需 Cloudflare 凭据。

### 选择已有构建

1. 从 [Guji Island 主线构建](https://github.com/mu-2025/guji-island/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush) 选择成功的运行，复制链接 `/actions/runs/RUN_ID` 末尾的数字。它与构建序号不同。
2. 打开 Deploy Cloudflare → Run workflow，分支选择 `main`，填入 `run_id`，将 `publish_sha` 留空。运行后在 Summary 查看完整提交号、产物 ID 和校验值。此操作只预检。
3. 确认该版本可以上线后，再次点击 Run workflow，输入同一个 `run_id` 和已确认的 40 位 `publish_sha`。发布步骤在预检成功后执行。需要重试或回滚时，重新确认目标并发起新的运行。Re-run 不会再次部署。
4. 在 Actions 查看运行摘要与 Wrangler 输出，按[发布清单](releases.md#单独发布-cloudflare)核对线上版本和存档。

[工作流](../.github/workflows/deploy.yml)只在官方仓库 main 上接受手动触发。[发布脚本](../scripts/deploy_lite.py)要求构建来自成功的主线推送且提交属于当前主线历史，校验 GitHub 摘要、版本记录、轻量版 ZIP 的 SHA256、静态资源和响应头。只在临时目录解出轻量版，使用对应提交的 Wrangler 配置。产物保留 30 天，过期或校验失败会中止发布。要发布历史版本，请根据运行摘要中的实际构建提交核对版本。

### 自行托管

自行托管可按上方本机验证步骤构建，在 [Wrangler 配置](../wrangler.jsonc) 中改用自己的项目名和账户，核对 `dist-lite/` 后使用 Wrangler 预检和部署。官方[自定义域名](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) 在 Cloudflare 控制台绑定，仓库配置不包含域名。

## 存档和域名

- 无需账户。每个浏览器档案可以有多个世界。同一档案里的使用者共享这个站点的世界和造物库。用户配置按网址和游戏档案分开保存在本机，切换世界时沿用。
- 清理网站数据、浏览器回收存储空间或退出隐私窗口都可能导致存档丢失。定期从「我的世界 → 世界备份」逐个导出。导出文件可能包含对话和个人造物，请私下保管。

以前在 `workers.dev` 玩过？新域名无法直接读取旧域名的 IndexedDB。请保留旧站点数据，按以下步骤迁移。

1. 用原来的浏览器和用户档案打开[旧站点](https://guji-island.422920870.workers.dev/)。
2. 进入小岛，点左上角「我的世界」，切换到想保留的世界，展开「世界备份」后点「导出」。多个世界请分别导出。
3. 打开[官方轻量版](https://island.musama.tech/)，进入小岛，在「我的世界 → 世界备份」选择「导入副本」，逐个导入并核对。

迁移期间请保留旧站点的访问入口，避免强制跳转导致玩家无法导出。

### 查看本机存储

在首页「AI 配置」或游戏内「我的世界 → 设置」选择「存储管理」。可以查看游戏档案的分类估算、浏览器提供的网站用量和配额。游戏会自动回收旧回放和录音中已无引用的部分，也可点「清理无用数据」立即复查。清理保留世界、分支、书签、仍在使用的媒体、造物和配置。清理网站数据会丢失存档，请勿用它代替游戏内的清理按钮。

## 世界地图

点左上角岛名，从「我的世界」进入「世界地图」。当前只展示岛名和示意图，「同步到世界地图」不可点击。没有上传、公开索引、其他玩家数据或互动接口。

后续联接应由岛主逐个世界主动选择，先预览将公开的造物和玩法，再确认发布，并可随时取消。公开内容应单独生成，排除私人备份、世界标识、录音、对话、回放和未选择的造物。浏览其他岛屿和玩家互动分别设计权限。
