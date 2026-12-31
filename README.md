# 咕叽岛·造物计划

**用英语，创造你的世界。** · Guji Island: Project Genesis

[在线试玩](https://guji-island.online/) · [游戏架构](#游戏架构) · [六类协议](#六类开放协议) · [开发分工](#开发分工) · [一起共建](#一起共建) · [本地运行](#本地运行) · [更新记录](CHANGELOG.md)

咕叽岛是一款开源的单人 3D 沙盒游戏。点「进入小岛」，在底部依次输入两句话，看看夜空里多了什么。

- `Make it night.` 让小岛入夜。
- `Add a sky whale.` 让一只星空鲸游过夜空。

![初始小岛上，咕叽和两只绒团站在橡果屋前](docs/island.png)

在线版无需登录。打开「万物 → 从造物库添加 → 组合」，试试「星空鲸的金色雨」。选中小鲸，点「轻触」，它会再撒下一场金星。[内置造物和互动组合](docs/collection.md)都能直接玩。

点一下树、动物或浮洲，看见「已选中」后，说或输入 `Make it bigger.` 就能把它变大。点名字看详情，点空白处取消选择。默认拖动只旋转视角，点「编辑」才能拖动物体，摆好后点「完成」。

想自己定规则？[接入 AI](docs/cloudflare.md#浏览器语音和-ai) 后，试试 `Create a flower that glows only when it rains.`，再用 `Make it rain.` 和 `Stop the rain.` 看看花会不会随雨亮起、熄灭。

## 游戏架构

**协议定义能表达什么，引擎决定能执行什么，智能负责选择怎么做。** 本仓库包含完整游戏、世界引擎和基础决策逻辑。外部智能服务可选。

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

小熊发现了鱼和苹果。协议规定怎样描述候选食物、目标和结果。小熊根据饥饿程度、路程和风险选择苹果，这是**行动提案**。引擎核对距离和库存，实际扣掉一份苹果后才返回**进食回执**。

**智能水平**看小熊选得好不好，例如路被堵住后能否找到别的食物。开发者可以替换选择策略。即使两只小熊都选了最后一个苹果，引擎也只允许其中一只吃到。

### 六类开放协议

**协议成熟度**看开发者能用现有接口做到哪一步。P1 已定义 → P2 可执行 → P3 可组合 → P4 可扩展 → P5 稳定兼容。下表按主线可复验的能力评估。

| 协议 | 阶段 | 已有能力 | 下一步 |
| --- | --- | --- | --- |
| [造物](docs/world-service.md#造物协议) | P3 可组合 | 用蓝图和部件造一盏灯，再修改造型 | 可编辑装配 |
| [能力](docs/world-service.md#能力协议) | P2 可执行 | 判断果树是否还有可食用的果实 | 通用端口与计量单位 |
| [法则](docs/world-service.md#法则协议) | P3 可组合 | 把入夜条件和点灯效果连成规则 | 例外与局部改写 |
| [感知](docs/world-service.md#感知协议) | P2 可执行 | 通过视野、气味和有限记忆发现食物 | 经历追溯与重置 |
| [行动](docs/world-service.md#行动协议) | P2 可执行 | 选择目标、寻路和避险，目标选择策略可替换 | 多步计划与中断恢复 |
| [反馈](docs/world-service.md#反馈协议) | P2 可执行 | 区分移动、受阻和实际进食等单步结果 | 长任务完成核验 |

[世界服务 HTTP v1](docs/world-service.md#同源-http-接口) 支持创作、造型修复和英语助手。[居民接口 v1](docs/engine-development.md#本机居民接口-v1) 在本地同步运行。v1 是接口版本，P1–P5 是[成熟度分级](docs/world-service.md#如何判断协议成熟度)。

### 开发分工

| 你想改变什么 | 从哪里开始 |
| --- | --- |
| 增加一种动作，或修改输入、输出和失败条件 | 先写[协议与示例](docs/world-service.md#六类协议详解)，再实现校验 |
| 让动作真正生效，处理碰撞、争用或扣减 | 改[世界引擎](src/engine/rules.ts)和[行动结算](src/engine/living/settlement.ts) |
| 让居民选得更好，或让创作服务更懂玩家 | 改[本地决策](src/engine/living/brain.ts)或[接入自己的服务](docs/providers.md) |
| 让玩家能编辑规则、看懂结果、撤销操作 | 改[游戏界面](src/ui/)，用引擎记录的事实展示结果 |

**交接前**运行 `pnpm check:contracts`，核对同一起点、同一提案在不同接入方式下的执行结果是否一致。断开服务后，已保存的规则也应继续运行。

[首批可独立领取的任务](docs/engine-development.md#从哪些任务开始) · [造物引擎总计划](https://github.com/mu-2025/guji-island/issues/57) · [协议文档同步约定](CONTRIBUTING.md#协议文档同步)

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
