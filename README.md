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

**智能层提出方案，开放协议让不同实现互相兼容，开源世界引擎负责执行和结算。** 只用这个仓库就能运行和开发游戏。

```mermaid
flowchart TB
    subgraph intelligence["智能层"]
        direction LR
        A["开源基础智能<br/>内置造物 · 居民决策"]
        B["第三方智能<br/>自选模型 · 自定义策略"]
        C["咕叽官方智能（可选）<br/>造物与法则建议"]
        A ~~~ B ~~~ C
    end
    subgraph protocols["开放协议层"]
        direction LR
        D["造物协议<br/>感知协议"]
        F["能力协议<br/>行动协议"]
        G["法则协议<br/>反馈协议"]
        D ~~~ F ~~~ G
    end
    subgraph engine["开源世界引擎"]
        direction LR
        H["物理计算<br/>生物运动<br/>渲染动画"]
        I["资源结算<br/>碰撞检测<br/>存档回放"]
        J["法则执行<br/>时间推进<br/>安全隔离"]
        H ~~~ I ~~~ J
    end
    intelligence --- protocols
    protocols <--> engine
```

比如，想让一盏灯只在夜里亮起，玩家可以自己连接条件和效果，也可以让已启用的服务提出方案。引擎检查灯是否存在、规则能否执行。规则保存后，小岛每晚都会自己点灯，断开服务也能继续。

### 六类开放协议

| 协议 | 小岛上的例子 | 当前完成度 | 待完善 |
| --- | --- | --- | --- |
| [造物](docs/world-service.md#造物协议) | 怎样造一盏夜灯？ | **可用** · 蓝图、部件、自定义造型与修订 | 可编辑装配 |
| [能力](docs/world-service.md#能力协议) | 树上还有果子可吃吗？ | **基础可用** · 能力声明、可见性与库存检查 | 通用端口与计量单位 |
| [法则](docs/world-service.md#法则协议) | 怎样让灯入夜自动亮？ | **基础可用** · 条件、优先级与定时任务 | 例外与局部改写 |
| [感知](docs/world-service.md#感知协议) | 小熊能发现哪些食物？ | **本机可用** · 视野、气味与有限记忆 | 经历追溯与重置 |
| [行动](docs/world-service.md#行动协议) | 小熊去找鱼还是苹果？ | **单步可用** · 选目标、寻路与避险 | 多步计划与中断恢复 |
| [反馈](docs/world-service.md#反馈协议) | 小熊吃到苹果了吗？ | **单步可用** · 移动、受阻与消耗回执 | 长任务完成核验 |

[协议详解与代码示例](docs/world-service.md)用一盏夜灯和一只觅食的小熊串起这六类约定。世界服务 HTTP v1 支持创作、造型修复和英语助手。[居民的感知、行动与反馈](docs/engine-development.md#本机居民接口-v1) 在本地运行，默认玩法和测试无需模型密钥。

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
