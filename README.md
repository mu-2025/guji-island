# 咕叽岛·造物计划

**[▶ 在线试玩咕叽岛（轻量版）](https://island.musama.tech/)**　无需登录、克隆仓库或安装软件。

**Guji Island: Project Genesis** · 用英语，创造你的世界。

咕叽岛是一款用英语玩的单人 3D 沙盘游戏。点击「进入小岛」，输入 `Add a sky whale.`，一只星空鲸就会游到岛上空。再输入 `Make it rain.`，看看谁先跑去躲雨。

## 轻量版和本地完整版怎么选？

两个版本都能玩 **21 款内置造物和 7 组互动组合**，无需配置 AI。想发明新物种或用英语制定法则，再接入自己的 AI。

| | 在线轻量版 | 本地完整版 |
| --- | --- | --- |
| 开始游戏 | [打开浏览器直接玩](https://island.musama.tech/) | [安装并启动本地服务](#本地完整版快速开始)，内置玩法可离线使用 |
| 英语和语音 | 浏览器听写和朗读，支持情况因设备而异，也可打字 | 可配置本地语音识别、朗读和翻译模型 |
| AI 创作 | 在首页或游戏内配置支持跨域的 Chat Completions 接口，可在此浏览器记住配置 | 可接入 Codex、本地模型、自定义 Agent 或兼容 API |
| 扩展玩法 | 造物、组合、推演和时间分支 | 还可修复造物和法则、回放创作并录制短片 |

**想把小岛带到新网址或本地完整版？** 存档保存在当前浏览器，按网址分开。先在原网址选择「我的世界 → 世界备份 → 导出」，再到新网址或本地完整版选择「我的世界 → 世界备份 → 导入副本」。[从旧域名迁移存档](docs/cloudflare.md#存档和域名)

部分浏览器会使用在线语音服务。启用 AI 后，服务商可能接收创作指令和场景信息并计费。[了解轻量版的语音、AI 和隐私设置](docs/cloudflare.md#浏览器语音和-ai)

## 本地完整版快速开始

### 方式一 · 交给 Agent 安装（推荐）

如果你的编程 Agent 能在本机操作文件和终端，直接把下面整段发给它。

```text
请在我的电脑上安装并启动「咕叽岛·造物计划」。
请克隆 https://github.com/mu-2025/guji-island.git
如果已有副本，请复用它，保留我的改动和存档。
按 docs/agent-setup.md 检查环境、安装依赖、构建游戏，并创建本机启动入口。
优先接入我指定的模型服务，否则尝试本机 Codex 并选择可用模型。
需要登录时请让我本人授权。不要开启原声外发或发起付费测试。
暂时接不上模型也请先启动离线版。
请实际验证服务、打开游戏，并告诉我访问地址、AI 接入状态和下次怎么启动。
```

安装完成后，Agent 会给你一个本机地址。若选择 Codex，可能需要在浏览器里完成一次 ChatGPT 授权。请在官方页面操作，不要把密码、验证码或 API 密钥发给 Agent。

[查看 Agent 会执行的步骤](docs/agent-setup.md)

### 方式二 · 手动启动（无需 Agent）

准备 Node.js 24、pnpm 11、Python 3.11 或更高版本，以及支持 WebGL 2 的浏览器。基础玩法的本地服务只用 Python 标准库，无需安装 AI 工具。若已安装 Node.js 但没有 pnpm，可先运行 `npm install -g pnpm@11.22.0`。

**1. 获取游戏。** 以下两种方法任选一种。

- [下载源码 ZIP](https://github.com/mu-2025/guji-island/archive/refs/heads/main.zip)，解压后在包含 `package.json` 的文件夹里打开终端，直接跳到第 2 步。
- 已安装 Git 的用户可以打开终端，运行下面两条命令。

```sh
git clone https://github.com/mu-2025/guji-island.git
cd guji-island
```

**2. 安装并构建。** 首次安装需要联网，macOS、Linux 和 Windows 都运行这两条命令。

```sh
pnpm install --frozen-lockfile
pnpm build
```

**3. 启动本机服务。** 根据系统选一条命令。

| 系统 | 在项目目录运行 |
| --- | --- |
| macOS / Linux | `python3 guji_island.py` |
| Windows PowerShell | `py -3 guji_island.py` |

**4. 在浏览器打开 [http://127.0.0.1:4398/](http://127.0.0.1:4398/)。** 看到「初始小岛」后，在底部输入 `Make it rain.` 并按回车。如果开始下雨，就可以玩了。

游玩时保留终端窗口，按 `Ctrl+C` 关闭服务。下次只需要重复第 3、4 步。不要直接双击 `dist/index.html`。

## 在岛上的第一天

![初始小岛上，咕叽和两只绒团站在橡果屋前](docs/island.png)

| 想做什么 | 试一试 |
| --- | --- |
| 让一只孔雀开屏 | 输入 `Add a clockwork peacock.`，观察它的尾羽 |
| 让小鲸撒下金星 | 打开「万物 → 从造物库添加 → 组合」，选择「星空鲸的金色雨」。选中小鲸，点「轻触」再看一次 |
| 看看明早会怎样 | 点时钟，选「推演到明早」。打开「足迹」追溯变化，在「时光」里从过去分出另一座岛 |
| 把创作拍成短片（本地完整版） | 打开「对话记录 → 回放」，选择镜头、画幅和声音。没有本机配音时可选仅音效 |

| ![星空鲸宝宝](src/collection/images/whale.webp) | ![彩虹拱桥](src/collection/images/arch.webp) | ![踏步小象](src/collection/images/elephant.webp) | ![发条孔雀](src/collection/images/peacock.webp) |
| :---: | :---: | :---: | :---: |
| 星空鲸宝宝 | 彩虹拱桥 | 踏步小象 | 发条孔雀 |

「造物库」支持中英文搜索。「内置」和「组合」随游戏分发，「我的」只显示这个浏览器保存的个人造型。每座岛最多容纳 72 个物体，其中内置和自创造物合计最多 12 件。隐藏仍占名额，留在库里未放上岛的造物不占名额。

[探索全部互动组合和造物贡献方法](docs/collection.md)

## 本地完整版的 AI 接入（可选）

安装游戏的 Agent 和游戏里的 AI 可以分别选择。手动安装后也能随时接入模型。配置通过启动进程的环境变量生效，游戏不会自动读取 `.env`。

| 模式 | 适合谁 | 配置方法 |
| --- | --- | --- |
| `off`（默认） | 想先玩内置内容 | 无需配置 |
| `codex` | 已安装 Codex CLI，用 ChatGPT 账号登录 | [选择账号可用的模型](docs/providers.md#可选-codex-适配器) |
| `chat` | 有兼容 Chat Completions 的本地或远端服务 | [设置完整 API 地址和模型名](docs/providers.md#http-api) |
| `agent` | 想接入自己的程序或 SDK | [输入输出协议和离线示例](docs/providers.md#自定义-agent) |

改好配置后重启服务并刷新页面。[本机状态页](http://127.0.0.1:4398/status) 会显示当前模式。它只反映启动配置，无法确认模型能否完成创作。

接入后可以试试 `Create a flower that glows only when it rains.`，再用 `Make it rain.` 和 `Stop the rain.` 验证法则。咕叽提出问题时，点「回复」就能接着说。

**使用前请了解数据和费用。** 自由创作、追问和返修可能把指令、世界状态、近期对话及相关代码发送给配置的服务，并消耗额度。点星光会让下一句跳过本机快捷指令。向 AI 发送原声、在浏览器保留原声是两个独立开关，默认都关闭。[了解语音配置和排错方法](docs/providers.md)

## 存档与常见问题

- **上次的岛不见了？** 世界保存在浏览器的 IndexedDB。请使用原来的浏览器用户和同一个地址。`localhost`、`127.0.0.1` 和不同端口各有独立存档。
- **要换电脑或清理浏览器？** 先从「我的世界 → 世界备份」导出，在新环境里选「导入副本」。备份含文字、造型代码和回放数据，原声与补录需另外保存。只导入可信文件，不要公开上传个人备份。
- **本地页面打不开？** 确认 `pnpm build` 已成功、服务终端仍在运行，并使用终端打印的地址。若 Agent 更换了端口，游戏和状态页都用新端口。

## 参与开发

欢迎[报告问题或提议新玩法](https://github.com/mu-2025/guji-island/issues/new/choose)。提交代码请先看[贡献指南](CONTRIBUTING.md)和[行为准则](CODE_OF_CONDUCT.md)。安全问题请按[安全说明](SECURITY.md)私下报告。

所有改动通过 PR 进入 `main`。检查通过后，维护者可以自行 Squash 合并。每次合入都会[自动构建本地完整版和轻量版](https://github.com/mu-2025/guji-island/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush)，Cloudflare 单独发布。

[构建产物与发布步骤](docs/releases.md) · [更新记录](CHANGELOG.md) · [开发与升级说明](docs/development.md) · [Cloudflare 部署指南](docs/cloudflare.md) · [协作约定](AGENTS.md) · [造物库源码](src/collection) · [AI 适配器](service/providers)

## 许可证

[GNU GPL v3](LICENSE) · [第三方依赖声明](THIRD-PARTY-NOTICES.txt)
