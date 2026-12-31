# 咕叽岛·造物计划

**用英语，创造你的世界。** · Guji Island: Project Genesis

[在线试玩](https://guji-island.online/) · [迁移旧站存档](docs/cloudflare.md#存档和域名) · [游戏架构](#游戏架构) · [一起共建](#一起共建) · [本地运行](#本地运行) · [更新记录](CHANGELOG.md)

咕叽岛是一款开源的单人 3D 沙盒游戏。点「进入小岛」，在底部依次输入两句话，看看夜空里多了什么。

- `Make it night.` 让小岛入夜。
- `Add a sky whale.` 让一只星空鲸游过夜空。

![初始小岛上，咕叽和两只绒团站在橡果屋前](docs/island.png)

在线版无需登录。打开「万物 → 从造物库添加 → 组合」，试试「星空鲸的金色雨」。选中小鲸，点「轻触」，它会再撒下一场金星。[内置造物和互动组合](docs/collection.md)都能直接玩。

点一下树、动物或浮洲，看见「已选中」后，说或输入 `Make it bigger.` 就能把它变大。点名字看详情，点空白处取消选择。默认拖动只旋转视角，点「编辑」才能拖动物体，摆好后点「完成」。

想自己定规则？[接入 AI](docs/cloudflare.md#浏览器语音和-ai) 后，试试 `Create a flower that glows only when it rains.`，再用 `Make it rain.` 和 `Stop the rain.` 看看花会不会随雨亮起、熄灭。

## 游戏架构

**只用这个仓库就能运行和开发游戏。** 比如让一盏灯在夜里亮起。玩家可以自己连接条件与效果，也可以请已启用的服务提出方案。规则保存后，每次入夜都由小岛自己点灯，断网也能继续。

```mermaid
flowchart TD
    U["玩家输入与编辑器"] -->|手动编辑或内置指令| P["造物与法则提案"]
    U -->|玩家选择启用| S["可选的智能服务"]
    S -->|返回建议| P
    P --> V["本地校验与试运行"]
    V -->|通过后提交| W["世界引擎 · 时间、物理、资源与居民"]
    W --> R["画面、足迹、存档与回放"]
```

世界引擎负责判断动作能否执行、资源是否足够、实际发生了什么。居民在本地感知环境、选择目标并执行行动。开发者可以替换目标选择方式，或按[公开协议](docs/world-service.md)接入自己的创作服务。默认玩法和测试无需模型密钥。

安装依赖后，运行 `pnpm check:contracts` 验证离线行为和服务兼容性。要参与开发，请看[引擎分层与首批任务](docs/engine-development.md)和[造物引擎总计划](https://github.com/mu-2025/guji-island/issues/57)。

## 一起共建

下雨时，岛上还该发生什么？欢迎带着一句英语、一张造物草图或一段试玩反馈来群里聊，也可以[在 GitHub 提个想法](https://github.com/mu-2025/guji-island/issues/new/choose)。

| 咕叽口语公众号 | 咕叽岛共建群 |
| :---: | :---: |
| <img src="src/ui/guji-wechat.webp" width="171" alt="微信扫码关注咕叽口语公众号"> | <img src="src/ui/guji-group.webp" width="171" alt="微信扫码加入咕叽岛共建群"> |

群码过期时，给公众号发送 **「开源社群」** 获取新群码。

- 想把作品放进游戏？看看[如何添加造物和互动组合](docs/collection.md)。
- 开发者和 Agent 先看[产品原则](PRODUCT.md)、[视觉与交互规范](DESIGN.md)和[分级与 PR 示例](CONTRIBUTING.md#按影响分级)。
- 想改代码或文档？从[贡献指南](CONTRIBUTING.md)和[开发说明](docs/development.md)开始。
- 想写文章或拍短片？这里有[品牌理念与创作指南](docs/brand.md)。

## 本地运行

本地完整版支持离线游玩、接入本地模型、回放创作和录制短片。推荐让编程 Agent 按[安装指南](docs/agent-setup.md)完成设置，也可以手动启动。

准备 Git、Node.js 24、pnpm 11、Python 3.11+ 和支持 WebGL 2 的浏览器。

```sh
git clone https://github.com/mu-2025/guji-island.git
cd guji-island
pnpm install --frozen-lockfile
pnpm build
python3 guji_island.py
```

Windows 下将最后一行换成 `py -3 guji_island.py`。打开[本机小岛](http://127.0.0.1:4398/)，游玩时保留终端窗口。下次只需在项目目录运行最后一条启动命令。

**存档**保存在当前浏览器，按网址和端口分开。换设备、换网址或清理浏览器前，先到「我的世界 → 世界备份」导出，再在新环境选「导入副本」。备份不含录音。

**AI 接入和原声外发**默认关闭。轻量版同意云端听写后，点停止会将当句录音发给 Cloudflare Whisper。浏览器听写可能使用在线服务。启用 AI 后，服务商可能收到指令、对话和场景信息并收取费用。[本地接入指南](docs/providers.md) · [在线版设置与隐私](docs/cloudflare.md#浏览器语音和-ai)

---

[行为准则](CODE_OF_CONDUCT.md) · [私下报告安全问题](SECURITY.md) · [构建与发布](docs/releases.md) · [GNU GPL v3](LICENSE) · [第三方声明](THIRD-PARTY-NOTICES.txt)
