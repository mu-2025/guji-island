# 咕叽岛 · 开发说明

[首次构建与运行](../README.md) · [贡献指南](../CONTRIBUTING.md) · [接入 Agent 或 API](providers.md) · [主线构建与发布](releases.md)

## 一条指令如何改变世界

1. [Composer](../src/ui/Composer.tsx) 收集文字或用户主动录制的语音。[请求队列](../src/engine/queue.ts) 先尝试匹配已有口令和[本机短句](../src/bridge/fast.ts)。点击星光会跳过这一步。
2. 自由创作由 [protocol.ts](../src/bridge/protocol.ts) 整理相关物种、场景、最近的事件与对话。[本机服务](../guji_island.py) 校验请求来源和大小，调用一个[适配器](../service/providers)。
3. 网页解析返回文本，先在副本上应用变更。模型生成的造型和法则在 Worker 内的 QuickJS 环境中运行。校验和预加载完成后，队列复查等待期间的冲突，再提交到当前世界。
4. [存储层](../src/engine/storage.ts) 将世界与回放资料写入 IndexedDB。回放和手动修复使用独立副本。回放不请求模型。

### 自动修复造型

两版都在独立 Worker 内抽查本次 AI 新建或改造的造型，覆盖首帧、昼夜、静止和运动。若发现造型错误，[自动修复](../src/repair/automatic.ts) 将出错的造型代码、描述、默认参数与诊断一次性发回原模型，不重发录音、历史或世界。模型只能按造型标识替换代码。复验和预加载通过后，按原指令提交一次。失败时保留原世界，完整版还可从未完成草稿手动修复。

每次创作最多追加一次模型调用，可能计费。若未用掉这次机会，刚上岛一分钟内的动画故障可以使用它。此时要求仍在同一世界、没有后续提交且创作队列空闲。修复会在本机重放失败帧，成功后单独提交可撤销的造型修订。撤销、切换世界、导入、回放和刷新不会恢复这次机会。离线指令、传输错误和法则错误不发起自动修复。

`pnpm check:collection` 使用模拟回复和真实 QuickJS 检查修复范围、失败回退和取消。在独立端口打开轻量版首页，用临时浏览器档案执行 `playwright-cli run-code --filename=scripts/check-automatic-ui.js`，检查修复提示、原句保留、取消和刷新。测试拦截模拟接口，不连接真实模型。

本机服务仅供单人使用。不要把它代理到公网。修改脚本执行相关逻辑时保留时间、内存和几何预算，不要用页面的 eval 或外部工具执行生成代码。

## 生物与因果实验

[生物与法则实验场](living-world.md)介绍当前实现、能力范围和回测方法。执行 `pnpm build:habitat` 后可离线打开 `builds/habitat/index.html`。运行 `node scripts/build.mjs && node scripts/check-living.mjs --report` 导出本机合成回测明细。

## 设计提案

[造物、指令与世界法则](creation-and-causality.md)讨论造型、临时任务和长期因果关系的边界。可在浏览器单独打开[风车实验](../examples/windmill.html)，逐步验证指令到期、停用法则和手动控制的结果。

## 开发循环

- `pnpm build` 先运行 [scripts/build.mjs](../scripts/build.mjs)，将 Three.js 的子集打包成 QuickJS 需要的脚本文本，再运行 TypeScript 检查和 Vite 构建。修改 [scripts/library.mjs](../scripts/library.mjs) 后重新构建。生成的 `scripts/library.txt` 和 `dist/` 不入库。
- `python3 guji_island.py` 同时提供页面、Worker 和同源 API。使用 `GENESIS_PORT=4400 python3 guji_island.py` 可以在另一个端口创建独立测试环境。不同端口的浏览器存档不互通。
- `python3 -m unittest discover -s tests -v` 使用临时回环端口、模拟 API、合成的空白音频样本和本机程序验证数据边界。无需提供真实密钥。
- 修改界面后，至少在横竖两种窗口检查世界视图、输入、面板和操作反馈。试用 `Make it rain.`、撤销、刷新、导出和导入副本。再用示例 Agent 验证 `Bring the mist.`。

