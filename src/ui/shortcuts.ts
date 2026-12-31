export const shortcutTabs = {
  "1": "objects",
  "2": "laws",
  "3": "events",
  "4": "timeline",
} as const;

export const shortcutRows: { keys: string[]; label: string }[] = [
  { keys: ["Space"], label: "暂停 / 播放" },
  { keys: ["Esc"], label: "返回上一级、退出沉浸或取消拖动" },
  { keys: ["H"], label: "回到全景" },
  { keys: ["+", "-"], label: "放大 / 缩小" },
  { keys: ["E"], label: "进入或完成编辑画布" },
  { keys: ["1", "2", "3", "4"], label: "打开万物 / 法则 / 足迹 / 时光" },
  { keys: ["P"], label: "拍照" },
  { keys: ["V"], label: "录制短片" },
  { keys: ["?"], label: "打开或关闭游玩指南" },
  { keys: ["⌘ / Ctrl", "Z"], label: "撤销" },
  { keys: ["⌘ / Ctrl", "Shift", "Z"], label: "重做" },
];
