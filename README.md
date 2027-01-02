# 咕叽岛·造物计划

**用英语，创造你的世界。** · Guji Island: Project Genesis

[在线试玩](https://guji-island.online/) · [游戏架构](#游戏架构) · [小岛如何运转](#小岛如何运转) · [六类协议](#六类开放协议) · [一起共建](#一起共建) · [本地运行](#本地运行) · [更新记录](CHANGELOG.md)

咕叽岛是一款开源的单人 3D 沙盒游戏。点「进入小岛」，在底部依次输入两句话，看看夜空里多了什么。

- `Make it night.` 让小岛入夜。
- `Add a sky whale.` 让一只星空鲸游过夜空。

![初始小岛上，咕叽和两只绒团站在橡果屋前](docs/island.png)

在线版无需登录。打开「万物 → 从造物库添加 → 组合」，试试「星空鲸的金色雨」。选中小鲸，点「轻触」，它会再撒下一场金星。[内置造物和互动组合](docs/collection.md)都能直接玩。

点一下树、动物或浮洲，看见「已选中」后，说或输入 `Make it bigger.` 就能把它变大。点名字看详情，点空白处取消选择。默认拖动只旋转视角，点「编辑」才能拖动物体，摆好后点「完成」。

想自己定规则？[接入 AI](docs/cloudflare.md#浏览器语音和-ai) 后，试试 `Create a flower that glows only when it rains.`，再用 `Make it rain.` 和 `Stop the rain.` 看看花会不会随雨亮起、熄灭。

## 游戏架构

**协议定义能表达什么，引擎决定能执行什么，智能负责选择怎么做。** 本仓库包含完整游戏、世界引擎和基础决策逻辑。外部智能服务可选。

![咕叽岛三层架构。智能层选择怎么做，开放协议层定义能表达什么，开源世界引擎执行并验证结果。](docs/diagrams/01-architecture.png)

### 小岛如何运转

说一句 `Make it rain.`，就能让小岛下雨。**当前天气是世界引擎维护的环境状态。** 如果希望每次下雨都点亮门灯，就要加一条**法则**。画面里的雨滴和耳边的雨声，都跟随天气变化。

在下面的例子里，一只小熊正在屋外。下雨让它想找地方躲雨。它能否发现小屋、会不会选择去那里、最后有没有到达，是三个不同的问题。

### 六类开放协议

![雨天的小岛。小屋能避雨，门灯按法则亮起。小熊发现小屋后向它走去，反馈显示它还在路上。](docs/diagrams/02-protocols.png)

| 协议 | 它回答什么问题？ | 雨天的小岛 | 成熟度 |
| --- | --- | --- | --- |
| [造物](docs/world-service.md#造物协议) | 岛上有什么？ | 建一间小屋，把同一款[可编辑翼片](docs/world-service.md#可编辑翼片)装到屋前转轴和两只动物身上 | P3 可组合 |
| [能力](docs/world-service.md#能力协议) | 物件能提供什么？ | 让照明和冷藏[共享有限库存](docs/world-service.md#造物能力与库存)，用井水和月光[跨日种植](docs/world-service.md#跨日种植)，或用[风轮带动升降台](docs/world-service.md#风轮与升降台) | P3 可组合 |
| [法则](docs/world-service.md#法则协议) | 什么条件会触发变化？ | [说或写一句法则](docs/world-service.md#用一句话定法则)，可区分某位居民和所有居民，核对后保存。高级设置可用[中英文短句](docs/world-service.md#修改一项法则)安排照明和冷藏，[预演半小时内的目标](docs/world-service.md#在岛上预演法则)，对比鲜度与到家时间，再用[跨岛玩法包](docs/world-service.md#跨岛玩法包)带到另一座岛 | P3 可组合 |
| [感知](docs/world-service.md#感知协议) | 居民知道什么？ | 小熊记得小屋的位置，居民会根据[近期经历](docs/world-service.md#近期经历与改选)换一处取用果实或补充电量 | P3 可组合 |
| [行动](docs/world-service.md#行动协议) | 居民打算做什么？ | 居民会[取桶打水、浇树等果](docs/world-service.md#居民的本地目标)，发现有现成果实时可以改道 | P3 可组合 |
| [反馈](docs/world-service.md#反馈协议) | 实际发生了什么？ | [只问不改岛，换题不带旧问答](docs/world-service.md#持续对话)。[内存滑动窗口保留近期对话](docs/world-service.md#上下文与新话题)。核对改色结果后能[接着调亮屋顶](docs/world-service.md#接着改屋顶)，[跟进行动](docs/world-service.md#跟进行动)时看实际位置与库存。可主动[保存、纠正或忘掉本岛记忆](docs/world-service.md#咕叽记住的事)。从[俯视图定位到三维](docs/world-service.md#同一座岛的两种视角)，在[资源分析](docs/world-service.md#游戏内资源分析)里查看[本机记录](docs/world-service.md#本机资源记录)与直接原因，试改冷藏时长并核对目标，在官网可逐次确认后查看条件预测。[给小岛定目标](docs/world-service.md#给小岛定目标)，预演[传动对三项目标的影响](docs/world-service.md#最后两份电)，从同一起点重试并比较两次结果 | P2 可执行 |

**门灯亮了，不代表小熊已经到家。** 即使附近没有小屋，灯也会按规则亮起。小熊只有真的走到小屋旁，引擎才会报告到达。

**协议成熟度**衡量接口能支持哪些用法。P1 已定义 → P2 可执行 → P3 可组合 → P4 可扩展 → P5 稳定兼容。**智能水平**看居民如何选择，例如遇到堵路能否改走另一条路。

[雨天示例与协议详解](docs/world-service.md#下雨时点灯) · [升降台、果树和居民怎样分最后两份电](docs/world-service.md#最后两份电) · [系统如何配合](docs/engine-development.md#系统与协议) · [成熟度分级](docs/world-service.md#如何判断协议成熟度)

官网用[自选 API 密钥](docs/cloudflare.md#创作模型)接入模型。本机轻量版还支持[订阅授权](docs/providers.md#本机轻量版连接-codex)。自托管可选用[世界服务 HTTP v1](docs/world-service.md#同源-http-接口)进行创作、造型修复和英语学习。[居民接口 v1](docs/engine-development.md#本机居民接口-v1) 在本地运行。断开服务后，保存好的规则仍能继续生效。

**持续和咕叽对话。** 启用 AI 后直接接着说即可，无需切换单次或连续模式；选中岛上物体只是指明目标，不会打断对话。当前页内存滑动窗口会自动保留最近最多 6 轮问答，刷新、换岛、切换 AI 或在对话顶部点「新话题」后清零，不把旧存档历史静默外发；已确认且未暂停的[本岛记忆](docs/world-service.md#咕叽记住的事)摘要会随完整版与轻量版自选 AI 请求自然协同（暂停即停，本站 AI 与自动修复不发送，接入自选 AI 时明确告知发送范围）。详见[各类 AI 会收到哪些问答](docs/world-service.md#持续对话)。

选中初始小屋 Nest，说 `My favorite color is purple.`，接着问 `What color did I say?`。想换成绿色，直接说 `Actually, green instead.`。小屋这时还没变。再发 `Use that color for the roof.`，游戏会核对提案。改成绿色后会显示 `Nest's roof is now green.`，可以撤销。

### 可选云存档

默认构建无需账号，存档保留在浏览器。接入[云存档接口](docs/world-service.md#可选云存档接口)的站点可在游戏内打开「我的世界」，选择「登录 / 注册」。登录后可在「云存档」新建或续玩，也可以选择「同步这座岛」创建云端副本，原岛留在本机。换设备前在「我的世界」选择「保存并返回」。两端进度冲突时先导出本机副本，避免丢失更改。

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

**听写原声**默认不保留。可在「我的世界 → 设置」开启本机留存。浏览器听写只返回文字。回放支持补录，导出视频会带上所选录音，选「仅音效」可去掉人声。世界备份不含录音。

**AI 接入和原声外发**默认关闭。轻量版同意云端听写后，松开发送时会将本句录音交给 Cloudflare Whisper 或你选择的[自选听写服务](docs/providers.md#自选听写服务)。浏览器听写可能使用在线服务。启用 AI 后，服务商可能收到指令、对话和场景信息并收取费用。[本地接入指南](docs/providers.md) · [在线版设置与隐私](docs/cloudflare.md#浏览器语音和-ai)

---

[行为准则](CODE_OF_CONDUCT.md) · [私下报告安全问题](SECURITY.md) · [构建与发布](docs/releases.md) · [GNU GPL v3](LICENSE) · [第三方声明](THIRD-PARTY-NOTICES.txt)