在独立端口打开轻量版首页后，使用临时浏览器档案运行 `playwright-cli run-code --filename=scripts/check-game-ui.js`。[游戏页检查](../scripts/check-game-ui.js)覆盖桌面、横屏手机、竖屏手机和窄窗口，验证打开侧栏后画布仍铺满窗口、操作控件不重叠、进入与退出沉浸模式的按钮位置一致，以及提示气泡可通过 Esc 关闭。

### 造物休眠、静态造型和异常

- 主场景隐藏造物时停止派发动画帧，保留已经创建的动画上下文。重新显示时以当前时间和实体状态更新，不补跑隐藏期间的调用。逐次累积状态的脚本会暂停累积。回放沿用独立的逐帧时序。进入世界时尚未显示的隐藏造物延迟到显示时加载。备份导入和新造物的安全校验仍然执行。
- 工厂没有返回动画函数、也没有提供 `update` 时，首帧通过校验后释放 Worker。移动、缩放、着色等由主场景处理。即使连续多帧静止，只要提供动画入口就继续运行，以保留延时、夜间和触发式动画。
- 在「万物 → 造物运行状态」查看当前场景。仅在查看时刷新诊断，不上传或写进存档。单次动画响应等待超过 1 秒或首次加载超过 8 秒会显示响应较慢。原有硬超时和修复入口继续生效。异常列表可跳转到造物详情。
- `pnpm check:collection` 包含[休眠和静态回归检查](../scripts/check-model-sleep.mjs)。在独立端口的轻量版首页使用临时浏览器档案运行 `playwright-cli run-code --filename=scripts/check-model-health.js`，验证隐藏后刷新、首次显示、响应延迟与超时定位。脚本仅在该测试页模拟丢失动画回包。

### 造物 Worker 池与页面可见性

- 页面按需创建最多 16 个造物 Worker。每个 Worker 同时只初始化一件造物，构造之间优先处理已在场的动画。每个造物持有独立的 QuickJS 运行时、上下文、全局对象、内存预算和执行时限。模型只能在沙箱中运行。法则和语音不进入此池。
- 模型实例的消息编号不复用。移除造物会取消排队任务、释放对应的运行时，最后一个使用者离开时关闭 Worker。脚本抛错或被 QuickJS 中断时只暂停该造物。若整个 Worker 无响应，主线程会替换它，忽略旧回包，在同组其他造物下次更新时按各自源码、当前时间和实体数据重建。此时脚本内部未存档的局部计数可能从头开始。
- 主画布依照页面可见性暂停，不依照键盘焦点。页面隐藏时停止调度主画布、暂停派发造物任务与主线程等待计时，已开始的沙箱任务仍受执行时限保护。恢复时重置画布和世界时钟的基准，不补跑后台时长。关页沿用原有存档流程，由浏览器回收页面资源。
- `pnpm check:collection` 包含[隔离与故障恢复检查](../scripts/check-model-pool.mjs)。在独立 Chrome 档案里另测一次真实标签页切换，确认 `document.hidden` 变为真、画布和游戏时间不再推进、回到前台后动画继续。检查同组异常、静态释放、清空世界和连续切换。浏览器自动化的焦点模拟可能导致两个标签都报告可见，不能据此认定后台测试通过。

### 性能监测

在「我的世界 → 设置」开启性能监测。默认关闭，按浏览器档案记住开关。面板不接收指针事件，沉浸模式下收起。切入后台时暂停采样，返回后重新计时。只保存开关，采样数据不写入存档或上传。

- 每秒读取主画布 Three.js 渲染计数的差值计算 FPS。暂停游戏时画布仍会刷新。绘制调用和三角形为最近一次主画面绘制的数据，不含阴影通道。JS 堆是浏览器提供的估算值，不代表 Worker、显存或页面的全部内存，无法读取时显示「—」。
- 造物 Worker 统计当前已启动的池内线程。动画、静态、休眠、加载和异常与「万物」使用相同的造物状态。选中已加载造物可查看其首次加载耗时。
- 运行上面的游戏页检查可验证默认值、开关持久化、沉浸模式、主控件避让和画布点击穿透。

### 画质档位与自动降级

「我的世界 → 设置 → 画面」提供自动、高、低三档，默认自动，按浏览器档案保存在设置库。高画质使用设备像素比上限 1.8 和 1536 像素阴影贴图；低画质使用 1.0 和 768 像素，减少高分屏像素与阴影通道开销。切换立即作用于主画布，不重载世界，也不写入存档或备份。

