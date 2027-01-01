# 参与咕叽岛

欢迎从修正文档、复现问题、设计一个造物或适配一个 AI 服务开始。

- [报告问题或提出想法](https://github.com/mu-2025/guji-island/issues/new/choose)。小修可以直接提 PR。新功能可以用 Issue 或草稿 PR 同步想法，无需等待所有者批准。
- [添加造物和互动组合](docs/collection.md) · [接入 AI 服务](docs/providers.md) · [开发说明](docs/development.md)
- 请遵守[行为准则](CODE_OF_CONDUCT.md)。密钥泄露、沙箱或隐私问题请走[私密安全报告](SECURITY.md)。

引擎开发者可先看[模块分工与可独立领取的任务](docs/engine-development.md)。协议回归运行 `pnpm check:contracts`，无需外部服务。

## 设计和验收界面

仓库提供 [咕叽岛设计 Skill](.agents/skills/guji-design/SKILL.md)。在仓库内使用 Codex 时可直接输入 `$guji-design 评审小屏上选中物体后的操作，先给出证据和预览`。其他工具可直接阅读该文件并按[两个示例](.agents/skills/guji-design/references/scenarios.md)操作。项目规范、现有控件和测试入口都在仓库内。

## 报告和认领 Issue

发现问题可以直接让 Agent 提报。先搜已有 Issue 和 PR，重复问题补充到原帖。新问题按模板写明版本、最小复现、预期和实际结果，只使用可公开的合成样例。提报人无需负责修复。

按要交付的内容选模块。通常选一个，两边都要改才双标。综合跟踪、纯文档等无需硬套模块。点击模块查看可认领任务。

| 模块 | 适合谁 | 典型任务 |
| --- | --- | --- |
| [产品](https://github.com/mu-2025/guji-island/issues?q=is%3Aissue+is%3Aopen+label%3A产品+label%3A可认领+no%3Aassignee) | 喜欢打磨产品体验、表单和交互流程的人 | 对话和语音、设置、供电面板、编辑器的修改确认 |
| [游戏](https://github.com/mu-2025/guji-island/issues?q=is%3Aissue+is%3Aopen+label%3A游戏+label%3A可认领+no%3Aassignee) | 喜欢打磨游戏表现、动效和可视化的人 | 场景与角色反馈、岛上事件时间线、重试结果对比 |

[可认领](https://github.com/mu-2025/guji-island/issues?q=is%3Aissue+is%3Aopen+label%3A可认领+no%3Aassignee) · [我负责的](https://github.com/mu-2025/guji-island/issues?q=is%3Aissue+is%3Aopen+assignee%3A%40me) · [待验收](https://github.com/mu-2025/guji-island/issues?q=is%3Aissue+is%3Aopen+label%3A待验收)

1. **选任务**。P0 优先，P1 近期，P2 可延后。优先级不改变认领范围。只直接接手标有「可认领」的任务。「仅调研」只开放调研，「等待依赖」暂缓开发。其他任务先在原帖确认范围。
2. **认领**。确认没有负责人和在做的 PR，再将自己加入 Assignees。Agent 代办时填委托人的 GitHub 账号。工作流会同步「已认领」并移除「可认领」。例如本人可运行 `gh issue edit 123 --add-assignee @me`。刷新核对账号和标签，若同时有人接手，先在原帖协调。无权限时在原帖申请分配。
3. **交接**。换人时先加入接手人再移除自己。放回任务时留下进度和未完成项，移除最后一位负责人后，工作流会撤下「已认领」。确认继续开放的任务由交接人补回「可认领」。
4. **验收**。PR 关联对应 Issue。需要合入后复验时，把「已认领」换成「待验收」，保留负责人并写明验证方法，通过后关闭。

## 按影响分级

先读[产品原则](PRODUCT.md)，涉及界面、交互或 3D 时再看[设计规范](DESIGN.md)。一个 PR 解决一个问题，按最高影响选一级。**分级只决定要验证什么，不增加审批人。**

| 级别 | 怎么选 | 交付要求 |
| --- | --- | --- |
| L0 维护 | 纯文档、测试、无行为变化的整理 | 写验证结果和无视觉变化的原因 |
| L1 局部 | 修复已知问题、优化已有界面、按既有规则加单个造物 | 写复现和修复结果，涉及可见变化就附预览 |
| L2 新能力 | 新玩法、新入口、交互重构、整体美术变化 | 另写「范围」，列出成功标准和这次不做的事，验收关键路径与取消或失败路径 |
| L3 高风险 | 存档迁移、隔离、凭据、外发、费用、构建和发布权限 | 另写「回退」，说明风险、专项测试以及失败如何恢复。使用合成旧档或模拟服务，验证拒绝和失败路径 |

例如修正提示被遮挡是 L1，新增足迹搜索或全岛积雪是 L2，改变原声发送条件是 L3。改动开始前先确定范围，发现影响扩大时更新说明或拆分 PR。开发者和 Agent 对照验收目标复核最终差异，检查授权、旧世界、离线体验和版本差异。未解决的问题留在草稿中。

## 协议文档同步

变更六类协议的能力、范围、版本或完成度时，在同一 PR 更新 [README 对应行](README.md#六类开放协议)和[开发文档](docs/world-service.md)，补上能复现的正反例并运行 `pnpm check:contracts`。注明当前可用范围和已知限制。只有实验通过时，仍标为实验。合并前由作者和评审者对照实际行为核对描述。

`island-pr` 按[关键路径](scripts/check_pr.py)检查协议文件。若没有同时修改两份文档，请在 PR 正文单独一行写明为何协议行为和完成度不变，例如 `协议同步：无变化，仅拆分内部函数，输入输出及回归结果一致`。不涉及这些文件的 PR 无需填写。路径检查不能判断语义变化，其他位置引入的协议变化也要同步。

## PR 怎么写

用[模板](.github/pull_request_template.md)第一行说明效果和版本。下例是一个纯文档 PR 的完整写法。

```text
补全两个版本的离线启动说明。
级别：L0
预览：无，仅修改开发文档
验证：按文档启动两个版本，无密钥可进入小岛。
```

有可见变化时改用 `预览：静态` 或 `预览：动态`，紧接着粘贴 GitHub 附件、Markdown 图片或可访问的实测媒体链接。按[预览要求](DESIGN.md#pr-里展示什么)给出对比、尺寸或完整动作。涉及界面、渲染、布局和造物模型路径至少按 L1 核对，纯逻辑重构可注明无视觉变化的原因。改动游戏样式或图片素材时，即使目标是保持原样也要附图。L2/L3 加一行 `范围：…`，L3 再加 `回退：…`。字段可用中英文冒号，内容写在同一行，详细结果可以另起段落。

`island-pr` 在 PR 打开、重新打开、更新提交或编辑时检查格式、关键路径分级和预览引用。仅改正文无需重新推代码。检查不会下载附件或评价画面，提交者需确认内容真实、可见且对应最新实现。存档、沙箱和发布等[关键路径](scripts/check_pr.py)按 L3 检查。仅更新依赖清单或工作流的 Dependabot PR 自动识别，仍需通过构建和测试。草稿转为待评审不会再次触发检查。

## 自动上传预览

开发 Agent 负责采集、上传与复查。上传发生在开发端，CI 只检查引用。使用已登录 GitHub CLI 的账号，需要对目标仓库有写权限。按以下步骤操作。

1. 用独立端口和合成档案复现目标操作。用浏览器自动化截图、录制页面，检查画面和文件元数据，确认可公开。仅把选中的预览放入本机忽略的 `checks/`，避免私人路径和文件名。视频用单视频流无声 MP4 或 WebM，工具用 `ffprobe` 复查。
2. 推送当前提交，创建自己的草稿 PR。正文单独写一行 `预览：静态` 或 `预览：动态`，其余字段照常填写。附件到位前检查可能提示缺图。
3. 在仓库根目录用实际 PR 编号和文件名运行。可以只传一张图，或一次传多份证据。文件名会用作图片说明。

```sh
python3 scripts/pr_media.py 123 checks/修改前.png checks/修改后.png checks/演示.mp4
gh pr view 123 --json body
gh pr checks 123
```

脚本使用 [GitHub CLI 的附件功能](https://github.com/cli/cli/blob/v2.108.0/skills/gh/references/attachments.md) 更新官方仓库 PR 正文。旧版 gh 会触发下载官方 2.108.0 到临时目录，校验固定摘要后使用，退出即清理，不替换系统工具。仅支持当前账号所建、远端提交与本地 HEAD 一致的开放 PR。自动区以外的说明保留，重跑时传入完整的一组新素材。

回读远端正文，确认素材与当前改动一致、图片能打开、视频能播放，等待两个检查通过。网络失败可能已写入部分附件，先读回再重试。缺少仓库写权限的外部贡献者可让 Agent 通过已登录的 GitHub 网页上传到自己的 PR。没有可用权限时保留草稿，不要把文件提交到源码或借用生产凭据。

## 从分支开始

所有人都通过 Pull Request 修改 `main`，包括仓库维护者。外部贡献者先 Fork，再克隆自己的仓库并添加上游。

```sh
git remote add upstream https://github.com/mu-2025/guji-island.git
git fetch upstream
git switch -c feature/new-island-idea upstream/main
```

有仓库写权限时，直接从最新的 `origin/main` 建分支。已有日常游戏存档和模型时，建议用独立工作树或干净的克隆开发。不要把本机服务暴露到公网。

## 本地检查

使用 Node.js 24、项目 `packageManager` 指定的 pnpm 和 Python 3.11+。在项目根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm check:collection
pnpm build
pnpm build:lite
```

以上检查使用模拟接口和合成数据，无需登录模型服务。修改界面请用独立测试档案核对横屏、竖屏及小屏，说明实际验证范围。涉及存档时，验证刷新、导出和导入副本。不要用真实玩家数据复现。

提交代码后、创建 PR 前，将正文放入本地忽略的 `checks/pr.md`，运行 `python3 scripts/check_pr.py --body-file checks/pr.md --base origin/main`。需要先创建草稿上传预览时，补齐后再校验。Fork 开发者使用最新的 `upstream/main` 作为基准。

合并前在已验证的开发分支上用实际编号复查当前提交和远端正文。若提交不同或合入新主线，更新分支并重新运行本地测试和构建。仅编辑说明时复查正文和预览即可。

```sh
mkdir -p checks
gh pr view 123 --json headRefOid,body \
  --jq "if .headRefOid == \"$(git rev-parse HEAD)\" then .body else error(\"PR 与本地 HEAD 不一致\") end" \
  > checks/pr-review.md &&
  python3 scripts/check_pr.py --body-file checks/pr-review.md --base origin/main
```

## 提交和合并

1. 只暂存本次改动。在仓库内运行 `python3 scripts/check_public.py --paths`、`git diff --cached --check` 和 `git diff --cached --stat`。检查图片、模型和日志，自动检查无法识别所有私人内容。提交邮箱会公开，可使用 GitHub 的 noreply 地址。
2. 提交后执行 `git push -u origin HEAD`。向 `mu-2025/guji-island:main` 发起 PR，说明变化、测试结果、已知限制及相关 Issue。
3. 等待 `island-pr` 和 `island-ci`。如果主线已更新，在原分支合入最新主线后再推送。检查失败请修复并追加提交。不要强推或绕过保护。
4. 有写权限的作者可以在检查通过、讨论解决后自行 Squash 合并，无需其他人批准。外部 Fork 的 PR 由维护者合并。合并后在 [Actions](https://github.com/mu-2025/guji-island/actions/workflows/ci.yml) 查看主线构建和下载包。详见[版本和发布](docs/releases.md)。

不要提交真实密钥、个人路径、登录记录、语音、私人提示、对话、存档、未获授权的模型或第三方素材。请确认你有权按[项目许可](LICENSE)贡献改动，保留第三方许可及归属声明。修改隔离或模型接入时，保留默认关闭 AI、原声外发需明确同意的边界。
