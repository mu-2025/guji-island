# 咕叽记住的事 · 示例预览

在仓库根目录运行 `pnpm exec vite --host 127.0.0.1 --port 5173 --strictPort`，打开[本机预览](http://127.0.0.1:5173/docs/ui/memory-controls/)。样例只在当前页面中变化，刷新或点击「重置样例」会恢复初始记录。页面不启动游戏，也不读写存档。

- 在「日常记录」里把屋顶偏好改为蓝色。先取消，再确认，检查约定和两条来源都保持原样。
- 暂停记忆后仍可查看和删除记录，恢复后可以更正。切换「来源未知」「长文本」「空列表」，检查小屏滚动和提示。
- 切换「删除失败」，删除日落约定。首次确认失败时原记录仍在，可以取消，或重试后只留下偏好。重新点选样例可再次演示首次失败。

保持本机服务运行，在独立浏览器会话中执行交互回归。脚本也会检查键盘选择、Esc 取消和焦点返回。

```sh
playwright-cli -s=guji-memory open http://127.0.0.1:5173/docs/ui/memory-controls/
playwright-cli -s=guji-memory run-code --filename=docs/ui/memory-controls/check.js
playwright-cli -s=guji-memory close
```