自动模式以 2 秒为采样窗口读取与卡顿提醒相同的帧率。连续两个窗口低于 24 FPS 时降到低画质并提示；在低画质下连续四个窗口达到 50 FPS 后尝试恢复高画质一次。若恢复后再次卡顿，则保持低画质直到手动切换档位或重新打开页面。暂停、切到后台和切换世界会清空未完成的采样窗口。性能监测面板显示当前档位；自动模式同时显示实际使用的级别。

### 大型场景渲染验收

`pnpm check:collection` 包含[合批回归检查](../scripts/check-batches.mjs)。主场景绘制时，几何完全一致且材质兼容的网格使用实例化。支持 `WEBGL_multi_draw` 的设备还能把不同形状的兼容部件装入同一批次。超出额外几何缓冲预算、透明、镜像、剪切、持续改写顶点或材质已分化的部件保留独立绘制。动画矩阵、颜色和可见性仍然按部件更新。原网格供点选、拖动、遮挡和回放使用。

手动回归用独立端口和合成档案，保持正常速度、实时阴影与默认画质。以下场景分别检查。

1. 保留种子 42 的小岛，按目录循环添加 120 件内置造物。再用 120 个不同的合成造型复测，每个造型含约 80 个活动部件，改变几何、排列和材质，避免仅修改名称。所有造型仍在 QuickJS 中运行。
2. 等待模型全部加载并预热，在 1080p 和高分屏下计时。统计主场景实际绘制的相邻间隔、平均 FPS、P95、超过 100 毫秒的次数和绘制调用数。浏览器帧回调包含跳过绘制的帧。测试时记录硬件和多次绘制扩展支持情况。
3. 在同一动画时刻比较直接绘制和合批绘制的三角形数和像素差异。开启「编辑」，单独拖动相同造型中的一个，检查隐藏、变色、透明、变形和删除后其余实例是否正常。切换世界后检查旧批次释放。

## 从旧版升级

已有克隆可在仓库根目录执行以下命令更新来源。请先保存本地改动。

```sh
git remote set-url origin https://github.com/mu-2025/guji-island.git
git switch main
git pull --ff-only
pnpm install --frozen-lockfile
pnpm build
python3 guji_island.py
```

为兼容已有脚本，旧的 `python3 genesis.py` 仍能启动同一服务。Project Genesis 的 `GENESIS_*` 环境变量、请求头和浏览器存储键保持不变。新版可以导入旧版世界备份。若希望在新端口使用原来的世界，请先在原地址导出备份，再到新地址导入副本。录音需另外保存。

## 可选的离线组件

基本游戏不依赖下列模型。若需要，使用独立的 Python 虚拟环境并自行准备兼容权重。项目不会自动下载权重。请先确认所选模型及音色的使用条件。

| 能力 | 本地文件与运行库 | 实现 |
| --- | --- | --- |
| 短句识别 | Apple Silicon，虚拟环境中安装 mlx-whisper 和 NumPy，`speech/` 下放兼容的 config.json 和 weights.npz | [live_audio.py](../service/live_audio.py) |
| 中译英、动态灵感和旧句润色 | Apple Silicon，安装 mlx-lm，`language/` 放兼容的 MLX 对话模型目录，包含 model.safetensors、配置与分词器 | [local_english.py](../service/local_english.py) |
| 英语朗读 | macOS 可使用系统英语音色。可选 kokoro-onnx、onnxruntime、NumPy，`speech_out/` 下放 model.onnx 和包含 af_heart、af_bella 的 voices.npz | [narrator.py](../service/narrator.py)、[neural.py](../service/neural.py) |

本机短句识别最多尝试 12 秒音频。若短句没有命中且语音接入已开启，创作服务会收到原声。翻译和朗读使用独立的本机组件，配置创作 API 不会开启这些功能。

## 提交前

请只提交可复现的源码和必要素材。个人实验放在忽略的 `private/` 中。检查 `git diff --cached`，移除配置、私人路径、令牌、日志、存档和录音。说明复现步骤时请用一个新世界和虚构的指令。

## 用户配置

[设置模块](../src/engine/settings.ts)按游戏档案打开独立的 `guji-settings-<profile>` 数据库，首页无需启动世界就能读取配置。新增偏好时在 `Settings` 里声明类型，用 `readSetting` 和 `writeSetting` 逐项读写。读取时校验值并提供默认值。传入 `undefined` 删除单项。首次建库时复制旧版中文显示、原声留存、音色和收藏词组，保留原来的 localStorage 数据。待重试的输入仍只在当前标签页暂存。

