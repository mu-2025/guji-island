# 构建和发布

## 一次改动如何进入主线

- 打开、重新打开或更新 PR 提交时，`island-pr` 和 `island-ci` 在同一次运行中并行执行。同一 PR 的新提交取消旧运行。编辑 PR 时仅触发[说明检查](../.github/workflows/pr.yml)，复核[分级与预览](../CONTRIBUTING.md#按影响分级)。转为待评审无需重跑。
- 开发者从最新的 `main` 建分支，向 `main` 提 PR。维护者自己的改动也走这个流程。
- [GitHub Actions](../.github/workflows/ci.yml) 在每个 PR 上运行 `island-ci`。检查包括 Git 跟踪文件、模拟服务测试、造物渲染与法则模拟、完整版构建、轻量版隐私检查及双版本打包。
- `main` 启用分支规则，禁止直接推送、强推和删除。分支需跟上主线，检查通过并解决未处理的评审讨论。批准人数为 0，不强制 CODEOWNERS 或最后一次推送以外的人批准。具有合并权限的作者可以自行 Squash 合并。关闭自动合并，合并后由 GitHub 清理仓库内的开发分支。
- 合入后使用主线实际提交重新构建，保留文件、构建与打包校验，不重复运行 PR 已通过的 `pnpm test` 和 `pnpm check:collection`。每个主线提交独立保留构建。PR 检查不会上传正式构建产物，主线任务只构建并上传产物，不直接持有 Cloudflare 凭据，也不会创建 GitHub Release 或修改源码版本号。

## 下载和核对构建

在 [Actions 的 Guji Island 页面](https://github.com/mu-2025/guji-island/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush) 选择对应提交的成功运行，在 Artifacts 下下载 `guji-island-运行号-完整提交号`。保留期为 30 天。登录 GitHub 后也可执行 `gh run download 运行ID`。解压后包含以下内容。

| 文件 | 用途 |
| --- | --- |
| `BUILD.txt` | 构建号、完整提交号和精确源码链接 |
| `SHA256SUMS` | 两个 ZIP 的校验值。在同目录运行 `shasum -a 256 -c SHA256SUMS` |
| `*-local.zip` | 已构建的本地完整版，解压后按照 START.txt 用 Python 3.11+ 启动，无需安装 Node.js。模型和私人配置需自行准备 |
| `*-lite.zip` | 轻量版静态文件和响应头规则，供独立验收和自行托管。浏览器请通过 HTTPS 或回环地址访问 |

运行号与提交号一起标识版本，重跑同一次 Actions 保留同一运行号。需要重建时，在干净副本检出 `BUILD.txt` 对应提交，按[贡献指南](../CONTRIBUTING.md)执行检查，随后运行 `python3 scripts/package_build.py`。本地输出位于被忽略的 `builds/` 下。

## 官网前端独立发布

通过检查的 PR 合入 main 后，GitHub 推送事件自动触发 Cloudflare Pages 云端测试、构建并发布官网静态文件；不依赖任何人的电脑或人工触发。生产分支为 main，非生产分支关闭部署；云端构建失败不更新生产站。GitHub Actions 同时保留主线 CI 和归档产物。独立 API 的发布、网关、域名和权限由所有者管理。公开仓构建没有 Cloudflare 部署凭据或私有服务绑定。

## 维护规则

`island-ci` 和 `island-pr` 是 GitHub 规则要求的固定检查名。改名时先让新旧检查同时运行，确认新检查通过后再更新规则。不要用管理员权限跳过失败的检查。保持 PR 工作流只读，使用 GitHub 托管的独立运行环境，禁止向外部 PR 提供部署密钥和真实模型凭据。

## 独立官网前端产物

公开仓另产出 `guji-web-运行号-完整提交号`，仅含官网静态资源、版本标识与校验值。普通离线版及原轻量版 ZIP 保留。官网构建 `pnpm build:hosted` 的创作模型仅支持 API 密钥，不开放订阅授权和本站 AI。听写服务独立配置，仍需玩家主动同意。官网前端通过固定 `/api/*` 同源代理连接独立服务；协议继续由公开仓维护，API 实现和生产凭据不进入本仓。公开仓自托管网关示例与回归见 `wrangler.web.jsonc`、`deploy/web.mjs`、`pnpm check:web-gateway`。

官方站点只使用 main 的云端构建，发布时不构建、部署 API 代码或改动线上配置。GitHub 静态归档继续供复验；旧组合部署与本机自动上传流程均已停用。
