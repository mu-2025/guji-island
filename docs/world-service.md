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

## 六类约定

| 边界 | 输入和结果 | 当前可执行的依据 |
| --- | --- | --- |
| 造物 | `@@blueprint` 定义种类，`@@world` 中的 `create` 建实例。修改已有对象要指明实例 ID | [Blueprint](../src/engine/living/blueprint.ts)、[parse](../src/engine/proposal.ts)、[prepare](../src/engine/revisions.ts) |
| 能力 | 通过 `defaults.provides` 等声明能力，`offers` 按状态判定。标签无法代替库存、可见性或可食性 | [语义计算](../src/engine/living/semantics.ts) |
| 法则 | `task` 表示任务，`relate` 建持续关系。条件读取对象字段，按模式、优先级和时间结算。世界分钟与现实时间不同 | [Control 与调度](../src/engine/living/programs.ts)、[例子](living-world.md) |
| 感知 | 居民按视野、遮挡、气味与自身记忆得到线索。创作服务收到的场景摘要不能充当居民的全知视野 | [observe 与 Mind](../src/engine/living/perception.ts) |
| 行动 | 造物服务给出 `Change[]`，居民在本地提出目标与路径。执行时重验占位、目标、库存和可达性 | [Change](../src/engine/types.ts)、[操作](../src/engine/changes.ts)、[居民结算](../src/engine/living/settlement.ts) |
| 反馈 | 区分提案、提交与实际完成。按足迹、关系计数与对象状态判断结果。失败、部分完成和等待不能据回复推断 | [世界推进](../src/engine/rules.ts)、[模拟用例](../scripts/check-living.mjs) |

表中类型为当前引擎接口。v1 网络只传创作、定向返修和英语助手请求。居民规划、感知和执行反馈仍在本机，不逐帧上传，不把内部 TypeScript 对象当作稳定的网络格式。运行 `pnpm check:collection` 还会验证资源竞争、记忆隔离、改选和失败路径。

## 选择接入方式

- 直接使用[第三方模型或本地 Agent](providers.md)。轻量版的自定义 HTTPS 接口支持 Chat Completions。其他协议可以编写适配器。现有用户无需改地址或存档。
- 自行托管服务时，使用 `VITE_WORLD_SERVICE=v1 pnpm build:lite` 构建客户端，并在同源提供下述 POST 接口。仅构建静态文件无法提供推理能力。该选项只控制入口，不能填写地址、密钥或凭据。普通构建没有本站入口。
- 托管版优先展示本站 AI。勾选同意并启用前不发送请求，启用仅本页有效，支持暂停和切换。已有模型不会自动改道。服务异常时保留内置玩法，不转投其他服务。录音与听写另行授权。

## 同源 HTTP 接口

[请求和响应类型](../src/contracts/world.ts)定义网络字段。[居民目标选择与回执](engine-development.md#本机居民接口-v1)是独立的本机接口，两者分别演进。

`POST /api/world/v1`，请求与响应均为 UTF-8 JSON。客户端不附带 Cookie、API 密钥、模型名和系统提示，不接受重定向。服务端负责校验来源、限制大小和频率、管理费用及上游配置。不要将这个接口做成可指定任意上游的代理。

| 请求 | 必填字段 |
| --- | --- |
| 创作或修复 | `version: 1`、`kind: "create"`、`text: string`、`scene: string`。scene 是序列化的 JSON 对象，最长 524288 个 JS 字符。普通请求带当前场景、选中项和可选的明确引用。自动修复只带 repair.models |
| 英语助手 | `version: 1`、`kind: "study"`、`mode: "translate" / "ideas" / "coach"`、`input: string`，最多 32000 个 JS 字符。内容遵循[英语助手格式](../service/study.json) |

成功返回 200 和 `{"version":1,"output":"..."}`。创作输出为上面的多行协议，最多 245760 个 JS 字符。英语输出为 JSON 对象的字符串，最多 16000 个 JS 字符。响应体最多 2000000 字节，客户端超时 120 秒。不支持流式分片协议。错误用非成功状态码，如 400 输入无效、429 超额、503 服务不可用。未知版本拒绝处理，破坏兼容的改动另开版本。

浏览器仅发送当前岛所需的摘要、引用及相关代码，不发送存档、历史列表或录音。所有输入包括用户代码均视作数据，服务端不得执行。模型输出仍需经过本地校验，脚本只能进受限 QuickJS Worker。新增字段时先补合成正反例与旧版兼容检查。不要将真实请求或用户世界放进回归用例。
