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

| 可独立领取 | 第一份 PR 的范围 | 交付给后续开发者的证据 |
| --- | --- | --- |
| [#75 行动结果](https://github.com/mu-2025/guji-island/issues/75) | 先固定“回复说已到达，实际操作为空”的反例和成功捕食正例。区分聊天、等待、部分执行和真实完成 | 目标、预期动作、结束条件、实际变化和失败原因。覆盖只有台词、没有移动的情形 |
| [#58 有限供给](https://github.com/mu-2025/guji-island/issues/58) | 在现有二维实验场给一台风车接灯和冷藏箱，先做按分钟的分配与守恒。只计量明确接入的端口 | 同一合成岛只改变优先级，给出两种不同结果和供给、实得、让位、余额的逐步记录。旧岛保持直接点灯 |
| [#60 法则编辑](https://github.com/mu-2025/guji-island/issues/60) | 可以先用现有条件做预览、目标消歧、局部修改与撤销的合成示例。先约定输入和拒绝条件 | 只改一项不改变原目标、其他条件与历史。手动输入和模拟提案都能验证 |

**组合验收有先后。** [#59 因果追溯](https://github.com/mu-2025/guji-island/issues/59) 接入 #75 的实际结果与 #58 的供需记录。#60 用同一快照复验修改前后差异。[#61 自由试玩](https://github.com/mu-2025/guji-island/issues/61) 验证玩家是否能看懂一次意外、找到两种取舍并自创规则。没有试玩证据就保持开放。

第二阶段从 [#62 能力与行动](https://github.com/mu-2025/guji-island/issues/62) 开始。可以提前讨论能力单位、可用量和行动前置条件，等第一阶段验收后接入正式居民。#91 的多步行动、#63 的经验反馈复用同一份实际结果。之后验证跨日生态、跨岛复用、视图一致性、部件装配和机械传动，依赖关系见总任务。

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

遇到紧急避险时优先执行引擎的避险动作。目标选择不保证执行成功。回执中的 `idle` 表示没有沿路径移动或使用目标，`held` 表示自主行动受限，`blocked` 表示下一格被占，`moving` 表示已移动，`unavailable` 表示执行时目标、距离或存量不满足，`reached` 表示已到达非取食目标，`consumed` 表示实际扣掉一份食物。回执只覆盖当前自主行动。玩家命令与长任务的完整结束条件仍由 #75 跟踪。

## 何时算通过

- [边界测试](../scripts/check-contracts.mjs)检查提案解析与世界推进的运行时依赖，验证断网、替换选择、失效选择回退、争抢和结果。禁止在这些核心模块引入界面、服务适配器和浏览器存储。
- [服务测试](../scripts/check-world-service.mjs)把同一夜灯提案从本地文本、模拟同源服务和模拟自定义接口交给引擎，比较两个时段后的完整世界。不同提案可以产生不同结果。
- 新字段先写单位、适用对象、默认值、失败行为、旧档和接口版本处理，再写合成正反例。破坏兼容的网络改动另开版本。任何可选服务都不能成为本仓安装、测试、合并或离线运行的前置条件。
