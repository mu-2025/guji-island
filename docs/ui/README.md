# 按钮与开关

从仓库根目录运行 `pnpm exec vite --host 127.0.0.1 --port 5173 --strictPort`，打开 [本机预览](http://127.0.0.1:5173/docs/ui/)。如需离线评审，运行 `node docs/ui/offline.mjs`，双击生成的 `checks/ui-preview.html`。直接打开源码 index.html 无法加载 TSX。

两栏分别引用[功能入口](../../src/ui/primitives/functional.ts)和[配置入口](../../src/ui/primitives/configuration.ts)。用法与测试见 [YAML 规则](../ui-components.yaml)。样例仅保留在页面内存中，不初始化游戏、读取存档或连接模型。

- 保存一个时刻，观察撤销和清空按钮变为可用。取消清空应保留书签，确认后两处操作恢复禁用。
- 用 Tab 定位开关，空格与回车各切换一次。检查已禁用的开关不会触发操作。
- 切换中文翻译和性能监测，核对说明及示例反馈。刷新页面或重置样例恢复初始状态。

保持此页独立于应用入口和 public 目录。不要将生成的检查产物提交到仓库。
