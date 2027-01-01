# 开源引擎迭代指南

从[总任务 #57](https://github.com/mu-2025/guji-island/issues/57)选择一项，按[贡献指南](../CONTRIBUTING.md)提交。**只克隆本仓就能开发、验证和交付游戏功能。** 所有示例使用合成世界，验收不需要账号、在线模型或另外的服务端实现。

## 第一次运行

安装 Node.js 24、pnpm 11 和 Python 3.11+。在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm check:contracts
pnpm build:habitat
```

打开 `builds/habitat/index.html`，试着挡住小熊去食物的路，再换一个可达的目标。这里可以暂停、单步和重置。改动前先在[已有实验场](living-world.md)复现，再用相同输入写回归。提交前仍需跑完整检查。

## 从哪些任务开始

先查[系统地图](systems.md)，确认主要修改位置和数据来源。按[总任务 #57](https://github.com/mu-2025/guji-island/issues/57)中的开放 Issue 确认范围。[首轮拆分草案](parallel-work.md)留作接口设计参考，开始前先跑已有场景。

- 执行结果见 [#116](https://github.com/mu-2025/guji-island/pull/116)，有限供给可用[无风之夜](living-world.md#无风之夜)复验。
- [#59](https://github.com/mu-2025/guji-island/issues/59) 可在短局查看[已记录的原因](world-service.md#从同一快照重试)，用不同优先级对比两个快照副本。
- [#61](https://github.com/mu-2025/guji-island/issues/61) 的自由试玩继续观察玩家是否会主动创造新规则。可使用[开场和匿名空表](playtest-guide.md)。自动回归只验证机制。
- 正式游戏从「我的世界 → 新建」进入果摊、果园、翼片或升降台。要对照多个系统共用一份库存，先跑[最后两份电](world-service.md#最后两份电)，再按下表定位。

## 系统与协议

**系统负责维护一类状态，协议规定其他系统怎样使用它。** 例如天气系统维护晴雨、风力和温度。下雨时点灯用法则协议，小熊找屋避雨会用到能力、感知、行动和反馈。建造或改造小屋和灯时会用到造物协议。

先找出哪项事实发生变化，再确定由谁写入、谁读取。表中列的是常见场景，协议可以跨系统复用。

| 要实现或排查的现象 | 主要归属与代码入口 | 关联协议与交接条件 |
| --- | --- | --- |
| 天气、昼夜与风力变化 | 世界环境 · [时钟和天气](../src/engine/types.ts)、[气候校验](../src/engine/properties.ts)、[自然变化](../src/engine/ecology.ts) | 直接设置用环境操作。按条件反复生效用**法则**。其他系统读取当前有效值 |
| 放置小屋、改灯的外形 | 造型与实例 · [蓝图](../src/engine/living/blueprint.ts)、[修订](../src/engine/revisions.ts) | **造物**定义种类、部件和实例身份。换外观不应改变已有绑定 |
| 小屋能否避雨、果树能否供食 | 对象语义 · [能力查询](../src/engine/living/semantics.ts) | **能力**区分声明和当前可用性。食物还要检查库存、新鲜度与可见性 |
| 下雨点灯、碰撞触发机关 | 条件与调度 · [任务和关系](../src/engine/living/programs.ts)、[接触计算](../src/engine/living/physics.ts) | **法则**读取天气或接触事实。物理模块判断有没有碰撞，调度器判断是否触发 |
| 风车转动，路灯亮起 | 动力与关系 · [物理计算](../src/engine/living/physics.ts)、[供电示例](../examples/habitat/scenes.ts) | **能力、法则**。具有 `windRotor` 属性的风车按风力计算功率，关系再读取功率。显式接线的端口通过[计量电路](world-service.md#短局的电力分配)竞争电量 |
| 雨天作物生长、果实可吃 | 植物生态 · [生长与成熟](../src/engine/ecology.ts) | 内置生态按时间、天气与温度推进。**能力**查询成熟后的实际存量。玩家另加条件效果时再用**法则** |
| 同一份原料给谁用 | 库存 · [能力与补给](../src/engine/living/abilities.ts)、[升降台](../src/engine/living/transmission.ts)、[配方](../src/engine/living/cultivation.ts)、[居民](../src/engine/living/ports.ts) | **能力、行动、反馈**。按顺序复核供给者、绑定、单位与余额。预演只在副本执行。查看实际完成的种植周期和居民回执 |
| 跨岛重绑或换装 | 实例 · [玩法包](../src/engine/playsets.ts)、[部件](../src/engine/living/fittings.ts)、[传动绑定](../src/engine/living/hoist.ts) | **造物、能力**。换造型保留身份，拆下重装后重新选择。换岛按可用能力绑定目标，库存与经历留在原岛 |
| 小熊发现食物或住处 | 居民观察 · [线索与记忆](../src/engine/living/perception.ts) | **能力、感知**。目标在岛上存在，不保证居民知道它。先看视野、遮挡、气味和历史线索 |
| 居民选目标、寻路与避险 | 居民决策 · [选择与路径](../src/engine/living/brain.ts) | **感知、行动**。策略从当前合法候选中选择，引擎保留紧急避险与路径控制 |
| 取桶途中改道或竞争后换目标 | 居民目标 · [任务](../src/engine/living/missions.ts)、[候选](../src/engine/living/decisions.ts)、[经历](../src/engine/living/experience.ts) | **感知、行动、反馈**。预演和选择不扣库存。近期经历来自真实结算，有数量和有效期限制 |
| 在俯视图追查三维中的停机 | 只读观察 · [地形与足迹](../src/engine/observation.ts)、[俯视图](../src/ui/Overview.tsx) | **感知、反馈**。按同一世界分钟和事件编号查证。切换视图不结算，历史快照只读 |
| 两只小熊争同一份食物 | 执行与结算 · [行动结算](../src/engine/living/settlement.ts) | **行动、能力、反馈**。先共同观察，再逐个复核占位、距离和库存。实际扣减后才返回 `consumed` |
| 指令捕食、追逐中断 | 指定目标任务 · [捕食](../src/engine/living/hunt.ts)、[世界推进](../src/engine/rules.ts) | **行动、反馈**。追到与吃掉是两个事实。捕食有独立任务和足迹，不套用自主居民的单步回执 |
| 雨滴、积雪、环境音与提示 | 表现层 · [场景](../src/art/stage.ts)、[声音](../src/audio/mix.ts)、[天气面板](../src/ui/Weather.tsx) | 画面与声音读取环境。雨声不是居民的感知输入，画面变化也不能代替行动反馈 |
| 存档、回放与恢复 | 持久化 · [存储](../src/engine/storage.ts)、[备份](../src/engine/backup.ts)、[回放](../src/cinema/player.ts) | 跨协议的基础设施。保存世界与规则，按需重放。当前居民单步回执由调用方收集，不自动随档保存 |

### 同一场雨的两条路径

一次天气变化可以同时影响物件和居民。以[雨天点灯](world-service.md#下雨时点灯)为例。

1. **改变环境。** [内置短句](../src/bridge/fast.ts)将 `Make it rain.` 解析为 `{"op":"env","data":{"weather":"rain"}}`。[天气面板](../src/ui/Weather.tsx)走相同操作。[环境变更](../src/engine/changes.ts)更新基础状态。世界也可按时钟自然变天。`sky(w)` 合并基础状态和临时效果，供其他系统读取。
2. **物件路径。** 关系检查 `sky.weather`。值等于 `rain` 时临时点亮 `porch.lit`。转晴后释放覆盖。如果只希望改变雨天点灯条件，改关系即可，不改天气演化或灯的造型。
3. **居民路径。** 自主居民的基础决策读取天气，在 `rain` 和 `storm` 下产生避雨需求。感知模块提供附近或记忆中的庇护所线索。居民在合法目标中选择，结算模块核对行动是否受阻、是否到达。天气是世界状态，当前 `Observation` 不直接包含天气字段。

[世界推进](../src/engine/rules.ts)先调度关系，再算物理、补货、接线供电及传动，随后推进生态和居民。自然天气切换发生在生态阶段，因此关系可能在下一步才读到新天气。排查时对照世界分钟和执行顺序，不以画面帧数判断。

**离线复验**　运行 `pnpm check:contracts`。测试使用一只不急于进食的小熊、三格外的小屋和默认关闭的灯。晴天不避雨，降雨后灯亮，小熊先移动后到达。放晴时灯恢复原状。换成暴风雨，居民仍有避雨需求，但只匹配 `rain` 的灯不亮。没有小屋的对照场景中，灯仍会亮，居民不能报告到达该屋。

### 怎样拆一项需求

例如“下雪时温室给幼苗保温”。这是拆解示例，尚未定义新的温室功能。

- **环境与物理**维护当前天气和温度。若已有状态足够，直接复用。
- **造物与能力**定义温室的部件、服务范围和供热条件。先明确没有能源时会怎样。
- **法则与生态**规定何时请求保温、实际能提供多少热量、幼苗如何生长。由一处结算能源。
- **居民与表现**按需要加入目标选择和行动回执。若没有居民参与，只展示温度与消耗即可，不必引入居民协议。

交接时给出同一份合成初始世界、触发操作、预期状态变化和一种失败情况。先核对引擎事实，再核对策略与显示。玩家改变规则、替换策略或断开可选服务后，结算仍遵守同一套约束。

## 改哪一层

| 边界 | 代码 | 维护原则 |
| --- | --- | --- |
| 输入和呈现 | [界面](../src/ui/)、[创作队列](../src/engine/queue.ts) | 收集意图、预览、处理取消和确认。展示可以核验的世界事实 |
| 可选服务 | [请求分发](../src/bridge/creation.ts)、[浏览器适配](../src/bridge/browserAI.ts)、[传输协议](../src/contracts/world.ts) | 处理连接、授权、传输和版本。服务只返回提案，不能持有世界写权限 |
| 造物与规则 | [提案解析](../src/engine/proposal.ts)、[变更](../src/engine/changes.ts)、[规则](../src/engine/living/programs.ts) | 在引擎内解释蓝图、核对绑定、执行条件。解析成功不等于已经执行 |
| 世界推进 | [advance](../src/engine/rules.ts)、[物理](../src/engine/living/physics.ts)、[生态](../src/engine/ecology.ts) | 推进时间和资源，处理冲突。界面刷新和外部服务不得重复推进 |
| 居民 | [感知](../src/engine/living/perception.ts)、[决策](../src/engine/living/brain.ts)、[结算](../src/engine/living/settlement.ts) | 同一世界步先观察，再选择，最后统一复核。策略不能指定实际扣减和最终坐标 |

改通用规则时先在无画面环境验证。仅在表现层需要时修改界面。若几位开发者都要改 `advance`，先在对应 Issue 给出最小输入、变更及期望结果，约定一处接入，其余 PR 用相同样例独立验证。

## 本机居民接口 v1

[类型定义](../src/contracts/resident.ts)供随项目编译的可信代码使用，不接受玩家传来的函数、URL 或脚本。该接口在本机同步调用，不属于 [HTTP v1](world-service.md)。保持旧调用方式即可使用默认行为。

| 数据 | 字段和约定 |
| --- | --- |
| 观察 Observation | `version: 1`、世界分钟 `minute`、居民 ID `actor`、`candidates`。每项含目标 ID、需求、路径格数、基础评分和上次观察分钟。不提供整个世界、名字、路线或脚本 |
| 选择 Decision | 原样回传版本、分钟和居民 ID，仅指定候选中的 `target` 与 `need`。不选择可返回 undefined。版本不符、过期、换人、目标不合法或同步异常均回退本地选择 |
| 回执 Receipt | 一名自主居民本步的实际结果，含版本、分钟、居民 ID、意图、可选目标和 `result`。由引擎产生，调用者按步收集，不写入存档或上传 |

下面的例子让居民在合格候选中选择路程最短的一项。调用处已经持有当前世界、造物库、法则报告和地形参数。

```ts
import type { Receipt, ResidentPolicy } from "../src/contracts/resident";
import { advance } from "../src/engine/rules";

const choose: ResidentPolicy = ({ version, minute, actor, candidates }) => {
  const first = [...candidates].sort((a, b) => a.steps - b.steps)[0];
  if (!first) return undefined;
  return { version, minute, actor, target: first.target, need: first.need };
};
const receipts: Receipt[] = [];
advance(world, library, reports, undefined, habitat, { choose, receipts });
```

遇到紧急避险时优先执行引擎的避险动作。目标选择不保证执行成功。回执中的 `idle` 表示没有沿路径移动或使用目标，`held` 表示自主行动受限，`blocked` 表示下一格被占，`moving` 表示已移动，`unavailable` 表示执行时目标、距离或存量不满足，`reached` 表示已到达非取食目标，`consumed` 表示实际扣掉一份食物。[有本地目标的居民](world-service.md#居民的本地目标)还可返回 `working`（操作中）或 `exchanged`（已结算）。回执只覆盖当前自主行动。玩家命令与长任务的完整结束条件仍由 #75 跟踪。

## 何时算通过

- [边界测试](../scripts/check-contracts.mjs)检查提案解析与世界推进的运行时依赖，验证断网、替换选择、失效选择回退、争抢和结果。禁止在这些核心模块引入界面、服务适配器和浏览器存储。
- [服务测试](../scripts/check-world-service.mjs)把同一夜灯提案从本地文本、模拟同源服务和模拟自定义接口交给引擎，比较两个时段后的完整世界。不同提案可以产生不同结果。
- 新字段先写单位、适用对象、默认值、失败行为、旧档和接口版本处理，再写合成正反例。破坏兼容的网络改动另开版本。任何可选服务都不能成为本仓安装、测试、合并或离线运行的前置条件。
