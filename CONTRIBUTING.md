# 参与咕叽岛

欢迎从修正文档、复现问题、设计一个造物或适配一个 AI 服务开始。

- [报告问题或提出想法](https://github.com/mu-2025/guji-island/issues/new/choose)。小修正可以直接提 PR，跨版本或改存档格式的功能建议先讨论。
- [添加造物和互动组合](docs/collection.md) · [接入 AI 服务](docs/providers.md) · [开发说明](docs/development.md)
- 请遵守[行为准则](CODE_OF_CONDUCT.md)。密钥泄露、沙箱或隐私问题请走[私密安全报告](SECURITY.md)。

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

## 提交和合并

1. 只暂存本次改动。在仓库内运行 `python3 scripts/check_public.py --paths`、`git diff --cached --check` 和 `git diff --cached --stat`。检查图片、模型和日志，自动检查无法识别所有私人内容。提交邮箱会公开，可使用 GitHub 的 noreply 地址。
2. 提交后执行 `git push -u origin HEAD`。向 `mu-2025/guji-island:main` 发起 PR，说明变化、测试结果、已知限制及相关 Issue。
3. 等待 `island-ci`。如果主线已更新，在原分支合入最新主线后再推送。检查失败请修复并追加提交。不要强推或绕过保护。
4. 有写权限的作者可以在检查通过、讨论解决后自行 Squash 合并，无需其他人批准。外部 Fork 的 PR 由维护者合并。合并后在 [Actions](https://github.com/mu-2025/guji-island/actions/workflows/ci.yml) 查看主线构建和下载包。详见[版本和发布](docs/releases.md)。

不要提交真实密钥、个人路径、登录记录、语音、私人提示、对话、存档、未获授权的模型或第三方素材。请确认你有权按[项目许可](LICENSE)贡献改动，保留第三方许可及归属声明。修改隔离或模型接入时，保留默认关闭 AI、原声外发需明确同意的边界。