轻量版的 AI 配置由 [browserAI](../src/bridge/browserAI.ts) 管理。接口、模型和密钥一起用 Web Crypto 加密后作为一个条目写入，明文密钥不进入游戏状态或世界备份。验证时使用隔离端口、合成档案和模拟密钥。分别测试勾选和取消「记住配置」后的刷新、重新打开、切换档案、清除 AI 以及导入导出，确认没有自动调用模型。

## 存储和内存回归检查

「我的世界 → 设置 → 存储管理」可查看当前游戏档案中世界、快照、造物与法则库、回放和录音的用量。轻量版也可以从首页「AI 配置」打开。分类按 JSON 的 UTF-8 字节和音频文件大小估算，不含账号设置、索引和压缩开销。浏览器配额与用量覆盖整个网站，包含其他档案，可能和分类合计不同。用量达到配额的 80% 时会提醒备份。有效内容仍占空间，请保留重要世界的导出文件。

进入小岛约 20 秒后以及每累计 16 次媒体写入或快照淘汰后，游戏会尝试回收无引用的媒体。创作、回放、修复或选择时间分支期间会推迟清理。自动和手动清理在同一个读写事务内扫描所有世界和快照，保留分支、书签、未完成创作以及内存中撤销和重做需要的数据。只删除匹配已知格式且失去引用的回放、原声、补录及其字幕。无网页锁时只提供查看功能。清理不会删除世界、书签、造物库或偏好。存档版本无法识别时停止清理。

- `pnpm build:lite` 会运行 [合成存储测试](../scripts/check-storage.mjs)，检查连续 450 次写入、跨世界引用、旧书签、录音、清理前重新核对和异常数据保护。
- 在轻量版首页用独立测试档案运行 `playwright-cli run-code --filename=scripts/check-english-ui.js`，使用合成数据验证未配置提示、模拟翻译、灵感、表达复盘、刷新后的收藏及小屏滚动。
- 在单独端口打开轻量版首页，用临时浏览器档案运行 `playwright-cli run-code --filename=scripts/check-targeting.js`。检查点选、编辑开关、移动和取消选择，使用模拟听写和拦截的 AI 请求验证指令与回复的目标。
- 使用临时 Chrome 档案运行[进出岛压力测试](../scripts/check-lifecycle.js)。先在仓库根目录执行 `python3 -m http.server 42785 --bind 127.0.0.1 --directory dist-lite`。在另一个终端运行以下命令。测试会在独立档案中进出小岛 20 次，强制垃圾回收并统计 WebGL 上下文，再用 450 次内置天气指令验证回放数量和手动清理。无需配置 AI。

```sh
playwright-cli -s=guji-lifecycle open http://127.0.0.1:42785/ --browser=chrome
playwright-cli -s=guji-lifecycle run-code --filename=scripts/check-lifecycle.js
playwright-cli -s=guji-lifecycle close
```

## 岛上声音

- 轻量版使用 `src/audio/prompts.mp3` 和对应采样表。准备好本机 Kokoro、NumPy 与 ffmpeg 后，在获准合成时运行 `python3 -m scripts.prompt_voice`。只收录明确列出的公开提示，去除首尾静音，试听、核对元数据后再更新公开检查脚本中的摘要。配乐 cove、grove、dusk 和环境声 rain、wind、snow、waves、bolt、thunder 为本项目用 Sound 生成并剪辑的原创素材。
- `pnpm build:lite` 运行 Worker 模拟测试，验证请求来源、总量、每日重置、限流和故障处理。部署时从同一提交取出 `deploy/speech.mjs`，不向前端注入凭据。[云端朗读](cloudflare.md#云端朗读与费用)说明授权与额度。
- 在独立端口服务 dist-lite，每项测试分别使用新的临时 Chrome 档案打开首页。运行 `playwright-cli run-code --filename=scripts/check-island-audio.js` 检查内置提示、切换天气、静音和重载。运行 `playwright-cli run-code --filename=scripts/check-audio-loading.js` 检查声音失败重试、拒绝授权、云端预合成复用、限额降级和音量持久化。接口使用模拟响应，不消耗云端推理额度。
