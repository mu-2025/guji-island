# 咕叽岛系统地图

[并行任务草案](parallel-work.md) · [按现象查代码](engine-development.md#系统与协议) · [六类协议](world-service.md#六类协议详解) · [开发环境](development.md)

**按系统划定修改范围，按协议约定输入和结果，按玩家能完成的事情验收。** 一场雨同时影响门灯、居民和声音。改雨声只需要声音系统，改下雨的时间要找环境系统，改“下雨时点灯”则要找法则系统。

下面按当前代码的职责整理出 18 个逻辑系统，便于安排工作。同一文件可能承担多项职责，系统数量也不等于需要的人数。编号仅用于文内引用。

## 先看数据怎样流动

```mermaid
flowchart TD
    INPUT["操作、短句或可选服务"] --> DRAFT["创作提案"]
    DRAFT --> CHECK["校验、试运行与冲突复核"]
    CHECK -->|通过后提交| WORLD["当前世界"]
    WORLD -->|读取| STEP["法则、物理、生态与居民"]
    STEP -->|结算| WORLD
    WORLD --> VIEW["画面、声音、对话与足迹"]
    WORLD --> SAVE["快照、存档与备份"]
    SAVE --> COPY["独立副本与回放"]
```

图中箭头表示数据流。代码有两个主要写入时机，排查问题时先区分是哪一个。

1. **玩家提交。** [Game.apply 与 Game.commit](../src/engine/game.ts) 可以直接处理简单操作。需要生成、确认或检查新造型的请求经过[创作队列](../src/engine/queue.ts)。提交时在副本上执行 `edit`、处理绑定，再替换世界。创建持续关系只说明关系已登记，不能证明它已经触发。
2. **世界推进。** [Game.step](../src/engine/game.ts) 取得脚本报告并复核当前版本。[advance](../src/engine/rules.ts) 依次调度声明式关系、应用脚本报告、结算关系、推进物理、标记捕食参与者、推进生态和居民、清理耗尽物件、更新附着关系、推进捕食并增加世界分钟。一次画面刷新可能推进零步或多步。

例如，自然变天发生在生态阶段，已采样的关系可能下一步才读到新天气。直接设置天气则先提交环境变更。不要在渲染或音频回调中补跑一次法则。

## 入口、创作与内容

| 系统与入口 | 依赖什么 | 负责交付什么 | 边界 |
| --- | --- | --- | --- |
| 01 交互与世界切换 · [页面](../src/main.tsx)、[操作区](../src/ui/Composer.tsx)、[世界面板](../src/ui/Worlds.tsx) | 当前世界、选中项、设置、输入状态 | 选择、编辑意图、暂停、确认、切换和取消 | 提交后读实际状态。按钮点击不等于行动完成 |
| 02 指令与创作队列 · [短句](../src/bridge/fast.ts)、[队列](../src/engine/queue.ts)、[提案解析](../src/engine/proposal.ts) | 01 的请求、选中对象、当前版本，必要时调用 03–05 | 本地指令或经过解析和验证的 Work，处理过期与重试 | 提交前复查目标。回复、台词和动画不能替代结算 |
| 03 可选服务接入 · [分发](../src/bridge/creation.ts)、[浏览器](../src/bridge/browserAI.ts)、[本机适配](../service/providers/) | 用户选择、连接状态、[传输格式](../src/contracts/world.ts) | 请求、取消、错误和提案文本，交回 02 | 不直接写世界。未授权不发送，切换服务不转发旧请求 |
| 04 造物与内容 · [蓝图](../src/engine/living/blueprint.ts)、[修订](../src/engine/revisions.ts)、[造物库](../src/collection/)、[配方](../src/engine/recipes.ts) | 02 的种类、实例和引用，已有库、空间和容量 | 造型、实例身份、部件、默认属性和重新绑定 | 外观与能力分开。能画出风车不等于能发电 |
| 05 脚本隔离与修复 · [法则执行器](../src/bridge/runner.ts)、[造型虚拟机](../src/bridge/art-vm.ts)、[修复](../src/repair/) | 受限输入、目标造型或法则、运行预算 | Worker 中的编译与运行结果、故障和待复核的修订 | 只向引擎交报告。玩家脚本不进主线程或服务端，修复不扩大原请求范围 |

## 世界模拟

| 系统与入口 | 依赖什么 | 负责交付什么 | 边界 |
| --- | --- | --- | --- |
| 06 时钟与环境 · [世界步](../src/engine/rules.ts)、[环境变更](../src/engine/changes.ts)、[自然天气](../src/engine/ecology.ts) | 世界分钟、种子、玩家设置、法则临时效果 | 昼夜、天气、风力、温度。其他系统通过 [sky](../src/engine/types.ts) 读取有效值 | 环境不决定灯亮不亮，也不控制雨声 |
| 07 指令任务与法则 · [关系调度](../src/engine/living/programs.ts)、[脚本结果](../src/engine/rules.ts) | 05 的报告、06 的状态、08 的接触、09 的能力 | 条件采样、持续效果、优先级、让位与释放 | 区分请求与实得。未来接入有限资源时，规则不直接发放资源 |
| 08 空间与物理 · [放置](../src/engine/position.ts)、[物理](../src/engine/living/physics.ts)、[地形与选址](../src/engine/library.ts) | 地形、尺寸、锁定、风力、当前作用效果 | 合法位置、接触、运动、风车转速与功率 | 产生物理事实。发电量不等于每个负载都拿到了电 |
| 09 能力与资源 · [能力查询](../src/engine/living/semantics.ts)、[居民结算](../src/engine/living/settlement.ts) | 04 的声明、可见性、实际库存、新鲜度、08 的输出 | 当前能提供的用途与可用条件。现有消费由对应执行路径核对和扣减 | 能力查询只读。共享电力分配尚待实现，见 [#58](https://github.com/mu-2025/guji-island/issues/58) |
| 10 居民感知与决策 · [线索](../src/engine/living/perception.ts)、[决策](../src/engine/living/brain.ts) | 06 的环境、08 的地形、09 的用途、需求与记忆 | 当前候选、目标和路径意图。可替换本机目标选择策略 | 候选只限可感知或记得的目标。选择不预扣资源 |
| 11 行动与导航 · [导航](../src/engine/navigation.ts)、[单步结算](../src/engine/living/settlement.ts)、[捕食](../src/engine/living/hunt.ts)、[群体](../src/engine/living/groups.ts) | 10 的意图或玩家指定的任务、占位、距离与现有库存 | 实际移动、占位、取食、失效、捕食结果和[单步回执](../src/contracts/resident.ts) | 同一对象同一步避免被重复移动。指定捕食和自主觅食各有执行路径，单步到达不等于长任务完成 |
| 12 植物与生态 · [生态推进](../src/engine/ecology.ts) | 环境、时间、冷藏状态、植物与邻近居民 | 鲜度、成长、成熟、繁殖和原有居民行为。协调群体和自主居民更新 | 生产与消耗分开核对。没有新循环时保留旧岛行为 |

## 记录、呈现与玩家工具

| 系统与入口 | 依赖什么 | 负责交付什么 | 边界 |
| --- | --- | --- | --- |
| 13 事件、足迹与对话 · [事件类型](../src/engine/types.ts)、[记录整理](../src/engine/records.ts)、[足迹](../src/ui/Chronicle.tsx)、[对话](../src/ui/Chat.tsx) | 02 的请求和回复、06–12 的已发生事实 | 事实、来源、可用父事件、历史查询与展示 | 缺少原因时保留未知。足迹、对话和本机单步回执不同，后者不自动入档 |
| 14 存档、撤销与分支 · [世界管理](../src/engine/game.ts)、[存储](../src/engine/storage.ts)、[备份](../src/engine/backup.ts)、[设置](../src/engine/settings.ts) | 世界、库、快照、版本及独立设置 | 保存、恢复、导入副本、撤销与容量管理 | 读取旧档不能暗改玩法。分支试算不写回原世界 |
| 15 场景与画面 · [舞台](../src/art/stage.ts)、[造型](../src/art/figures.ts)、[画质](../src/art/quality.ts) | 04 的造型、05 的渲染数据、世界位置和天气 | 3D 场景、镜头、动画、点选与画质适配 | 降级画质不改变世界步数和资源结果。拖动交给编辑操作提交 |
| 16 声音与语音 · [混音](../src/audio/mix.ts)、[听写](../src/ui/Dictation.tsx)、[朗读](../src/bridge/reader.ts)、[语音服务](../deploy/speech.mjs) | 06 的环境、玩家授权、声音偏好和待朗读文本 | 环境声、听写文字和朗读。确认后的文字交给 02 | 静音不改变天气。原声发送有单独的授权边界 |
| 17 英语学习 · [学习界面](../src/ui/Learning.tsx)、[英语适配](../src/bridge/english.ts)、[本地建议](../service/local_english.py) | 选中项、当前表达、主动请求、可选 03 和 16 | 例句、翻译、表达整理和跟读 | 学习建议不直接执行游戏操作。关闭助手仍可玩 |
| 18 回放与媒体 · [回放资料](../src/cinema/memory.ts)、[播放器](../src/cinema/player.ts)、[拍照](../src/ui/Photo.tsx)、[短片](../src/ui/Clip.tsx) | 14 的快照与回放资料、15 的画面和可选声音 | 观察过去、照片、导出短片与分享 | 回放与试改分支分开。重播不重新请求模型，不修改正在玩的世界 |

## 哪些地方最容易互相影响

| 共同入口 | 容易冲突的改动 | 建议的交接方式 |
| --- | --- | --- |
| [game.ts](../src/engine/game.ts)、[queue.ts](../src/engine/queue.ts) | 提案提交、文字反馈、存档和回放都经过这里 | 结果判断、展示与存储各自先用合成输入验证，再由同一份接入 PR 串起提交路径 |
| [rules.ts](../src/engine/rules.ts)、[ecology.ts](../src/engine/ecology.ts) | 调度、功率、保鲜、觅食有顺序要求 | 先写清读取哪一步的值和谁最终写入。改动世界步顺序时同时验证旧岛、暂停、快进和回放 |
| [types.ts](../src/engine/types.ts)、[contracts](../src/contracts/) | 引擎内部状态、本机策略和 HTTP 请求可能混用 | 新数据先附最小正例、拒绝例和旧值处理。内部字段不自动进入网络协议 |
| [实验场](../examples/habitat/)、[回归脚本](../scripts/) | 多人同时改主页面和测试入口 | 功能先放独立模块和场景，各自可单跑。接入时再挂到同一个入口和 CI |

**跨系统验证。** 安装依赖后先跑 `pnpm check:contracts`，再用 `pnpm check:collection` 覆盖物理、感知、资源竞争、捕食和合成规划。存储与语音的模拟回归包含在 `pnpm build:lite`。详细步骤见[贡献指南](../CONTRIBUTING.md)。构建、协议测试和发布流程属于所有系统共用的工程工具，正式部署另行决定。
