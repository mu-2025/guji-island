# 咕叽岛交互组件库

从仓库根目录运行 `pnpm exec vite --host 127.0.0.1 --port 5173 --strictPort`，打开 [本机预览](http://127.0.0.1:5173/docs/ui/)。如需离线评审，运行 `node docs/ui/offline.mjs`，双击生成的 `checks/ui-preview.html`。直接打开源码 index.html 无法加载 TSX。

按操作选择[功能入口](../../src/ui/primitives/functional.ts)和[配置入口](../../src/ui/primitives/configuration.ts)。用法与测试见 [YAML 规则](../ui-components.yaml)。样例仅保留在页面内存中，不初始化游戏、读取存档或连接模型。

| 要做的事 | 组件与游戏实例 | 边界 |
| --- | --- | --- |
| 更改偏好或世界规则 | 设置用 SettingsSwitch，法则用 Switch。参见 [录音偏好](../../src/ui/VoiceTracks.tsx) | 用 label 命名。补充说明关联 aria-describedby。含多个操作的行不整行触发 |
| 操作游戏画面 | [工具栏](../../src/ui/controls.tsx)使用 [Btn](../../src/ui/primitives/Btn.tsx) | 切换项传 pressed。撤销等命令传 off 控制禁用。保留原有悬停和长按提示 |
| 确认不可撤销的批量删除 | [清除本机录音](../../src/ui/VoiceTracks.tsx)与[删除世界](../../src/ui/Worlds.tsx)使用 [ConfirmDelete](../../src/ui/primitives/ConfirmDelete.tsx) | 写清范围，默认聚焦取消，触屏重排入口可启用 guardOpeningTap。调用方负责提交、失败时拒绝 Promise、关闭后恢复焦点。保留单项撤销、原生下载和已有专用确认流程 |

在每个样例里打开「查看用法」可复制相对 src/ui 的引入示例。使用 [检查命令](../ui-components.yaml) 的 preview 一节复测离线页。

## 组件皮肤

在页首切换「小岛伙伴」和「经典原版」，设置开关、世界工具和删除确认框一起换肤。两款开关都以右侧为开、左侧为关，锁形表示禁用。切换样式不会改变设置值。界面选择仅用于本页预览，重置后恢复默认款。

- 全局默认款在 [Skin.ts](../../src/ui/primitives/Skin.ts) 的 `defaultSkin` 中指定，`companion` 为小岛伙伴，`classic` 为经典原版。
- 用 `<SkinProvider value="classic">…</SkinProvider>` 给一个区域换肤。原 `SwitchSkinProvider` 仍可用，作用于相同区域内的这三组组件。`Btn` 通过 `tool` 指定世界工具，`icon` 提供经典图标。单个 `Switch` 或 `SettingsSwitch` 可传 `skin="classic"` 覆盖区域设置。皮肤只负责显示，权限、状态和持久化仍由调用方控制。

## 试用步骤

- 点击法则再点一次，核对选中和取消。切换「编辑」与「完成」，检查图标和名称。预览只展示工具状态。
- 保存一个时刻，观察撤销和清空变为可用。撤销到零时焦点回到「保存此刻」。取消清空应保留书签。切换方向后再取消，焦点应回到屏幕内的清空按钮。开启「长文案」和「首次失败」再确认，滚动时两项操作都可见，处理中不可重复执行，失败后可重试。成功一次仅计一次。
- 用 Tab 定位开关，空格与回车各切换一次。检查已禁用的开关不会触发操作。
- 切换中文翻译和性能监测，核对说明及示例反馈。刷新页面或重置样例恢复初始状态。

保持此页独立于应用入口和 public 目录。不要将生成的检查产物提交到仓库。
