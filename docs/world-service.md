# 世界引擎与智能服务 v1

游戏负责编辑、验证、执行、反馈和存档。智能服务可以建议造什么、怎样组合规则。玩家使用哪个服务，不改变世界的结算方式。无需账号或服务也能用内置指令、造物库和法则编辑器。

## 先跑一个回合

在[开发环境](development.md)安装依赖后，运行 `pnpm check:contracts`。它向模拟服务请求一盏夜灯，解析蓝图和关系，验证夜里亮、白天熄灭，并覆盖停用、拒绝旧请求和未知版本。无需密钥。对应的服务输出是以下完整字符串。

```text
@@reply {"en":"A night lamp.","cn":"夜灯"}
@@blueprint {"kind":"nightLamp","title":"夜灯","en":"Night lamp","template":"lamp","defaults":{"provides":"light"}}
@@world
[{"op":"create","kind":"nightLamp","id":"porch"},{"op":"relate","id":"afterDark","control":{"to":"porch.lit","value":true,"mode":"while","when":[{"read":"sky.night","op":"eq","value":true}]}}]
```

回复文字不证明已经成功。引擎解析提案、核对对象和容量、试运行并提交。世界继续推进时，关系才会按条件改变灯的状态。重复使用被占用的实例 ID 会失败。每次创作请使用当前场景中未占用的 ID。

## 如何判断协议成熟度

