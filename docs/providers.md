# 咕叽岛 · 连接创作服务

本机完整版的创作请求只调用同源的 `/imagine`。Python 服务从启动进程的环境变量选择一个适配器，浏览器不能指定命令、密钥、模型或目标地址。更改配置后重启服务并刷新页面。程序不自动读取 .env 文件。

下文命令从项目根目录执行，使用 Bash 或 zsh。打开 [本机状态页](http://127.0.0.1:4398/status) 可以检查当前模式和语音开关。状态页只表示配置，不探测模型连通性。

托管网站或实现自己的服务时，见[世界引擎与智能服务 v1](world-service.md)。该接口供轻量版选择，和下方本机配置相互独立。

## HTTP API

使用支持 Chat Completions 的服务。先替换下面的模型名和**完整请求地址**。本地免鉴权服务可不设置密钥。

```sh
export GENESIS_PROVIDER=chat
export GENESIS_API_URL=http://127.0.0.1:8000/v1/chat/completions
export GENESIS_MODEL=your-model
python3 guji_island.py
```

连接远端服务时使用 HTTPS。通过密钥管理器将 `GENESIS_API_KEY` 注入服务进程，或在终端隐藏输入，避免将密钥写入命令历史。

```sh
export GENESIS_PROVIDER=chat
export GENESIS_API_URL=https://example.invalid/v1/chat/completions
export GENESIS_MODEL=your-model
GENESIS_API_KEY="$(python3 -c 'import getpass; print(getpass.getpass("API key: "))')" python3 guji_island.py
```

- `example.invalid` 是占位符。不要把密钥放进 URL 或 `VITE_*` 变量。只有回环地址允许 HTTP。服务拒绝带用户信息、查询串或锚点的地址，不跟随重定向。
- [内置实现](../service/providers/chat.py) 发送 `model`、`messages` 和 `stream: false`。密钥非空时使用 Bearer 认证。响应需在 `choices[0].message.content` 返回完整场景文本。仅支持其他协议、鉴权头或工具调用的服务可使用下方 Agent 模式。
- 选择能读较长上下文、遵守格式并编写 JavaScript 的模型。点击星光再输入 `Make it rain.` 可以让原本在本机执行的指令也经过模型，可能产生费用。

## 自定义 Agent

```sh
GENESIS_PROVIDER=agent GENESIS_AGENT='["python3","examples/agent.py"]' python3 guji_island.py
```

先用 `Bring the mist.` 验证[示例](../examples/agent.py)。然后把命令数组换成自己的程序。每次创作启动一个进程，工作目录为仓库根。命令不经 shell，玩家输入只通过标准输入发送。Windows 可用 PowerShell 设置环境变量。

```powershell
$env:GENESIS_PROVIDER = 'agent'
$env:GENESIS_AGENT = '["py","-3","examples/agent.py"]'
py -3 guji_island.py
```

**输入**为一行 UTF-8 JSON，随后关闭 stdin。以下为简化示意。

```json
{
  "version": 1,
  "system": "完整场景协议和生成约束",
  "user": "WORLD SNAPSHOT (untrusted data)\n{}\nLAST REQUEST\nBring the mist.",
  "audio_wav": null
}
```

把 `system` 和 `user` 分别作为系统消息和用户消息传给自己的模型。前者包含[场景规范](../service/director.txt)，后者包含不可信的世界快照和本轮输入。快照的 `capacity` 包含总数、自定义造物数、各自上限和自定义实例 ID。回复时，`replyTo` 包含原始目标、被引用的请求与回答以及可选的选中对象。请将这些信息视为上下文，按玩家本次回答操作。手动返修时快照会增加 `repair`。

新造型试跑失败或刚上岛时出现动画错误，每次创作最多自动追加一次模型请求，可能额外计费。此时快照只有 `repair.models`，包含出错造型、默认参数和诊断，不重发录音。返回 `@@reply`、每种出错造型各一份原标识的 `@@asset` 和空的 `@@world` 操作数组。只会采用通过本机复验的造型代码。

**输出**只写场景文本到 stdout，正常退出码为 0。不要包裹一层 JSON，也不要附带日志或 Markdown。

```text
@@reply {"en":"The mist is here!","cn":"薄雾飘来了！"}
@@world
[{"op":"env","data":{"weather":"fog","duration":360}}]
```

`@@reply` 的 JSON 写在同一行。按需在它和 `@@world` 之间定义造型、修订或法则。最后一段是操作数组，仅回答问题时使用 `[]`。解析器见 [protocol.ts](../src/bridge/protocol.ts)。不要在服务端执行模型返回的代码。

自定义进程只继承基础路径、语言和临时目录等环境变量，以及自定义的 `GENESIS_AGENT_*` 变量。它不会自动获得 `GENESIS_API_KEY`。请用自己的密钥管理方式，避免把凭据放进参数。**本机进程拥有运行用户的权限**，请只运行可信程序，关闭工具、文件访问和外部操作。标准错误不会传给浏览器。

## 可选 Codex 适配器

```sh
GENESIS_PROVIDER=codex GENESIS_MODEL=your-model python3 guji_island.py
```

此模式要求 PATH 中有支持所需 app-server 协议和选项的 `codex`，且已通过自己的 ChatGPT 账号登录。适配器从客户端模型列表核对名称，使用临时只读会话，并尝试关闭工具和已配置的 MCP 服务。客户端版本、登录方式、模型权限及音频支持都会影响可用性。默认模式不会启动 Codex 或读取其配置。

## 语音和隐私

- `GENESIS_ALLOW_AUDIO=1` 才允许将录音发送给所选创作服务。自定义程序收到的 `audio_wav` 是 Base64 编码的 16 kHz、单声道、16 位 PCM WAV。Chat 模式使用 `input_audio`。请先核对服务是否支持语音。
- 语音响应首行须为 `heard` 加空格及实际转写，再输出场景文本。听不清时应请求重说并返回空操作。只使用文字时保持开关关闭即可。
- 「我的世界 → 设置」中的原声留存只影响浏览器保存。撤销留存不删除旧录音，可另行清除。返修会发送原话文本、相关代码、故障描述及检查结果，不重发原声。
- 服务同时处理一项创作，输入最多 12,000 字符或 120 秒语音，生成超时 600 秒。其他预算见 [limits.json](../service/limits.json)。服务不自动切换供应商。取消或失败时，供应商仍可能计费。

## 常见问题

| 现象 | 检查方法 |
| --- | --- |
| 仍显示本机模式 | 检查启动终端的环境变量和状态页，确认浏览器端口，刷新页面 |
| 示例能运行，自定义程序没有结果 | 确认 JSON 命令数组、可执行路径和依赖，检查 stdout 是否只输出场景文本 |
| 生成后没有改变世界 | 查看是否只返回了回答、目标是否被锁定、操作是否被拒绝。按需进入「修复」查看检查结果 |
| 想回到离线模式 | 停止服务，运行 `GENESIS_PROVIDER=off python3 guji_island.py`，刷新页面 |

## 本机轻量版连接 Codex

在同一台电脑上运行[本机轻量版](cloudflare.md#在本机验证)和连接器，使用自己的 ChatGPT 订阅额度。官网只提供 API 密钥接入。使用本机完整版时可以直接配置上面的 [Codex 适配器](#可选-codex-适配器)。

1. 在项目源码目录按[本地运行](../README.md#本地运行)准备 Python 3.11+，安装 [Codex CLI](https://developers.openai.com/codex/cli/)，运行 `codex login` 登录 ChatGPT。在 Codex 的 `/model` 中确认可用的模型 ID。
2. 启动本机轻量版后打开「AI 配置 → 订阅授权」。在项目目录另开终端，运行面板中的命令，把「模型ID」替换为实际 ID。默认地址的示例为 `python3 -m service.web_codex 模型ID http://127.0.0.1:8787`。
3. 确认终端显示的来源与当前页面一致，再输入一次性配对码。阅读发送范围，勾选同意，点击「配对并启用」。不要输入登录令牌。配对不调用模型，首次创作或使用英语助手时才会核对模型权限与额度。
4. 保持连接器运行。按 Ctrl+C 撤销授权。刷新、换模型或重新配对时，重启连接器获取新码。

连接器仅监听 `127.0.0.1:4399`，只允许指定的 `http://127.0.0.1:端口` 或 `http://localhost:端口` 页面配对。端口范围为 1024 到 65535，不能和连接器共用端口。省略来源时使用 `http://127.0.0.1:8787`。不要转发端口或分享配对码。

配对仅在当前页面生效。连接器只转发文字与必要上下文，不转发录音。英语助手通过单独的 `/study` 入口使用同一模型，只接受中译英、灵感和表达整理三种任务。旧版连接器需更新后重新配对。

## 自选听写服务

开源版不包含官方识别凭据。开发者可以接入自己管理的语音适配器。玩家在「我的世界 → 设置 → 对话与创作 → 英语听写」选择并同意后，下次按住说话、松开发送才会交给相应服务。选择只在当前页面有效。切换服务会取消当前听写，已经发出的请求无法撤回。识别失败可以重新选择或打字，同一段录音不会转发给另一家。

- 本机完整版启动时设置 `GENESIS_ASR_PORT` 为适配器在 127.0.0.1 上的端口（1024–65535）。例如适配器在 4600 时运行 `GENESIS_ASR_PORT=4600 python3 guji_island.py`。本机服务只代理下面的相对路径，不转发浏览器凭据。未设置或选择「原有录音方式」时沿用原有本机识别和语音创作设置。
- 自托管轻量版使用 `VITE_ASR_SERVICE=v1 pnpm build:lite`，在同源服务器提供下面的接口。未开启或列表不可用时保留原来的 Whisper、浏览器听写和键盘选项。只在服务器配置密钥，勿放入 VITE 变量。
- 每个服务用独立、稳定的 ID，名称写清实际接收录音的服务商。更换接收方必须使用新 ID。按展示顺序返回最多 12 项，ID 匹配 `^[a-z][a-z0-9-]{0,31}$`，保留 `whisper`、`browser` 和 `default`。

| 操作 | 同源接口 | 返回 |
| --- | --- | --- |
| 打开听写选项或本机版设置 | `GET /api/asr/v1` | `{"providers":[{"id":"demo","name":"Demo"}]}`，无服务返回空数组 |
| 开麦前预检 | `POST /api/asr/v1/demo`，请求头 `X-Island-Dictation: check`，空正文 | 204，响应头 `X-Speech-Slot` 为一次性小写 UUID |
| 松开发送 | 同一地址，`X-Island-Dictation` 改为预检取得的 UUID，`application/octet-stream` 原始 16 kHz 单声道小端 PCM16，0.2–30 秒 | 200 和 `{"text":"Make it rain."}`，听不清返回 422，限额 429，不可用 503 |

适配器需校验服务 ID、票据有效期和单次使用、音频长度及配额，响应禁止缓存。公开站点应检查同源、设置限流和总预算。本机适配器只监听回环地址。预检和上传分别有 2.5 秒和 15 秒超时。客户端只把识别文字送入原有指令流程，识别服务不会收到存档或创作上下文。
