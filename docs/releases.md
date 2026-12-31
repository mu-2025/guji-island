# 构建和发布

## 一次改动如何进入主线

- [PR 说明检查](../.github/workflows/pr.yml)运行 `island-pr`，检查[分级与预览](../CONTRIBUTING.md#按影响分级)，只编辑正文时不重新构建。
- 开发者从最新的 `main` 建分支，向 `main` 提 PR。维护者自己的改动也走这个流程。
- [GitHub Actions](../.github/workflows/ci.yml) 在每个 PR 上运行 `island-ci`。检查包括 Git 跟踪文件、模拟服务测试、造物渲染与法则模拟、完整版构建、轻量版隐私检查及双版本打包。
- `main` 启用分支规则，禁止直接推送、强推和删除。分支需跟上主线，检查通过并解决未处理的评审讨论。批准人数为 0，不强制 CODEOWNERS 或最后一次推送以外的人批准。具有合并权限的作者可以自行 Squash 合并。关闭自动合并，合并后由 GitHub 清理仓库内的开发分支。
- 合入后使用主线实际提交重新构建。PR 检查不会上传正式构建产物，主线任务不会部署 Cloudflare，也不会创建 GitHub Release 或修改源码版本号。

## 下载和核对构建

在 [Actions 的 Guji Island 页面](https://github.com/mu-2025/guji-island/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush) 选择对应提交的成功运行，在 Artifacts 下下载 `guji-island-运行号-完整提交号`。保留期为 30 天。登录 GitHub 后也可执行 `gh run download 运行ID`。解压后包含以下内容。

| 文件 | 用途 |
| --- | --- |
| `BUILD.txt` | 构建号、完整提交号和精确源码链接 |
| `SHA256SUMS` | 两个 ZIP 的校验值。在同目录运行 `shasum -a 256 -c SHA256SUMS` |
| `*-local.zip` | 已构建的本地完整版，解压后按照 START.txt 用 Python 3.11+ 启动，无需安装 Node.js。模型和私人配置需自行准备 |
| `*-lite.zip` | 轻量版静态文件和响应头规则，供独立验收和官方站点发布。浏览器请通过 HTTPS 或回环地址访问 |

运行号与提交号一起标识版本，重跑同一次 Actions 保留同一运行号。需要重建时，在干净副本检出 `BUILD.txt` 对应提交，按[贡献指南](../CONTRIBUTING.md)执行检查，随后运行 `python3 scripts/package_build.py`。本地输出位于被忽略的 `builds/` 下。

## 单独发布 Cloudflare

1. 核对目标提交、上一个线上版本与预期变更，取得该版本的单独发布确认。需要先检查时，勾选「仅预检，不发布」，在运行摘要里核对完整提交号、产物 ID 和校验值。
2. 打开 [Deploy Cloudflare](https://github.com/mu-2025/guji-island/actions/workflows/deploy.yml)，选择 `main`。**只有仓库所有者 `mu-2025` 可发起正式发布。** 其他成员运行时自动进入仅预检模式。保持默认值点击 Run workflow 即发布触发时的 main 最新提交，**没有二次审批**。仅授权特定版本时，务必在点击前填入已确认的完整 40 位提交号。工作流会等待对应的主线构建通过，校验产物并预检，全部通过后才会部署。云端语音默认关闭，仅在核实账户为 Workers Free 后勾选。详见[Cloudflare 部署指南](cloudflare.md#发布到-cloudflare)。
3. 在[官方站点](https://guji-island.online/)验证首页、进入小岛、造物、刷新及旧档兼容性，记录提交号和 Cloudflare 版本。确认[旧官网](https://island.musama.tech/)通过 302 跳转到新站，且[旧存档入口](https://island.musama.tech/?legacy=1)仍能在原域名打开。失败时先保留现场，回滚或重新发布也需单独确认。

## 维护规则

`island-ci` 和 `island-pr` 是 GitHub 规则要求的固定检查名。改名时先让新旧检查同时运行，确认新检查通过后再更新规则。不要用管理员权限跳过失败的检查。保持 PR 工作流只读，使用 GitHub 托管的独立运行环境，禁止向外部 PR 提供部署密钥和真实模型凭据。