[README 简表](../README.md#六类开放协议)记录当前阶段。评估时先界定一类协议覆盖的主要用途，再按顺序检查下表。每一阶段都需要前面阶段的证据。局部扩展点单独列在“已有能力”，不据此提高整类协议的评级。

| 阶段 | 贡献者要能验证什么 |
| --- | --- |
| P1 已定义 | 能查到字段、含义、输入输出及无效输入示例 |
| P2 可执行 | 引擎能执行合法输入，拒绝非法输入或安全回退，结果有测试可复现 |
| P3 可组合 | 可用不同造物、能力或条件重组玩法，无需为每种搭配新增专用逻辑 |
| P4 可扩展 | 开发者能按公开接口替换或扩展主要行为，用同一组用例验证，无需修改引擎的结算逻辑 |
| P5 稳定兼容 | 有明确的版本与兼容承诺、迁移说明和跨版本回归，旧作品可持续使用 |

**为什么法则是 P3，行动是 P2？** 入夜条件和点灯效果可以自由组合，换一个已支持的条件仍能驱动灯。居民虽然可以替换目标选择策略，但这只覆盖行动的一步。独立实验中的多步规划尚未接入正式居民。

评估智能水平时，固定场景和规则，再比较是否达成目标、耗费多少步、遇阻后能否调整。改动影响阶段或适用范围时，按[协议文档同步约定](../CONTRIBUTING.md#协议文档同步)在同一 PR 更新证据与简表。

### 当前范围与后续扩展

| 协议 | 主线已有 | 仍待完善 |
| --- | --- | --- |
| 造物 | 蓝图、部件、造型修订 | [可编辑装配](https://github.com/mu-2025/guji-island/issues/67) |
| 能力 | 声明、可见性、库存核对与显式接线计量 | [通用端口和单位](https://github.com/mu-2025/guji-island/issues/62) |
| 法则 | 条件、优先级、定时任务，照明和冷藏的例外及局部改写 | 任意目标及复杂条件的自然语言改写 |
| 感知 | 视野、气味与有限记忆 | [经历追溯和重置](https://github.com/mu-2025/guji-island/issues/63) |
| 行动 | 可替换的目标选择、寻路与避险 | [多步行动和中断恢复](https://github.com/mu-2025/guji-island/issues/91) |
| 反馈 | 核对移动、捕食及单份交付，追溯已接线设备的供电与保鲜 | 任意多步任务的组合条件 |

## 六类协议详解

[README 简表](../README.md#六类开放协议)概括当前可用范围。造物、能力、法则描述世界，感知、行动、反馈描述居民与世界的交互。六类约定共用引擎，只有部分数据经网络传输。

- **世界服务 HTTP v1** 传递创作、定向返修和英语助手请求。看[接入方式](#选择接入方式)和[请求格式](#同源-http-接口)。
- **本机居民接口 v1** 只在引擎内同步调用。看[目标选择示例](engine-development.md#本机居民接口-v1)。创作服务能看到的场景摘要不能当作居民的感知范围。

### 造物协议

[蓝图](../src/engine/living/blueprint.ts)定义造物种类。[实例操作](../src/engine/types.ts)把它放到岛上。以夜灯为例，`nightLamp` 是种类，`porch` 是实例。另一盏同款灯可以使用相同的种类和不同的实例 ID。重名时必须确认要改哪一个对象。

| 字段 | 含义 |
| --- | --- |
| `kind`、`title`、`en` | 种类标识、中文名、英文名 |
| `template`、`parts` | 可从 `windmill`、`lamp`、`animal`、`food` 模板起步，或描述部件、父子关系、位置与旋转轴 |
| `defaults`、`anatomy` | 实例的默认属性和动物的身体特征 |

[提案解析器](../src/engine/proposal.ts)接收下列标记。使用稳定标识绑定对象，[提交前](../src/engine/revisions.ts)还会核对引用。自定义脚本只在受限的 QuickJS Worker 内运行。

| 标记 | 用途 |
| --- | --- |
| `@@reply` | 给玩家的回复及可选的英语建议 |
| `@@blueprint` | 用模板或部件定义造物种类 |
| `@@asset` | 提供自定义造型定义和脚本 |
| `@@revise` | 为指定实例修订造型 |
| `@@rule` | 定义带脚本的法则 |
| `@@reuse` | 复用已有法则并重新绑定对象 |
| `@@world` | 列出本轮希望执行的操作，例如 `create`、`change`、`move`。放在最后 |

### 能力协议

用 `defaults.provides` 声明用途。多个能力名用逗号分隔。引擎的 [semanticView 和 offers](../src/engine/living/semantics.ts) 结合可见性、存量和状态判断当前可用的能力。

```ts
// lamp 是上面创建的 porch 实例，tree 是当前世界的一棵果树。
offers(lamp, "light"); // 检查它是否提供照明能力
attr(lamp, "lit");     // 检查此刻是否亮着
offers(tree, "food");  // 还需要可见、新鲜、可食用且有实际存量
```

夜灯可以提供照明，白天也可能熄灭。食物须有 `servings` 或 `fruit`，并检查 `fresh` 和 `edible`。不能只给空物件贴上食物标签就让居民进食。通用端口和单位见 [#62](https://github.com/mu-2025/guji-island/issues/62)。

### 离线端口实验

[#62](https://github.com/mu-2025/guji-island/issues/62) 的 [v1 声明](../src/contracts/ports.ts) 与[执行器](../src/engine/living/ports.ts)仅供可信的合成场景显式调用。没有给现有世界安装新能力或新增 HTTP 用途。下例让已登记的用电设备接收同组发光花或萤火虫提供的光，供给者每次消耗一份储量。换名字、换造型或只增加标签都不能增加库存。

```json
{
  "version": 1,
  "resources": [
    {"key":"light","unit":"pulse","capacity":10},
    {"key":"reserve","unit":"charge","capacity":5}
  ],
  "recipes": [{
    "id":"absorb","capability":"glow","target":{"group":"sources"},
    "when":"always","range":0.5,"duration":1,
    "spend":[{"owner":"provider","key":"light","unit":"pulse","amount":1}],
    "give":[{"owner":"actor","key":"reserve","unit":"charge","amount":1}]
  }]
}
```

1. `enroll` 只在场景初始化时调用。每个实体保留自己的 `stock_*` 余额与 `unit_*` 单位，初始为 0 也要声明。绑定可指定 `{id,binding}`，或按已登记的组动态选择。重新创建同名同 ID 的实体必须重新登记。名称和外观不用于识别。
2. `inspectPorts` 只读。策略只收 `view`，可见且可达的候选带有格数、站位、耗时、前置、消耗和效果。诊断留给本机。观测之外的实体和存量不会进入提案。语义标签、同名属性、临时覆盖值不能当作余额。日间和夜间按世界时钟复核。
3. `nominate` 只指定版本、世界分钟、行动者和候选 ID。每分钟重新提交。`usePort` 在当前地形上复查距离和库存。持续行动需连续满足条件，缺席一整步会中断进度。仅完成时一次写入全部变化并返回足迹编号。例如两份申请争一份光，先完成的一方得到 1，另一方得到缺货回执，不会部分扣账。
4. 一份目录最多 32 种资源和 32 个动作，每类用量最多 8 项。余额是 0 到 100000 内的整数，容量、消耗和增加量为正，单位须完全一致。作用距离是 0 到 2 个世界单位，耗时为 1 到 1440 个世界分钟。最多提供 32 个候选，截断时返回 `exceeded`。没有使用者、实际库存或执行声明时不发放资源。

运行 `node scripts/check-ports.mjs` 查看正反例。单步调用由合成场景调度，原有自主居民、网格外的自由移动、存档和电路继续走原路径。能力编辑、自动发现和正式居民接入尚未完成。

### 短局的电力分配

在[无风之夜](../examples/habitat/windmill/scenario.ts)中，玩家确认这项本机调整后，下一分钟优先给冷藏供电。房前灯与冷藏各申请 1 单位，风车只提供 1 单位。引擎给冷藏 1，灯 0，余额 0。改成 `post.lit` 则相反，`null` 表示同级轮换。未知端口拒绝，原世界不变。

```json
{"op":"priority","first":"catch.chilled"}
```

- 这是二维实验场的输入，不属于 HTTP v1。预览用副本，确认仅改配置。手动换线用 `{"op":"wire","port":"post.lit","device":"beacon"}`，设备为 `null` 表示断开。设备须提供对应的 `light` 或 `cooling` 能力。连接跟随稳定标识，重命名无影响，移除设备后要重新接线。
- [Circuit v1](../src/contracts/electricity.ts) 随世界保存。每个世界分钟取各已连接电源的实际功率比例乘以额定容量，逐个向下取整后相加。同一设备或输出端口不能接两次。每份容量与用量是 1 到 10000 的整数。每类最多 32 项。没有 `circuit` 的世界沿用直接关系。
- 物理产电后、生态推进前，[供电结算](../src/engine/living/electricity.ts)按优先级 10 到 0 分配，同级按端口标识轮换。有支出才推进轮换位置。每个端口一次领取足额或 0，余量不跨分钟。未连接、对象缺失、能力不匹配、没有可保鲜库存或规则暂停时不申请。规则对相应端口的覆盖仅作请求，采用胜出规则的优先级。
- `advance` 可向调用方的第七个参数追加一份 `PowerBill`。它记录起始分钟、各电源供给、总供给、余额及各端口的申请、实得、原因和先获电的端口。未供电的路灯会影响显式关联的夜路速度。鲜度由现有生态系统扣减。测试见 [check-power.mjs](../scripts/check-power.mjs)。

每个电源的 `Supply.status` 区分已采样（`measured`，可能为零）、断开（`disconnected`）、缺失（`missing`）、不可见（`hidden`）和功率不可用（`unavailable`）。后四种供给为零，不引用风力作为供电前因。只有实际参与供电竞争的设备才把优先级选择列为前因。即使没有供给，账单仍会保留当时的申请和优先级。非风力电源的一次性赋值或累加会留下持久写入的足迹编号，临时覆盖到期后可继续追到原写入。重新赋值会替换这个引用。

### 从同一快照重试

下面这份[离线短局记录](../examples/habitat/windmill/retry.ts)从 19:00 推进到 19:32。第 1152 个世界分钟是 19:12，副本只在这一刻调整一次优先级，随后按原顺序重放已确认的其他操作。

```json
{"version":1,"minute":1172,"actions":[],"choice":{"minute":1152,"first":"catch.chilled"}}
```

`actions` 按时序保存 `{minute, change}`，`change` 是已确认的[短局调整](#短局的电力分配)。`choice` 可省略，提供时只允许在已结算分钟的起点更换一次优先级。版本不符、嵌入运行结果、时间倒置或未知设备会拒绝加载。范围为 32 分钟、96 次操作，文件最多 64 KiB。读取和预览均不调用服务。

原局 19:15 到家、鲜度 0%。副本 19:19 到家、鲜度 52%。只比较共同快照、相同时段的结果。未知到家时间不参与作差。重试从[快照副本](../src/engine/snapshots.ts)开始，不改原存档。测试见 [check-retry.mjs](../scripts/check-retry.mjs)。

### 法则协议

[Control](../src/engine/living/programs.ts) 描述条件与效果。一次任务用 `task`，持续关系用 `relate`。下面是夜灯提案中的关系，目标灯必须已存在或在同一提案中先创建。

```json
{
  "op": "relate",
  "id": "afterDark",
  "control": {
    "when": [{ "read": "sky.night", "op": "eq", "value": true }],
    "mode": "while",
    "to": "porch.lit",
    "value": true
  }
}
```

- `when` 最多六个条件。默认全部成立，`any: true` 表示任一成立。比较支持 `eq`、`gt`、`gte`、`lt`、`lte`，除相等外都要求数字。
- 任务模式有 `once`、`hold`、`every`。关系模式有 `while`、`enter`、`exit`、`every`、`event`。
- `to` 指定目标字段，`value` 给出值。`effect` 支持临时覆盖 `overlay`、赋值 `set` 和累加 `add`。`while` 与 `hold` 只允许覆盖。天亮后释放夜灯的覆盖，不强制把其他规则的结果改成熄灭。
- `minutes`、`interval`、`delay`、`cooldown` 按世界分钟计算。`limit` 控制次数，`priority` 范围为 0 到 10。不同模式的组合限制见调度器。照明和冷藏的持续关系还能[修改一项法则](#修改一项法则)。

### 修改一项法则

[本机法则提案 v1](../src/contracts/relations.ts) 可由手动设置、有限离线短句或模拟服务给出。下面两项依次预览并分别确认，先建立冷藏优先关系，天黑且有人在外时例外，再只把期限改为两晚。

```json
[
  {"version":1,"op":"add","field":"chilled","target":"catch","value":true,"when":"always","unless":"nightOutside","priority":5},
  {"version":1,"op":"patch","id":"command1","patch":{"duration":{"kind":"nights","count":2}}}
]
```

对应的离线短句是 `Keep food cold unless someone is outside after dark.` 和 `Only for the next two nights.`。指定时刻也能单独修改，例如 `改到 19:06`。这是[受限语法](../src/engine/phrases.ts)，无法完整表达时保留原世界。示例里的目标和法则标识来自合成短局，其他世界应使用本地候选。

- [预览](../src/engine/relations.ts)接收单项提案。新增指定 `lit` 或 `chilled`，`value` 为运行或暂停。可指定 `target` 和固定观察居民 `subject`，不指定居民时观察当前所有可见步行居民。距离可用住处小于 0.25 个世界单位时视作在家。
- 对象或法则不唯一会返回 `choose` 与候选标识，选定后重新预览。`same` 和 `reject` 不可提交。仅 `ready` 返回前后值、目标和冲突提示。确认前用 `verifyRelation` 核对世界版本与绑定，再由本机操作提交。多个规则指向同一端口时仍由调度器裁定。法则不能替代接线或发放电量。
- `patch` 每次只改期限、优先级、启停、条件或例外其中一项。没有指明法则且存在多个候选时不得猜测。删除引用对象会停用关系，同名新对象不会接手。撤销修改只恢复法则配置，已经发生的足迹、消耗与时间不回退。
- 编译沿用 `relate` 的 `while` 模式。`when` 与 `unless` 合计最多 6 个测试。例外全部成立时释放请求，原配电顺序和其他规则仍有效。`until` 是不含该分钟的绝对截止时刻。`nightOnly` 为真时只在 19:00 至次日 06:00 生效。夜晚数为 1–7，当前已入夜时计入这一晚。也可设置 1–14400 分钟、今天尚未过去的时刻或长期。
- 本机提案与 HTTP v1 分开。直接把 `amend` 或新增的作用范围字段放进未确认的创作回复会被拒绝。短局记录只保存已确认的结构化修改和撤销操作，不含输入原文。用 [check-relations.mjs](../scripts/check-relations.mjs) 复验手动、离线、模拟服务、旧档、重名和两个完整昼夜。

### 下雨时点灯

**天气属于世界环境。** 当前天气由 `sky(w).weather` 给出。玩家说 `Make it rain.`，内置指令会提交一次环境变更。要让一盏已经存在的灯以后逢雨就亮，另用一条持续关系读取天气。假设门灯 ID 为 `porch`，以下对象是 `@@world` 操作数组中的一项。

```json
{
  "op": "relate",
  "id": "rainLight",
  "control": {
    "when": [{ "read": "sky.weather", "op": "eq", "value": "rain" }],
    "mode": "while",
    "to": "porch.lit",
    "value": true
  }
}
```

这条关系只匹配 `rain`。如果希望暴风雨也亮灯，可以把 `when` 改为两项，分别匹配 `rain` 和 `storm`，并在 `control` 中加 `"any": true`。雨停后引擎释放临时覆盖，其他光源或规则仍可让灯亮着。

**居民避雨走另一条路径。** 自主居民在雨天和暴风雨中都有避雨需求。小屋提供 `shelter`，居民感知到它后才有相应候选。选择目标、走向目标和到达目标分别由策略与引擎处理。门灯亮灭不证明居民已经到达。参见[同一场雨的两条路径](engine-development.md#同一场雨的两条路径)。

### 感知协议

下面三个例子是同一个合成场景里的连续步骤。[感知模块](../src/engine/living/perception.ts) 根据视野、遮挡、气味和有限记忆收集线索。引擎筛出当前可选目标，向本机策略提供 [Observation](../src/contracts/resident.ts)。小熊附近有鱼和苹果，远处未感知的蜂蜜不会出现在候选中。

```json
{
  "version": 1, "actor": "cub", "minute": 540,
  "candidates": [
    { "target": "fish", "need": "eat", "steps": 1, "score": 166, "observedAt": 540 },
    { "target": "apple", "need": "eat", "steps": 1, "score": 140, "observedAt": 540 }
  ]
}
```

`minute` 是当前世界分钟，`observedAt` 是观察到目标的时间，`steps` 是路径格数，`score` 是基础评分。示例分值随场景和评分实现变化。候选中不含完整世界、路线或脚本。

### 行动协议

[本机策略](../src/engine/living/brain.ts)可以选苹果，即使鱼的基础评分更高。返回的 `Decision` 必须匹配这一步的版本、居民和时间，并且目标与需求必须成对出现在候选中。

```json
{ "version": 1, "actor": "cub", "minute": 540, "target": "apple", "need": "eat" }
```

可选需求为进食、饮水、休息、避雨、取暖或拜访。紧急避险由引擎优先处理。返回空选择、过期目标或错误版本时，回退到基础选择。策略不能写入坐标或提前扣库存。正式多步行动见 [#91](https://github.com/mu-2025/guji-island/issues/91)。

### 多步行动实验

在[合成果园](../examples/habitat/orchard.ts)运行 `node scripts/check-journey.mjs`。调用方从同一个合成世界读取[端口声明](#离线端口实验)，交给 [#94 的参考规划器](../examples/habitat/planning.mjs)估计一条路线。预演只使用已观察的行动和余额副本。现有的游戏居民不会自动启用规划器，HTTP v1 也没有增加居民端点。

- [inspectJourney](../examples/habitat/journey.ts) 返回参考步骤、估计成本、候选和拒绝原因。只有 `view` 与单个需求的副本传给可替换的本机选择函数。它只能提交当前行动者和分钟下的候选 ID。错误、过期、越权或无结果时回退到本地参考步骤。
- `journeyMinute` 只接受关闭自动生活、没有法则脚本和活动程序的独立空白合成世界。每步最多 8 名不同居民，同步观察，按标识排序并按世界分钟轮换顺序。每人最多移动或操作一次。玩家正在控制、跟随有效目标或由动态物理接管时让行，紧急避险优先。步末由游戏的 `advance` 推进一次。
- 估计距离来自实际网格，耗时按当前速度和行动时长计算。上一分钟正在进行的操作只有在原地连续执行时才抵扣已经花费的时间。预演也要检查库存上限。每次最多 32 个动作、8 层和 256 次展开，预算耗尽有明确结果。估计不保证未来没有阻挡或抢占。
- 合成场景从第 1 列出发，经过第 2 列的桶架、第 4 列的水井和第 7 列的树。正常速度走 6 格，用 7 分钟取桶、取水、浇树、等待、进食，共 13 分钟。等待期间不预扣，成熟后才减少湿润量并增加果实。最后实际减少一份果实，增加一个合成饱腹点。这里的饱腹点是实验库存，与原居民的饥饿值分开。
- 回执 `moving`、`working`、`blocked`、`held`、`fleeing` 不转移库存。`completed` 表示本次交易实际完成，目标是否达成要重新核对余额。两人争用同一份资源时，后来者可能收到 `shortage`，下一分钟才改选。封路、井空、目标移除和新捷径都有独立回归。

### 反馈协议

[结算模块](../src/engine/living/settlement.ts)复核占位、距离、目标和实际库存。调用方传入 `receipts` 后，就能读到这一世界步的 `Receipt`。在这个例子中，小熊实际吃掉一份苹果。

```json
{ "version": 1, "actor": "cub", "minute": 540, "intent": "eat", "target": "apple", "result": "consumed" }
```

| `result` | 实际发生的事 |
| --- | --- |
| `idle` | 没有沿路径移动或使用目标 |
| `held` | 自主行动受限，例如被锁定或已有玩家指令 |
| `blocked` | 下一格被占用 |
| `moving` | 已经移动，仍在途中 |
| `unavailable` | 目标、距离或存量不满足执行条件 |
| `reached` | 到达非取食目标 |
| `consumed` | 实际扣掉一份食物 |

**计量电路的证据。** [分配记录](../src/engine/living/meter-events.ts)在结算后写入世界足迹。每个 `Trace` 使用同一世界内的 `no`、`time` 和 `parents`。端口最近一次实际结果由 `World.evidence` 指向，法则请求引用 `Program.event`，食物损失在生态系统实际扣减后记录。记录不决定资源是否可用。已消耗的鲜度不会因停用关系而恢复。

[只读查询](../src/engine/causes.ts)沿父事件编号查找，最多读最近 180 条、每条 5 个前因，默认返回 16 项，最高 32 项。无父事件且标记 `basis: "observed"` 是已知起点。旧记录没有明示来源或脚本内部证据不完整时标为未知。缺失或重复编号返回 `missing`，不根据名称或同一分钟的其他记录推测。每分钟最多为 12 个端口附加详情，超出部分仍然正常结算。

上表只说明当前自主行动。玩家指令另有[本地回执](../src/engine/outcomes.ts)，沿用服务 v1。字幕、朗读、足迹和对话依据同一条执行记录。存档中的可选 `orders` 保存跟踪进度，旧档无需迁移。读档与回放无需再次请求服务。

以 [#75 的合成场景](../scripts/check-outcomes.mjs) 为例，选中兔子说 `Walk over to the lamp.`。即使服务回复已经到达，引擎仍按下表处理。

| 场景 | 回执 |
| --- | --- |
| 普通聊天或请求澄清 | `chat`，保留问答 |
| 行动请求只有 `@@world []` | `failed`，没有可执行操作 |
| 新法则等待口令 | `waiting`，提示口令。法则名称、台词和触发次数均不证明到达 |
| 给兔子设置 `move` 目的地 | `queued`，包括世界暂停时 |
| 绑定的兔子实际迈步 | `running`，核对同一目标的实时距离和高度 |
| 走到灯旁 | `completed`。若目标移除、行动中断或连续 30 个模拟步没有移动，报告失败。等待口令与暂停不计时 |
| 换成 `Deliver one fruit to the warehouse.` | 靠近仓库只算 `partial`。同一条法则在交付距离内使双方的基础库存分别减一、加一，并在本步结算后仍成立，才确认交付 |

当前支持可唯一绑定的英文单句、选中后的短指令、一次移动、跟随和单条法则。交付核对 `fruit` 或 `servings`，不自动搬运资源。捕食沿用追逐、接触、合嘴和移除猎物的结算。复杂组合只报告可核实的编辑或规则状态，暂不推断任意脚本的最终目标。

运行 `pnpm check:contracts` 复验上面的[夜灯提案](../scripts/check-world-service.mjs)和[小熊选择](../scripts/check-contracts.mjs)。运行 `pnpm check:collection` 还可检查资源竞争、记忆隔离与失败路径。

## 选择接入方式

- 直接使用[第三方模型或本地 Agent](providers.md)。轻量版的自定义 HTTPS 接口支持 Chat Completions。其他协议可以编写适配器。现有用户无需改地址或存档。
- 自行托管服务时，使用 `VITE_WORLD_SERVICE=v1 pnpm build:lite` 构建客户端，并在同源提供下述 POST 接口。仅构建静态文件无法提供推理能力。该选项只控制入口，不能填写地址、密钥或凭据。普通构建没有本站入口。
- 托管版优先展示本站 AI。勾选同意并启用前不发送请求，启用仅本页有效，支持暂停和切换。已有模型不会自动改道。服务异常时保留内置玩法，不转投其他服务。录音与听写另行授权。

## 连续对话

从一条纯问答点「回复」并勾选「连续对话」。例如先说 `My favorite color is purple.`，打开连聊，接着说 `Actually, green instead.` 和 `What color did I choose?`。每次仍需玩家主动发送。问答成功后自动引用刚提交的回答，最多接着回复 5 次。普通模式的 `Continue.` 恢复时间，连聊期间则交给 AI。没有对应操作的行动指令仍按原反馈规则判断。

- `replyTo` 携带最初目标、上轮请求和回答、可选的对象。完整版及轻量版自选模型通过 `conversation` 按顺序附带本段更早的 0～4 组 `{request, answer}`，不重复上轮。示例最后一问的 `conversation` 含紫色那轮，`replyTo.request` 为改成绿色的原话。
- 本站 AI 的同源 HTTP v1 只收 `replyTo`，不含中间轮次，`conversation` 和 `recent` 保持为空。轻量版不会从存档提取其他历史。完整版仍有最近世界事件，普通发送仍带最近 5 轮。
- 取消勾选退回单次引用，点 × 退出回复。切换世界或轻量版连接、刷新、执行世界操作或用完次数后不再自动引用。联网失败后可重试，不额外消耗次数。开关与额外引用只在内存中，普通对话记录仍按原规则保存。旧问答不授权删除、追捕等行动。
- `pnpm check:contracts` 使用模拟服务核对引用顺序、次数上限、撤销勾选、故障重试和连接隔离。模型如何回答取决于所选服务。

## 同源 HTTP 接口

[请求和响应类型](../src/contracts/world.ts)定义网络字段。[居民目标选择与回执](engine-development.md#本机居民接口-v1)是独立的本机接口，两者分别演进。

`POST /api/world/v1`，请求与响应均为 UTF-8 JSON。客户端不附带 Cookie、API 密钥、模型名和系统提示，不接受重定向。服务端负责校验来源、限制大小和频率、管理费用及上游配置。不要将这个接口做成可指定任意上游的代理。

| 请求 | 必填字段 |
| --- | --- |
| 创作或修复 | `version: 1`、`kind: "create"`、`text: string`、`scene: string`。scene 是序列化的 JSON 对象，最长 524288 个 JS 字符。普通请求带当前场景、选中项和可选的明确引用。自动修复只带 repair.models |
| 英语助手 | `version: 1`、`kind: "study"`、`mode: "translate" / "ideas" / "coach"`、`input: string`，最多 32000 个 JS 字符。内容遵循[英语助手格式](../service/study.json) |

成功返回 200 和 `{"version":1,"output":"..."}`。创作输出为上面的多行协议，最多 245760 个 JS 字符。英语输出为 JSON 对象的字符串，最多 16000 个 JS 字符。响应体最多 2000000 字节，客户端超时 120 秒。不支持流式分片协议。错误用非成功状态码，如 400 输入无效、429 超额、503 服务不可用。未知版本拒绝处理，破坏兼容的改动另开版本。

浏览器仅发送当前岛所需的摘要、引用及相关代码，不发送存档、历史列表或录音。所有输入包括用户代码均视作数据，服务端不得执行。模型输出仍需经过本地校验，脚本只能进受限 QuickJS Worker。新增字段时先补合成正反例与旧版兼容检查。不要将真实请求或用户世界放进回归用例。
